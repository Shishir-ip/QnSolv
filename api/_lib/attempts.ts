import { z } from 'zod';
import { FieldValue, type Transaction } from 'firebase-admin/firestore';
import type { Answer, Exam, GradingSummary, LeaderboardBoard, LeaderboardEntry, ReviewEntry, Submission } from '../../shared/types.js';
import { applyReview, gradeExam } from '../../shared/grading.js';
import { LIMITS } from '../../shared/constants.js';
import { answerSchema, reviewEntrySchema } from '../../shared/validation.js';
import { ApiError, badRequest, forbidden, header, notFound } from './http.js';
import type { ApiRequest } from './types.js';
import { adminDb } from './firebase.js';
import type { AuthedUser } from './auth.js';
import {
  answersVisibleAt,
  applyPercentToStats,
  buildAttemptPlan,
  examRef,
  loadFullExam,
  pointerFor,
  readException,
  submissionRef,
  type FullExam,
} from './exams.js';
import { rateLimit } from './ratelimit.js';
import { notifyMany } from './notify.js';

/** Small allowance for network latency when deciding whether an attempt was submitted "on time". */
const GRACE_MS = 5000;
/** Longest leaderboard kept inside one exam document. */
const BOARD_LIMIT = 300;

export interface FinishSummary {
  submissionId: string;
  status: Submission['status'];
  grading: GradingSummary;
  answersVisible: boolean;
  autoSubmitted: boolean;
}

export interface AttemptPlan {
  submissionId: string;
  startedAt: number;
  endsAt: number | null;
  durationSec: number | null;
  order: string[];
  optionOrders: Record<string, string[]>;
}

function clientInfo(req: ApiRequest): Submission['client'] {
  const platform = header(req, 'x-client-platform') ?? 'web';
  const version = header(req, 'x-client-version') ?? '';
  return { platform: platform.slice(0, 20), appVersion: version.slice(0, 20) };
}

/** Keeps only well-formed answers to questions that exist in the exam. */
export function validAnswers(answers: Record<string, unknown>, questionIds: Set<string>): Record<string, Answer> {
  const out: Record<string, Answer> = {};
  for (const [questionId, raw] of Object.entries(answers ?? {})) {
    if (!questionIds.has(questionId)) continue;
    const parsed = answerSchema.safeParse(raw);
    if (parsed.success) out[questionId] = parsed.data as Answer;
  }
  return out;
}

/* ───────────── leaderboard board ───────────── */

export const boardRef = (examId: string) => adminDb.doc(`exams/${examId}/meta/board`);

function entryFor(full: FullExam, sub: Submission, grading: GradingSummary): LeaderboardEntry {
  return {
    examId: full.exam.id,
    ownerUid: full.exam.ownerUid,
    studentUid: sub.studentUid,
    name: sub.student.name,
    username: sub.student.username,
    publicId: sub.student.publicId,
    photoURL: sub.student.photoURL,
    obtained: grading.obtained,
    total: grading.total,
    percent: grading.percent,
    attempt: sub.attempt,
    gradedAt: Date.now(),
    submittedAt: sub.submittedAt ?? Date.now(),
    rank: 0,
  };
}

/** Rewrites the board with one student's latest finished attempt (or without them when entry is null). */
function writeBoard(tx: Transaction, exam: Exam, current: LeaderboardBoard | undefined, entry: LeaderboardEntry | null): void {
  const leaving = entry?.studentUid ?? '';
  let entries = (current?.entries ?? []).filter((e) => e.studentUid !== leaving);
  if (entry && exam.settings.leaderboard !== 'off') entries.push(entry);
  entries.sort((a, b) => b.percent - a.percent || a.gradedAt - b.gradedAt);
  tx.set(boardRef(exam.id), {
    examId: exam.id,
    ownerUid: exam.ownerUid,
    updatedAt: Date.now(),
    entries: entries.slice(0, BOARD_LIMIT).map((e, index) => ({ ...e, rank: index + 1 })),
  });
}

/** Takes a student off every board they appear on (used when an account is deleted). */
export async function removeStudentFromBoard(examId: string, studentUid: string): Promise<void> {
  await adminDb.runTransaction(async (tx) => {
    const examSnap = await tx.get(examRef(examId));
    const exam = examSnap.data() as Exam | undefined;
    const board = (await tx.get(boardRef(examId))).data() as LeaderboardBoard | undefined;
    if (!exam || !board || !board.entries.some((e) => e.studentUid === studentUid)) return;
    writeBoard(tx, exam, board, null);
  });
}

/* ───────────── start ───────────── */

export async function startAttempt(user: AuthedUser, examId: string, pledged: boolean): Promise<AttemptPlan> {
  await rateLimit(`start:${user.uid}`, 40, 60_000);
  const full = await loadFullExam(examId);
  if (!full) throw notFound('This exam does not exist or is no longer available.');
  const { exam } = full;

  if (exam.status !== 'published') throw forbidden('This exam is not open.', 'exam_closed');
  if (exam.settings.integrityPledge && !pledged) {
    throw badRequest('Please confirm that you will work honestly before starting.');
  }
  const access = await examRef(examId).collection('access').doc(user.uid).get();
  if (!access.exists) throw new ApiError(403, 'not_assigned', 'You have not been added to this exam.');
  // Guests have no profile — their display name was captured on the access grant at join time.
  const guestName = user.anonymous ? ((access.data()?.name as string | undefined) ?? 'Guest') : null;

  const now = Date.now();
  const exception = await readException(examId, user.uid);
  const deadline = exception.extendedDeadlineAt ?? exam.settings.deadlineAt;
  if (exam.settings.startsAt !== null && now < exam.settings.startsAt) {
    throw new ApiError(403, 'not_open_yet', 'This exam has not opened yet.');
  }
  if (deadline !== null && now >= deadline) {
    throw forbidden('The deadline for this exam has passed.', 'exam_closed');
  }
  const attemptsAllowed = exam.settings.attempts + exception.extraAttempts;

  // An earlier attempt whose time ran out is closed first so its answers are not lost.
  const pointer = (await examRef(examId).collection('attempts').doc(user.uid).get()).data() as { submissionId?: string } | undefined;
  if (pointer?.submissionId) {
    const previous = (await submissionRef(pointer.submissionId).get()).data() as Submission | undefined;
    if (previous?.status === 'inProgress' && previous.endsAt !== null && now > previous.endsAt + GRACE_MS) {
      await finalizeAttempt(previous.id, { auto: true });
    }
  }

  const plan = buildAttemptPlan(full);
  const examDoc = examRef(examId);
  const pointerRef = examDoc.collection('attempts').doc(user.uid);

  return adminDb.runTransaction(async (tx) => {
    const pointer = (await tx.get(pointerRef)).data() as { attempt?: number; submissionId?: string; inProgress?: boolean } | undefined;
    const used = pointer?.attempt ?? 0;

    if (pointer?.inProgress && pointer.submissionId) {
      const open = (await tx.get(submissionRef(pointer.submissionId))).data() as Submission | undefined;
      const stillOpen = open?.status === 'inProgress' && (open.endsAt === null || now <= open.endsAt + GRACE_MS);
      if (stillOpen) {
        throw new ApiError(409, 'already_in_progress', 'You already have this exam open.', { submissionId: pointer.submissionId });
      }
    }
    if (used >= attemptsAllowed) {
      throw new ApiError(403, 'no_attempts_left', 'You have used all your attempts for this exam.');
    }

    const attempt = used + 1;
    const durationSec = exam.settings.durationSec === null ? null : exam.settings.durationSec + exception.extraTimeSec;
    // An untimed exam with a deadline still stops at the deadline.
    const endsAt = durationSec !== null ? now + durationSec * 1000 : deadline;
    const submissionId = `${exam.id}_${user.uid}_${attempt}`;

    tx.set(submissionRef(submissionId), {
      id: submissionId,
      examId: exam.id,
      ownerUid: exam.ownerUid,
      studentUid: user.uid,
      attempt,
      student: { name: guestName ?? user.name, username: user.username ?? '', publicId: user.publicId ?? '', photoURL: user.photoURL ?? null, email: user.email },
      status: 'inProgress',
      startedAt: now,
      endsAt,
      submittedAt: null,
      gradedAt: null,
      reviewedAt: null,
      lastSavedAt: null,
      autoSubmitted: false,
      durationSec,
      order: plan.order,
      optionOrders: plan.optionOrders,
      answers: {},
      grading: null,
      review: null,
      visibilityChanges: 0,
      flagged: [],
      pledged,
      client: { platform: '', appVersion: '' },
    } satisfies Partial<Submission>);
    tx.set(
      pointerRef,
      pointerFor({ id: submissionId, attempt, status: 'inProgress', startedAt: now, endsAt, submittedAt: null, gradedAt: null, grading: null }),
    );
    tx.update(examDoc, { 'stats.attempts': FieldValue.increment(1) });
    return { submissionId, startedAt: now, endsAt, durationSec, order: plan.order, optionOrders: plan.optionOrders };
  });
}

/* ───────────── finish ───────────── */

/**
 * Closes an attempt and marks it. Everything happens in one transaction on the attempt
 * document, so an answer either lands before the snapshot (and is marked) or is rejected
 * by the rules afterwards — nothing can appear after the result was written.
 */
export async function finalizeAttempt(
  submissionId: string,
  opts: { auto: boolean; client?: Submission['client'] },
): Promise<{ submission: Submission; changed: boolean }> {
  const snap = await submissionRef(submissionId).get();
  if (!snap.exists) throw notFound('This attempt could not be found.');
  const current = snap.data() as Submission;
  if (current.status !== 'inProgress') return { submission: current, changed: false };

  const full = await loadFullExam(current.examId);
  if (!full) throw notFound('The exam for this attempt no longer exists.');

  const result = await adminDb.runTransaction(async (tx) => {
    const now = Date.now();
    const ref = submissionRef(submissionId);
    const examDoc = examRef(full.exam.id);
    const boardDoc = boardRef(full.exam.id);

    // ── reads ──
    const fresh = (await tx.get(ref)).data() as Submission | undefined;
    if (!fresh || fresh.status !== 'inProgress') return null;
    const examData = ((await tx.get(examDoc)).data() ?? full.exam) as Exam;
    const board = (await tx.get(boardDoc)).data() as LeaderboardBoard | undefined;

    // ── grade ──
    const questionIds = new Set(full.questions.map((q) => q.id));
    const answers = validAnswers(fresh.answers, questionIds);
    const late = fresh.endsAt !== null && now > fresh.endsAt + GRACE_MS;
    const submittedAt = late && fresh.endsAt !== null ? fresh.endsAt : now;
    const isSurvey = examData.kind === 'survey';
    const grading = gradeExam(full.questions, full.keys, answers, examData.settings.negativeMarks, isSurvey);
    if (!isSurvey && grading.pending === 0 && examData.settings.passPercent > 0) {
      grading.passed = grading.percent >= examData.settings.passPercent;
    }
    // An attempt that ran out of time without a single recorded answer counts as expired.
    const status: Submission['status'] =
      late && Object.keys(answers).length === 0 ? 'expired' : grading.pending > 0 ? 'submitted' : 'graded';

    const next: Submission = {
      ...fresh,
      answers,
      grading,
      status,
      submittedAt: status === 'expired' ? null : submittedAt,
      gradedAt: status === 'graded' ? now : null,
      autoSubmitted: fresh.autoSubmitted || (opts.auto && late),
      client: opts.client ?? fresh.client,
    };

    // ── writes ──
    tx.set(ref, next);
    tx.set(examDoc.collection('attempts').doc(fresh.studentUid), pointerFor(next));
    if (status === 'graded') {
      tx.update(examDoc, {
        stats: applyPercentToStats(examData.stats, { gradedDelta: 1, removePercent: null, addPercent: grading.percent }),
      });
      writeBoard(tx, examData, board, entryFor(full, next, grading));
    }
    return next;
  });

  if (result) return { submission: result, changed: true };
  return { submission: (await submissionRef(submissionId).get()).data() as Submission, changed: false };
}

export async function finishAttempt(user: AuthedUser, req: ApiRequest, submissionId: string): Promise<FinishSummary> {
  const snap = await submissionRef(submissionId).get();
  if (!snap.exists) throw notFound('This attempt could not be found.');
  const sub = snap.data() as Submission;
  if (sub.studentUid !== user.uid) throw notFound('This attempt could not be found.');

  const { submission } = await finalizeAttempt(submissionId, { auto: false, client: clientInfo(req) });
  const full = await loadFullExam(submission.examId);
  return {
    submissionId,
    status: submission.status,
    grading: submission.grading ?? gradeExam([], {}, {}),
    answersVisible: !!full && answersVisibleAt(full.exam, submission, Date.now()),
    autoSubmitted: submission.autoSubmitted,
  };
}

/** Closes every attempt on an exam that is past its end (triggered by the teacher; a student's own finish call does the same). */
export async function finalizeExpired(examId: string): Promise<number> {
  const snap = await adminDb.collection('submissions').where('examId', '==', examId).where('status', '==', 'inProgress').get();
  const now = Date.now();
  let count = 0;
  for (const doc of snap.docs) {
    const sub = doc.data() as Submission;
    if (sub.endsAt !== null && now > sub.endsAt + GRACE_MS) {
      const result = await finalizeAttempt(sub.id, { auto: true });
      if (result.changed) count++;
    }
  }
  return count;
}

/* ───────────── manual marking ───────────── */

export async function reviewSubmission(user: AuthedUser, submissionId: string, reviewInput: unknown): Promise<Submission> {
  const snap = await submissionRef(submissionId).get();
  if (!snap.exists) throw notFound('This attempt does not exist.');
  let sub = snap.data() as Submission;
  if (sub.ownerUid !== user.uid) throw notFound('This attempt does not exist.');

  const full = await loadFullExam(sub.examId);
  if (!full) throw notFound('The exam for this attempt no longer exists.');

  if (sub.status === 'inProgress') {
    // Out of time but still open: close it now so the teacher can mark what was saved.
    if (sub.endsAt !== null && Date.now() > sub.endsAt + GRACE_MS) {
      sub = (await finalizeAttempt(submissionId, { auto: true })).submission;
    }
    if (sub.status === 'inProgress') throw badRequest('This attempt is still in progress. Marks can be saved once the student finishes.');
  }
  if (sub.status === 'expired') throw badRequest('This attempt ran out of time without any answers to mark.');

  const parsed = z.object({ review: z.record(z.string().max(64), reviewEntrySchema) }).safeParse({ review: reviewInput });
  if (!parsed.success) throw badRequest('The marks you entered are not valid.', parsed.error.issues.slice(0, 5));

  const entries: Record<string, ReviewEntry> = {};
  for (const [questionId, entry] of Object.entries(parsed.data.review)) {
    const question = full.questions.find((q) => q.id === questionId);
    // Passages roll up their sub-questions, so they are never marked directly.
    if (!question || question.type === 'passage') continue;
    entries[questionId] = {
      awarded: Math.min(question.marks, Math.max(0, entry.awarded)),
      comment: entry.comment.trim().slice(0, LIMITS.maxExplanationLength),
    };
  }

  const result = await adminDb.runTransaction(async (tx) => {
    const now = Date.now();
    const ref = submissionRef(submissionId);
    const examDoc = examRef(full.exam.id);
    const boardDoc = boardRef(full.exam.id);

    // ── reads ──
    const fresh = (await tx.get(ref)).data() as Submission | undefined;
    if (!fresh || fresh.status === 'inProgress') return null;
    const examData = (await tx.get(examDoc)).data() as Exam | undefined;
    const board = (await tx.get(boardDoc)).data() as LeaderboardBoard | undefined;

    // ── grade ──
    const merged: Record<string, ReviewEntry> = { ...(fresh.review ?? {}), ...entries };
    const questionIds = new Set(full.questions.map((q) => q.id));
    const base = fresh.grading ?? gradeExam(full.questions, full.keys, validAnswers(fresh.answers, questionIds), full.exam.settings.negativeMarks, full.exam.kind === 'survey');
    const grading = applyReview(base, full.questions, merged, full.exam.settings.passPercent);
    const status: Submission['status'] = grading.pending === 0 ? 'graded' : 'submitted';
    const wasGraded = fresh.status === 'graded';

    const next: Submission = {
      ...fresh,
      grading,
      review: merged,
      status,
      reviewedAt: now,
      gradedAt: status === 'graded' ? fresh.gradedAt ?? now : null,
    };

    // ── writes ──
    tx.set(ref, next);
    tx.set(examDoc.collection('attempts').doc(fresh.studentUid), pointerFor(next));
    if (examData && status === 'graded') {
      tx.update(examDoc, {
        stats: applyPercentToStats(examData.stats, {
          gradedDelta: wasGraded ? 0 : 1,
          removePercent: wasGraded ? fresh.grading?.percent ?? null : null,
          addPercent: grading.percent,
        }),
      });
      writeBoard(tx, examData, board, entryFor(full, next, grading));
    }
    return next;
  });

  if (!result) throw badRequest('This attempt is still in progress. Marks can be saved once the student finishes.');

  await notifyMany([result.studentUid], {
    type: 'exam_graded',
    title: result.status === 'graded' ? 'Your marks are ready' : 'Feedback added',
    body:
      result.status === 'graded'
        ? `You scored ${result.grading?.percent ?? 0}% on "${full.exam.title}".`
        : `Your teacher added feedback on "${full.exam.title}".`,
    data: { examId: full.exam.id, submissionId, path: `/student/exams/${full.exam.id}/result/${submissionId}` },
    from: { uid: user.uid, name: user.name },
  });
  return result;
}
