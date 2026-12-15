import type { ExamException, InboxEntry, Submission } from '@shared/types';
import type { Tone } from '@/components/ui/Card';
import { LIMITS } from '@shared/constants';
import { formatDate } from '@/lib/format';

/**
 * Where one exam sits from the student's point of view. One exam is in exactly one state;
 * the tabs on the home screen are filters, so some states show up under more than one tab.
 */
export type ExamCardState =
  | 'new' // never started, can start now
  | 'upcoming' // opens at a later time
  | 'inProgress'
  | 'timeUp' // still open on the server, but the clock has run out
  | 'retake' // finished before, another attempt is available
  | 'awaitingMarks'
  | 'marked'
  | 'expired' // closed without a finished attempt
  | 'closed'; // unpublished or archived

export interface ExamSummary {
  state: ExamCardState;
  /** The attempt with the highest attempt number. */
  latest: Submission | null;
  /** This student's attempts on the exam, by attempt number. */
  attempts: Submission[];
  attemptsUsed: number;
  attemptsAllowed: number;
  attemptsLeft: number;
  /** At least one attempt was submitted (including auto-submitted ones). */
  hasFinished: boolean;
  startsAt: number | null;
  /** Includes a personal extension when one was granted. */
  deadlineAt: number | null;
  deadlinePassed: boolean;
  /** Includes extra time when it was granted. */
  durationSec: number | null;
  /** A new attempt may be started right now. */
  open: boolean;
  canStart: boolean;
  canResume: boolean;
}

export type HomeTab = 'todo' | 'inProgress' | 'completed' | 'expired';

const byAttempt = (a: Submission, b: Submission) => a.attempt - b.attempt;

function finishedState(submission: Submission | null): ExamCardState {
  if (submission?.status === 'graded') return 'marked';
  if (submission?.status === 'expired') return 'expired';
  return 'awaitingMarks';
}

export function attemptsAllowedFor(entry: Pick<InboxEntry, 'attempts'>, exception: ExamException | null): number {
  return Math.max(1, entry.attempts) + (exception?.extraAttempts ?? 0);
}

/** Puts an exam, the student's attempts and any personal exception into one state. */
export function summarizeExam(entry: InboxEntry, attempts: Submission[], exception: ExamException | null, now: number): ExamSummary {
  const sorted = attempts.filter((s) => s.examId === entry.examId).sort(byAttempt);
  const latest = sorted[sorted.length - 1] ?? null;
  const hasFinished = sorted.some((s) => s.status !== 'inProgress');

  const attemptsAllowed = attemptsAllowedFor(entry, exception);
  const attemptsUsed = sorted.length;
  const attemptsLeft = Math.max(0, attemptsAllowed - attemptsUsed);

  const startsAt = entry.startsAt ?? null;
  const extension = exception?.extendedDeadlineAt ?? null;
  const deadlineAt = extension !== null ? Math.max(extension, entry.deadlineAt ?? extension) : (entry.deadlineAt ?? null);
  const durationSec = entry.durationSec === null ? null : Math.max(LIMITS.minDurationSec, entry.durationSec + (exception?.extraTimeSec ?? 0));

  const published = entry.status === 'published';
  const started = startsAt === null || startsAt <= now;
  const deadlinePassed = deadlineAt !== null && deadlineAt <= now;

  let state: ExamCardState;
  if (latest?.status === 'inProgress') {
    state = latest.endsAt !== null && latest.endsAt <= now ? 'timeUp' : 'inProgress';
  } else if (!published) {
    state = hasFinished ? finishedState(latest) : 'closed';
  } else if (!started) {
    state = 'upcoming';
  } else if (deadlinePassed) {
    state = hasFinished ? finishedState(latest) : 'expired';
  } else if (attemptsLeft === 0) {
    state = finishedState(latest);
  } else {
    state = hasFinished ? 'retake' : 'new';
  }

  const open = published && started && !deadlinePassed;
  return {
    state,
    latest,
    attempts: sorted,
    attemptsUsed,
    attemptsAllowed,
    attemptsLeft,
    hasFinished,
    startsAt,
    deadlineAt,
    deadlinePassed,
    durationSec,
    open,
    canStart: open && (state === 'new' || state === 'retake'),
    canResume: state === 'inProgress' || state === 'timeUp',
  };
}

/** Which home tabs list this exam. */
export function tabsFor(summary: ExamSummary): HomeTab[] {
  const tabs: HomeTab[] = [];
  if (summary.state === 'new' || summary.state === 'retake' || summary.state === 'upcoming') tabs.push('todo');
  if (summary.canResume) tabs.push('inProgress');
  if (summary.hasFinished) tabs.push('completed');
  if (summary.state === 'expired' || summary.state === 'closed' || (summary.hasFinished && summary.attemptsLeft === 0)) tabs.push('expired');
  return tabs;
}

export function examBadge(summary: ExamSummary): { label: string; tone: Tone } {
  const latest = summary.latest;
  switch (summary.state) {
    case 'new':
      return { label: 'New', tone: 'info' };
    case 'retake':
      return { label: 'Not started', tone: 'neutral' };
    case 'inProgress':
      return { label: 'In progress', tone: 'warning' };
    case 'timeUp':
      return { label: "Time's up", tone: 'danger' };
    case 'upcoming':
      return { label: `Opens ${formatDate(summary.startsAt, { month: 'short', day: 'numeric' })}`, tone: 'neutral' };
    case 'awaitingMarks':
      return latest?.grading && latest.grading.pending > 0 ? { label: 'Awaiting marks', tone: 'info' } : { label: 'Submitted', tone: 'info' };
    case 'marked':
      return { label: 'Marked', tone: 'success' };
    case 'expired':
      return { label: 'Expired', tone: 'danger' };
    case 'closed':
      return { label: 'Closed', tone: 'neutral' };
  }
}

/** "1 of 2 attempts", "Last attempt" — how many tries are left. */
export function attemptsText(summary: ExamSummary): string {
  if (summary.attemptsAllowed === 1) return summary.attemptsUsed === 0 ? '1 attempt' : 'Attempt used';
  return `${summary.attemptsUsed} of ${summary.attemptsAllowed} attempts`;
}

export function greetingFor(date: Date = new Date()): string {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export const firstNameOf = (name: string | null | undefined): string => (name?.trim().split(/\s+/)[0] ?? '') || 'there';

/** Firestore refuses a read this account was never granted — as opposed to a network failure. */
export function isPermissionDenied(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && (err as { code?: unknown }).code === 'permission-denied';
}
