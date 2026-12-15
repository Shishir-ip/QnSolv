import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { ExamException, InboxEntry, Submission } from '@shared/types';
import { getException, subscribeInbox } from '@/data/exams';
import { subscribeStudentSubmissions, subscribeSubmission } from '@/data/submissions';
import { cachedExamSettings, useExamSettings } from './settingsCache';
import { answersVisible, visiblePercent } from './visibility';

/* ───────────── live lists ───────────── */

type Starter<T> = (onChange: (data: T) => void, onError: (err: Error) => void) => () => void;

interface Live<T> {
  /** undefined until the first snapshot arrives. */
  data: T | undefined;
  /** No snapshot arrived in time, or the listener failed. */
  failed: boolean;
  retry: () => void;
}

/**
 * Wraps a Firestore listener so screens can tell "still loading" from "couldn't load":
 * Firestore keeps waiting silently when a device is offline with nothing cached.
 * Pass `null` as the starter to stay idle.
 */
function useLive<T>(starter: Starter<T> | null, deps: unknown[]): Live<T> {
  const [data, setData] = useState<T | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const starterRef = useRef(starter);
  starterRef.current = starter;

  useEffect(() => {
    if (!starterRef.current) return;
    let arrived = false;
    setData(undefined);
    setFailed(false);
    let unsubscribe = () => {};
    try {
      unsubscribe = starterRef.current(
        (next) => {
          arrived = true;
          setFailed(false);
          setData(next);
        },
        () => setFailed(true),
      );
    } catch {
      setFailed(true);
    }
    const timer = window.setTimeout(() => {
      if (!arrived) setFailed(true);
    }, 15_000);
    return () => {
      unsubscribe();
      window.clearTimeout(timer);
    };
    // `deps` identify the subscription (uid, id); `attempt` re-runs it on retry.
  }, [...deps, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { data: starter ? data : undefined, failed: !!starter && failed, retry };
}

/** The signed-in student's exams, newest first. */
export const useInbox = (uid: string | undefined): Live<InboxEntry[]> =>
  useLive<InboxEntry[]>(uid ? (onChange) => subscribeInbox(uid, onChange) : null, [uid]);

/** Every attempt the signed-in student has ever made. */
export const useStudentSubmissions = (uid: string | undefined): Live<Submission[]> =>
  useLive<Submission[]>(uid ? (onChange) => subscribeStudentSubmissions(uid, onChange) : null, [uid]);

/** One attempt, live. Data is null when the document does not exist. */
export const useSubmission = (submissionId: string | undefined): Live<Submission | null> =>
  useLive<Submission | null>(
    submissionId ? (onChange, onError) => subscribeSubmission(submissionId, onChange, onError) : null,
    [submissionId],
  );

/* ───────────── score visibility for lists ───────────── */

const exceptionCache = new Map<string, Promise<ExamException | null>>();

/** Personal accommodations (extra time, extra attempts) for the given exams. Reads each one once per session. */
export function useExceptions(uid: string | undefined, examIds: string[]): Record<string, ExamException> {
  const [known, setKnown] = useState<Record<string, ExamException>>({});
  const key = examIds.join(',');

  useEffect(() => {
    if (!uid || !key) return;
    let alive = true;
    for (const examId of key.split(',')) {
      let task = exceptionCache.get(examId);
      if (!task) {
        task = getException(examId, uid).catch(() => null);
        exceptionCache.set(examId, task);
      }
      void task.then((exception) => {
        if (alive && exception) setKnown((prev) => ({ ...prev, [examId]: exception }));
      });
    }
    return () => {
      alive = false;
    };
  }, [uid, key]);

  return known;
}

/**
 * Decides for each finished attempt whether its score may be shown. Inbox entries say when
 * answers are released but not whether the teacher hides scores, so the exam's settings are
 * read only for the attempts the inbox entry alone cannot settle.
 */
export function usePercentRule(
  entries: InboxEntry[],
  submissions: Submission[],
  now: number,
): { percentOf: (submission: Submission) => number | null; loading: boolean } {
  const byExam = useMemo(() => new Map(entries.map((entry) => [entry.examId, entry])), [entries]);
  const undecided = useMemo(() => {
    const ids = new Set<string>();
    for (const submission of submissions) {
      if (submission.status === 'inProgress' || !submission.grading) continue;
      const entry = byExam.get(submission.examId);
      if (!entry) continue;
      if (!answersVisible(entry, submission, now) && !cachedExamSettings(submission.examId)) ids.add(submission.examId);
    }
    return [...ids];
  }, [byExam, submissions, now]);
  const { settings, loading } = useExamSettings(undecided);

  const percentOf = useCallback(
    (submission: Submission): number | null => {
      const entry = byExam.get(submission.examId);
      if (!entry) return null;
      return visiblePercent(
        submission,
        { showAnswers: entry.showAnswers, deadlineAt: entry.deadlineAt, showScore: settings[submission.examId]?.showScore ?? null },
        now,
      );
    },
    [byExam, settings, now],
  );

  return { percentOf, loading };
}

/* ───────────── misc ───────────── */

/** True once `loading` has lasted longer than `ms` — used to show a "still trying" hint. */
export function useSlow(loading: boolean, ms = 8000): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (!loading) return;
    const timer = window.setTimeout(() => setSlow(true), ms);
    return () => window.clearTimeout(timer);
  }, [loading, ms]);
  return slow && loading;
}

/** Asks before the tab is closed or reloaded while `active`. */
export function useBeforeUnload(active: boolean, message: string) {
  const messageRef = useRef(message);
  messageRef.current = message;
  useEffect(() => {
    if (!active) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = messageRef.current;
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [active]);
}

/* ───────────── back-button guard ───────────── */

interface GuardState {
  qnsolvGuard?: boolean;
  from?: string;
}

/**
 * The browser and Android back buttons would otherwise leave a running attempt without a word.
 * A guard entry with the same URL is pushed on mount, so "back" always lands inside this page:
 * the popstate is swallowed before the router sees it, the guard is re-armed and `onBack`
 * decides what happens. `leave()` departs for good and takes the guard entry with it.
 */
export function useBackGuard(onBack: () => void) {
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state as GuardState | null;
  const here = useRef({ pathname: location.pathname, search: location.search });
  const from = useRef(state?.from);
  const armed = useRef(false);
  const left = useRef(false);
  const job = useRef<{ to: string | null } | null>(null);
  const scrollY = useRef(0);
  const handler = useRef(onBack);
  handler.current = onBack;

  const rearm = useCallback(() => {
    navigate({ pathname: here.current.pathname, search: here.current.search }, { state: { qnsolvGuard: true, from: from.current }, preventScrollReset: true });
    armed.current = true;
  }, [navigate]);

  useEffect(() => {
    // A reload on the guard entry must not stack a second one.
    if (state?.qnsolvGuard) armed.current = true;
    else rearm();
    // Runs once per mount on purpose: the guard belongs to this page instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onScroll = () => {
      scrollY.current = window.scrollY;
    };
    const onPop = (event: PopStateEvent) => {
      const pending = job.current;
      if (pending !== null) {
        // Our own departure: finish it now that the guard entry has been popped.
        job.current = null;
        if (pending.to) navigate(pending.to, { replace: true });
        return;
      }
      if (!armed.current || left.current) return;
      // Registered with capture so this runs before the router's own popstate listener.
      event.stopImmediatePropagation();
      const y = scrollY.current;
      rearm();
      window.requestAnimationFrame(() => window.scrollTo({ top: y, behavior: 'instant' }));
      handler.current();
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('popstate', onPop, true);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('popstate', onPop, true);
    };
  }, [navigate, rearm]);

  /** Leaves the page for good, dropping the guard entry so Back cannot reopen it. */
  const leave = useCallback(
    (to: string, popStraightTo?: string) => {
      if (left.current) return;
      left.current = true;
      if (!armed.current) {
        navigate(to, { replace: true });
        return;
      }
      armed.current = false;
      // Opened from `popStraightTo`? Step back twice and land there; otherwise replace the runner entry.
      const straightBack = popStraightTo !== undefined && from.current === popStraightTo;
      job.current = { to: straightBack ? null : to };
      navigate(straightBack ? -2 : -1);
      // Same-document traversal always raises popstate; this is only a safety net.
      window.setTimeout(() => {
        const waiting = job.current;
        if (waiting === null) return;
        job.current = null;
        navigate(to, { replace: true });
      }, 700);
    },
    [navigate],
  );

  return leave;
}
