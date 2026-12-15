import { deleteField, updateDoc } from 'firebase/firestore';
import type { Answer, AnswerMap, Question, Submission } from '@shared/types';
import { isAnswered } from '@shared/questions';
import { saveAnswer, saveFlags, saveVisibilityCount } from '@/data/submissions';
import { ref } from '@/data/paths';

export type SaveState = 'idle' | 'saving' | 'saved' | 'offline' | 'error';

export interface SaveSnapshot {
  state: SaveState;
  /** Local time of the last successful write. */
  savedAt: number | null;
  /** Answers that have not reached the server yet. */
  pending: number;
}

/** What an interrupted session left behind. `null` answers mean "erase this answer". */
interface StoredPending {
  v: 1;
  answers: Record<string, Answer | null>;
  flagged: string[] | null;
}

/** Typing settles for this long before the question is written. */
const DEBOUNCE_MS = 600;
const FLAG_DEBOUNCE_MS = 500;
/** A write that neither succeeds nor fails must not block the queue forever. */
const WRITE_TIMEOUT_MS = 12_000;

function errorCode(err: unknown): string | undefined {
  return typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: unknown }).code) : undefined;
}

function withTimeout(task: Promise<void>, ms: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('The save took too long.')), ms);
    task.then(
      () => {
        window.clearTimeout(timer);
        resolve();
      },
      (err: unknown) => {
        window.clearTimeout(timer);
        reject(err instanceof Error ? err : new Error(String(err)));
      },
    );
  });
}

/**
 * Firestore rules require `lastSavedAt` to be a number on every write a student makes. The
 * shared helpers only touch their own field, so before the first answer has been saved the
 * stamp has to be written along with them.
 */
function stamped(submissionId: string, patch: Record<string, unknown>, savedBefore: boolean, shared: () => Promise<void>): Promise<void> {
  return savedBefore ? shared() : updateDoc(ref.submission(submissionId), { ...patch, lastSavedAt: Date.now() });
}

/** Records how often the student left the exam. */
export function writeVisibilityCount(submissionId: string, count: number, savedBefore: boolean): Promise<void> {
  return stamped(submissionId, { visibilityChanges: count }, savedBefore, () => saveVisibilityCount(submissionId, count));
}

/**
 * Persists one attempt's answers and flags while the student works.
 *
 * Every keystroke updates React state at once; this class writes behind it — one question at a
 * time, after a short pause, always sending the newest value. Anything not yet confirmed stays
 * in a dirty map and in `sessionStorage`, so a crash or reload loses nothing. A failed write
 * keeps its place in the queue until `retry()` or a flush.
 */
export class AttemptSaver {
  /** Called when Firestore refuses an answer — from then on the server no longer takes writes. */
  onDenied: (() => void) | null = null;

  private readonly submissionId: string;
  private readonly storageKey: string;
  private dirty = new Map<string, Answer | undefined>();
  private dirtyFlags: string[] | null = null;
  private queue = new Set<string>();
  private timers = new Map<string, number>();
  private flagsTimer = 0;
  private draining = false;
  private online = true;
  private broken = false;
  private savedAt: number | null = null;
  /** Whether the document already carries a `lastSavedAt` stamp. */
  private savedBefore: boolean;
  private listeners = new Set<() => void>();
  private waiters = new Set<() => void>();
  private snapshot: SaveSnapshot;

  constructor(submissionId: string, savedBefore = false) {
    this.submissionId = submissionId;
    this.savedBefore = savedBefore;
    this.storageKey = `qnsolv.attempt.${submissionId}`;
    const stored = readStored(this.storageKey);
    if (stored) {
      for (const [questionId, answer] of Object.entries(stored.answers)) this.dirty.set(questionId, answer ?? undefined);
      if (stored.flagged) this.dirtyFlags = stored.flagged;
    }
    this.snapshot = this.compute();
  }

  /* ───────────── reading ───────────── */

  /** Answers an earlier session did not manage to save, keyed by question id (`undefined` = erase). */
  pendingAnswers(): Map<string, Answer | undefined> {
    return new Map(this.dirty);
  }

  pendingFlags(): string[] | null {
    return this.dirtyFlags;
  }

  /** The unsaved answer for one question, or `undefined` when it is in sync with the server. */
  pendingAnswer(questionId: string): { answer: Answer | undefined } | null {
    return this.dirty.has(questionId) ? { answer: this.dirty.get(questionId) } : null;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): SaveSnapshot => this.snapshot;

  /* ───────────── writing ───────────── */

  /** Keeps track of what the server already holds (called with every live snapshot). */
  sync(submission: Submission) {
    if (submission.lastSavedAt !== null) this.savedBefore = true;
  }

  setAnswer(question: Question, answer: Answer | undefined) {
    // An emptied answer leaves the document rather than sitting in it as an empty object.
    const value = answer !== undefined && isAnswered(question, answer) ? answer : undefined;
    this.dirty.set(question.id, value);
    this.persist();
    const running = this.timers.get(question.id);
    if (running !== undefined) window.clearTimeout(running);
    this.timers.set(
      question.id,
      window.setTimeout(() => this.enqueue(question.id), DEBOUNCE_MS),
    );
    this.emit();
  }

  setFlags(flagged: string[]) {
    this.dirtyFlags = flagged;
    this.persist();
    window.clearTimeout(this.flagsTimer);
    this.flagsTimer = window.setTimeout(() => {
      this.flagsTimer = 0;
      void this.drain();
    }, FLAG_DEBOUNCE_MS);
    this.emit();
  }

  /** Holds writes while offline and sends everything as soon as the connection returns. */
  setOnline(online: boolean) {
    if (this.online === online) return;
    this.online = online;
    if (online) {
      this.broken = false;
      void this.drain();
    } else {
      this.emit();
    }
  }

  /** Starts another round of writes after a failure. */
  retry() {
    this.broken = false;
    void this.drain();
  }

  /**
   * Writes everything that is waiting, skipping the debounce. Resolves once the queue is
   * empty or nothing more can be done right now (offline, refused); gives up after `timeoutMs`.
   */
  flushAll(timeoutMs = 0): Promise<void> {
    this.cancelTimers();
    for (const questionId of this.dirty.keys()) this.queue.add(questionId);
    this.broken = false;
    void this.drain();
    if (this.isSettled()) return Promise.resolve();
    return new Promise((resolve) => {
      let timer = 0;
      const done = () => {
        window.clearTimeout(timer);
        this.waiters.delete(done);
        resolve();
      };
      if (timeoutMs > 0) timer = window.setTimeout(done, timeoutMs);
      this.waiters.add(done);
    });
  }

  /** Forgets unsaved work once the attempt has been submitted. */
  clear() {
    this.cancelTimers();
    this.dirty.clear();
    this.dirtyFlags = null;
    this.queue.clear();
    this.broken = false;
    this.persist();
    this.emit();
  }

  /** Stops the timers when the screen goes away; unsaved answers stay in session storage. */
  dispose() {
    this.cancelTimers();
    this.listeners.clear();
    this.waiters.clear();
  }

  /* ───────────── internals ───────────── */

  private enqueue(questionId: string) {
    this.timers.delete(questionId);
    this.queue.add(questionId);
    void this.drain();
  }

  private cancelTimers() {
    for (const timer of this.timers.values()) window.clearTimeout(timer);
    this.timers.clear();
    window.clearTimeout(this.flagsTimer);
    this.flagsTimer = 0;
  }

  private isSettled(): boolean {
    if (this.draining) return false;
    if (this.dirty.size === 0 && this.dirtyFlags === null) return true;
    return this.broken || !this.online;
  }

  /** One writer at a time, so answers always reach the document in the order they were typed. */
  private async drain() {
    if (this.draining) return;
    this.draining = true;
    this.emit();
    while (!this.broken && this.online && (this.queue.size > 0 || this.dirtyFlags !== null)) {
      const next = this.queue.values().next();
      if (next.done) {
        await this.writeFlags();
      } else {
        this.queue.delete(next.value);
        if (this.dirty.has(next.value)) await this.writeAnswer(next.value);
      }
      if (this.broken) break;
      this.savedAt = Date.now();
      this.persist();
      this.emit();
    }
    this.draining = false;
    if (this.isSettled()) this.settleWaiters();
    this.emit();
    // Something may have arrived while the last write was in flight.
    if (!this.broken && this.online && (this.queue.size > 0 || this.dirtyFlags !== null)) void this.drain();
  }

  private async writeAnswer(questionId: string) {
    const answer = this.dirty.get(questionId);
    const ok = await this.guarded(
      () =>
        answer === undefined
          ? // Firestore cannot store `undefined`, so an erased answer is removed from the map.
            updateDoc(ref.submission(this.submissionId), { [`answers.${questionId}`]: deleteField(), lastSavedAt: Date.now() })
          : saveAnswer(this.submissionId, questionId, answer),
      () => this.queue.add(questionId),
      true,
    );
    // Keep it dirty if the student typed a newer value while this write was in flight.
    if (ok && this.dirty.get(questionId) === answer) this.dirty.delete(questionId);
  }

  private async writeFlags() {
    const flags = this.dirtyFlags;
    if (flags === null) return;
    await this.guarded(
      () => stamped(this.submissionId, { flagged: flags }, this.savedBefore, () => saveFlags(this.submissionId, flags)),
      () => undefined,
      false,
    );
    if (!this.broken && this.dirtyFlags === flags) this.dirtyFlags = null;
  }

  /** Runs one write; a failure parks the queue until someone retries. */
  private async guarded(write: () => Promise<void>, requeue: () => void, isAnswer: boolean): Promise<boolean> {
    try {
      await withTimeout(write(), WRITE_TIMEOUT_MS);
      this.savedBefore = true;
      return true;
    } catch (err) {
      this.broken = true;
      requeue();
      if (isAnswer && errorCode(err) === 'permission-denied') this.onDenied?.();
      return false;
    }
  }

  private settleWaiters() {
    const waiting = [...this.waiters];
    this.waiters.clear();
    for (const waiter of waiting) waiter();
  }

  private compute(): SaveSnapshot {
    const pending = this.dirty.size;
    let state: SaveState;
    if (pending > 0 && this.broken) state = 'error';
    else if (pending > 0 && !this.online) state = 'offline';
    else if (pending > 0 || this.draining) state = 'saving';
    else if (this.savedAt !== null) state = 'saved';
    else state = 'idle';
    return { state, savedAt: this.savedAt, pending };
  }

  private emit() {
    const next = this.compute();
    const prev = this.snapshot;
    if (prev.state === next.state && prev.savedAt === next.savedAt && prev.pending === next.pending) return;
    this.snapshot = next;
    for (const listener of this.listeners) listener();
  }

  private persist() {
    try {
      if (this.dirty.size === 0 && this.dirtyFlags === null) {
        sessionStorage.removeItem(this.storageKey);
        return;
      }
      const answers: Record<string, Answer | null> = {};
      for (const [questionId, answer] of this.dirty) answers[questionId] = answer ?? null;
      const payload: StoredPending = { v: 1, answers, flagged: this.dirtyFlags };
      sessionStorage.setItem(this.storageKey, JSON.stringify(payload));
    } catch {
      // Private mode or a full quota: answers still reach the server, only crash safety is lost.
    }
  }
}

function readStored(key: string): StoredPending | null {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const data = parsed as Partial<StoredPending>;
    const answers: Record<string, Answer | null> = {};
    if (data.answers && typeof data.answers === 'object') {
      for (const [questionId, answer] of Object.entries(data.answers)) {
        if (answer !== null && (typeof answer !== 'object' || typeof (answer as { kind?: unknown }).kind !== 'string')) continue;
        answers[questionId] = answer;
      }
    }
    const flagged = Array.isArray(data.flagged) ? data.flagged.filter((id): id is string => typeof id === 'string') : null;
    return { v: 1, answers, flagged };
  } catch {
    return null;
  }
}

/** Server answers, overlaid with anything still waiting to be saved. */
export function mergeAnswers(server: AnswerMap, saver: AttemptSaver): AnswerMap {
  const next: AnswerMap = { ...server };
  for (const [questionId, answer] of saver.pendingAnswers()) {
    if (answer === undefined) delete next[questionId];
    else next[questionId] = answer;
  }
  return next;
}
