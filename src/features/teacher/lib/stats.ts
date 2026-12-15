/**
 * Pure helpers shared by the teacher screens: status presentation, score bands,
 * sorting, ranking and per-question aggregates. Nothing here touches React.
 */
import type { ExamStatus, ShowAnswersMode, Submission, SubmissionStatus, Verdict } from '@shared/types';
import type { Tone } from '@/components/ui/Card';

export type SortDir = 'asc' | 'desc';
export interface SortState {
  id: string;
  dir: SortDir;
}

/* ───────────── presentation metadata ───────────── */

export const examStatusMeta: Record<ExamStatus, { label: string; tone: Tone }> = {
  draft: { label: 'Draft', tone: 'neutral' },
  published: { label: 'Published', tone: 'success' },
  archived: { label: 'Archived', tone: 'neutral' },
};

export const submissionStatusMeta: Record<SubmissionStatus, { label: string; tone: Tone }> = {
  inProgress: { label: 'In progress', tone: 'info' },
  submitted: { label: 'Awaiting marking', tone: 'warning' },
  graded: { label: 'Marked', tone: 'success' },
  expired: { label: 'Expired', tone: 'neutral' },
};

export const showAnswersLabel: Record<ShowAnswersMode, string> = {
  afterFinish: 'After finishing',
  afterDeadline: 'After the deadline',
  afterReview: 'After marking',
  never: 'Never',
};

/* ───────────── attempt classification ───────────── */

/** Finished = the student can no longer change it (submitted, marked or expired). */
export function isFinished(sub: Submission): boolean {
  return sub.status !== 'inProgress';
}

/** A submitted attempt is waiting for the teacher's marks. */
export function needsMarking(sub: Submission): boolean {
  return sub.status === 'submitted';
}

/** Attempts a teacher may mark: submitted (first marking) or graded (re-marking). */
export function canReview(sub: Submission): boolean {
  return sub.status === 'submitted' || sub.status === 'graded';
}

/** Carries a final score: nothing is left for the teacher to mark. */
export function isScored(sub: Submission): boolean {
  const grading = sub.grading;
  return canReview(sub) && grading !== null && (sub.status === 'graded' || grading.pending === 0);
}

export function percentOf(sub: Submission): number | null {
  return sub.grading ? sub.grading.percent : null;
}

/** Final percent of a marked attempt, or null when the attempt has no final score. */
export function scoreOf(sub: Submission): number | null {
  return isScored(sub) && sub.grading ? sub.grading.percent : null;
}

export function didPass(percent: number, passPercent: number): boolean {
  return percent >= passPercent;
}

/** Seconds the student had used. Live attempts keep counting from `now`; expired ones are unknown. */
export function timeUsedSec(sub: Submission, now: number): number | null {
  const end = sub.submittedAt ?? (sub.status === 'inProgress' ? now : null);
  return end === null ? null : Math.max(0, Math.round((end - sub.startedAt) / 1000));
}

/** True while an attempt is still open even though its own clock or the exam deadline has run out. */
export function isOverdue(sub: Submission, deadlineAt: number | null, now: number): boolean {
  if (sub.status !== 'inProgress') return false;
  return (sub.endsAt !== null && now > sub.endsAt) || (deadlineAt !== null && now > deadlineAt);
}

/* ───────────── numbers ───────────── */

export type Band = 'high' | 'mid' | 'low';

export function bandOf(percent: number): Band {
  return percent >= 80 ? 'high' : percent >= 50 ? 'mid' : 'low';
}

export const bandTone: Record<Band, Tone> = { high: 'success', mid: 'warning', low: 'danger' };

export function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function maxOf(values: number[]): number | null {
  return values.length === 0 ? null : Math.max(...values);
}

export function round(value: number, digits = 1): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/** Share as a whole-number percent, or null when there is nothing to share out. */
export function share(part: number, total: number): number | null {
  return total === 0 ? null : Math.round((part / total) * 100);
}

/* ───────────── sorting and searching ───────────── */

const collate = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

export function compareText(a: string, b: string, dir: SortDir = 'asc'): number {
  const result = collate.compare(a, b);
  return dir === 'asc' ? result : -result;
}

/** Numbers with nulls always last, whichever way the sort runs. */
export function compareNumbers(a: number | null, b: number | null, dir: SortDir = 'desc'): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return dir === 'asc' ? a - b : b - a;
}

/** Newest submission first (attempts never submitted fall back to their start time). */
export function byNewest(a: Submission, b: Submission): number {
  return (b.submittedAt ?? b.startedAt) - (a.submittedAt ?? a.startedAt);
}

/** By student name, then attempt number — the order teachers mark in. */
export function byStudent(a: Submission, b: Submission): number {
  return compareText(a.student.name, b.student.name) || a.attempt - b.attempt;
}

/** Case-insensitive "contains" over several fields; a leading @ or # is ignored. */
export function matchesQuery(fields: Array<string | number | null | undefined>, query: string): boolean {
  const needle = query.trim().toLowerCase().replace(/^[#@]/, '');
  if (!needle) return true;
  return fields.some((field) => field !== null && field !== undefined && String(field).toLowerCase().includes(needle));
}

/* ───────────── ranking ───────────── */

/** Competition ranking (1, 2, 2, 4). Rows must already be sorted by `key`, best first. */
export function ranksFor<T>(rows: T[], key: (row: T) => number): number[] {
  const ranks: number[] = [];
  rows.forEach((row, index) => {
    const previous = index > 0 ? rows[index - 1] : undefined;
    ranks.push(previous && key(row) === key(previous) ? ranks[index - 1]! : index + 1);
  });
  return ranks;
}

/* ───────────── per-question aggregates ───────────── */

export interface QuestionStat {
  /** Marks awarded across every marked attempt. Attempts still awaiting marks are left out. */
  awarded: number;
  /** Marks available across those same attempts. */
  max: number;
  /** Attempts that contained the question, including ones awaiting marks. */
  attempts: number;
  counts: Record<Verdict, number>;
}

/**
 * Rolls up `grading.perQuestion` of every attempt. Passages are rolled up by the server as a
 * weighted average of their sub-questions, so they can never be the single hardest question.
 */
export function collectQuestionStats(subs: Submission[]): Map<string, QuestionStat> {
  const stats = new Map<string, QuestionStat>();
  for (const sub of subs) {
    if (!canReview(sub) || !sub.grading) continue;
    for (const [id, result] of Object.entries(sub.grading.perQuestion)) {
      const entry = stats.get(id) ?? { awarded: 0, max: 0, attempts: 0, counts: { correct: 0, wrong: 0, partial: 0, pending: 0, unanswered: 0 } };
      entry.attempts++;
      entry.counts[result.verdict]++;
      if (result.verdict !== 'pending') {
        entry.awarded += result.awarded;
        entry.max += result.max;
      }
      stats.set(id, entry);
    }
  }
  return stats;
}

/** Share of the available marks a question earned: null when nothing could be earned. */
export function statRatio(stat: QuestionStat): number | null {
  return stat.max > 0 ? (stat.awarded / stat.max) * 100 : null;
}

export interface Hardest {
  id: string;
  ratio: number;
  awarded: number;
  max: number;
}

/** The questions with the lowest earned share of marks, hardest first. */
export function hardestQuestions(stats: Map<string, QuestionStat>, limit = 3): Hardest[] {
  const rows: Hardest[] = [];
  for (const [id, stat] of stats) {
    const ratio = statRatio(stat);
    if (ratio !== null) rows.push({ id, ratio, awarded: stat.awarded, max: stat.max });
  }
  return rows.sort((a, b) => a.ratio - b.ratio).slice(0, limit);
}

/* ───────────── time ───────────── */

/** Start of the current calendar month — "added this month" is a calendar idea, not a rolling one. */
export function startOfMonth(now: number): number {
  const date = new Date(now);
  return new Date(date.getFullYear(), date.getMonth(), 1).getTime();
}

export const DAY_MS = 86_400_000;
