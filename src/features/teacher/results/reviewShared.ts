/* Pure helpers for marking: what the teacher has changed, and how an attempt's questions are ordered. */
import type { PassageQuestion, Question, QuestionResult, ReviewEntry, Submission, Verdict } from '@shared/types';
import { flattenForAttempt } from '@shared/questions';

/** Marks and comments the teacher has typed but not saved, per submission then per question. */
export type Drafts = Record<string, Record<string, ReviewEntry>>;

/** What is stored on the attempt right now for one question. */
export function baseEntry(sub: Submission, questionId: string): ReviewEntry {
  return { awarded: sub.grading?.perQuestion[questionId]?.awarded ?? 0, comment: sub.review?.[questionId]?.comment ?? '' };
}

/** Same rule as applyReview on the server: full marks = correct, zero = wrong, anything between = partial. */
export function verdictForMarks(awarded: number, max: number): Verdict {
  if (max > 0 && awarded >= max) return 'correct';
  return awarded <= 0 ? 'wrong' : 'partial';
}

/** Whether a draft entry would change what is stored (and so must be sent to the server). */
export function isChanged(sub: Submission, questionId: string, entry: ReviewEntry): boolean {
  const base = baseEntry(sub, questionId);
  // A pending (hand-marked) question has no decision yet: any teacher entry — even
  // "Wrong" / 0, which equals the placeholder awarded — finalises it and must be saved.
  if (sub.grading?.perQuestion[questionId]?.verdict === 'pending') return true;
  return entry.awarded !== base.awarded || entry.comment !== base.comment;
}

/** Only the entries that differ from what is already stored. */
export function changedEntries(sub: Submission, draft: Record<string, ReviewEntry>): Record<string, ReviewEntry> {
  const changed: Record<string, ReviewEntry> = {};
  for (const [questionId, entry] of Object.entries(draft)) {
    if (isChanged(sub, questionId, entry)) changed[questionId] = entry;
  }
  return changed;
}

/** The verdict a question shows once the teacher's draft is applied. */
export function draftVerdict(result: QuestionResult | undefined, draft: ReviewEntry | undefined): Verdict {
  if (!draft) return result?.verdict ?? 'unanswered';
  // A comment alone leaves an automatically marked question's verdict alone.
  if (result && result.verdict !== 'pending' && result.awarded === draft.awarded) return result.verdict;
  return verdictForMarks(draft.awarded, result?.max ?? 0);
}

/** The questions of one attempt in the order the student saw them, passages included. */
export function attemptQuestions(sub: Submission, questions: Question[]): Question[] {
  const byId = new Map(questions.map((question) => [question.id, question]));
  const order = sub.order.length > 0 ? sub.order : flattenForAttempt(questions).map((question) => question.id);
  return order.map((id) => byId.get(id)).filter((question): question is Question => question !== undefined);
}

export interface Answerable {
  question: Question;
  /** The passage this question sits under, if any. */
  passage: PassageQuestion | null;
  /** Position among answerable questions in exam order, starting at 1. */
  number: number;
}

/** Every answerable question in exam order, numbered the way a student meets them. */
export function answerableQuestions(questions: Question[]): Answerable[] {
  const byId = new Map(questions.map((question) => [question.id, question]));
  const out: Answerable[] = [];
  let number = 0;
  for (const question of flattenForAttempt(questions)) {
    if (question.type === 'passage') continue;
    const parent = question.parentId ? byId.get(question.parentId) : undefined;
    out.push({ question, passage: parent && parent.type === 'passage' ? parent : null, number: ++number });
  }
  return out;
}
