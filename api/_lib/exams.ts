import { FieldValue, type DocumentSnapshot } from 'firebase-admin/firestore';
import type { Exam, ExamAccess, ExamException, ExamSettings, GuestInfo, InboxEntry, LatestAttempt, Question, AnswerKey } from '../../shared/types.js';
import {
  flattenForAttempt,
  hasCompleteKey,
  isQuestionComplete,
  QUESTION_TYPE_MAP,
  seededRandom,
  shufflableIds,
  shuffle,
  sortQuestions,
} from '../../shared/questions.js';
import { examSettingsSchema, questionSchema } from '../../shared/validation.js';
import { notFound } from './http.js';
import { adminDb } from './firebase.js';
import type { AuthedUser } from './auth.js';

export interface FullExam {
  exam: Exam;
  questions: Question[];
  keys: Record<string, AnswerKey>;
}

export const round2 = (n: number) => Math.round(n * 100) / 100;
export const examRef = (examId: string) => adminDb.doc(`exams/${examId}`);
export const submissionRef = (id: string) => adminDb.doc(`submissions/${id}`);
export const answerKeyRef = (examId: string) => adminDb.doc(`exams/${examId}/meta/answerKey`);

export async function loadFullExam(examId: string): Promise<FullExam | null> {
  const [examSnap, questionsSnap, keySnap] = await Promise.all([
    examRef(examId).get(),
    examRef(examId).collection('questions').get(),
    answerKeyRef(examId).get(),
  ]);
  if (!examSnap.exists) return null;
  const keyData = keySnap.data() as { answers?: Record<string, AnswerKey> } | undefined;
  return {
    exam: examSnap.data() as Exam,
    questions: sortQuestions(questionsSnap.docs.map((d) => d.data() as Question)),
    keys: keyData?.answers ?? {},
  };
}

/** Loads an exam and insists that the caller owns it (404 otherwise, so ids can't be probed). */
export async function ownedExam(user: AuthedUser, examId: string): Promise<FullExam> {
  const full = await loadFullExam(examId);
  if (!full || full.exam.ownerUid !== user.uid) throw notFound('This exam does not exist.');
  return full;
}

export const topLevelOf = (questions: Question[]): Question[] => questions.filter((q) => q.parentId === null);

export function computeTotals(questions: Question[]): { totalMarks: number; questionCount: number } {
  const top = topLevelOf(questions);
  return { totalMarks: round2(top.reduce((sum, q) => sum + q.marks, 0)), questionCount: top.length };
}

/** Everything that stops an exam from being publishable. An empty list means it is ready. */
export function examProblems(full: FullExam): string[] {
  const { exam, questions, keys } = full;
  const problems: string[] = [];
  const settings = exam.settings as ExamSettings;
  // Surveys collect ungraded responses, so they never need an answer key.
  const isSurvey = exam.kind === 'survey';

  if (!examSettingsSchema.safeParse(settings).success) {
    problems.push('Some exam settings are invalid. Open the settings panel and check the values.');
  }
  if (settings.startsAt !== null && settings.deadlineAt !== null && settings.deadlineAt <= settings.startsAt) {
    problems.push('The deadline must be later than the start time.');
  }
  if (settings.showAnswers === 'afterDeadline' && settings.deadlineAt === null) {
    problems.push('"Show answers after the deadline" needs a deadline. Set one or pick another option.');
  }
  if (settings.leaderboard === 'afterDeadline' && settings.deadlineAt === null) {
    problems.push('"Leaderboard after the deadline" needs a deadline. Set one or pick another option.');
  }

  const top = topLevelOf(questions);
  if (top.length === 0) problems.push('Add at least one question.');
  const subset = settings.randomSubset ?? 0;
  if (subset > 0 && subset > top.length) {
    problems.push(`The random subset (${subset}) is larger than the number of questions (${top.length}).`);
  }

  questions.forEach((q, index) => {
    const n = index + 1;
    const label = QUESTION_TYPE_MAP[q.type]?.label ?? q.type;
    if (!questionSchema.safeParse(q).success) {
      problems.push(`Question ${n} (${label}) has invalid content.`);
      return;
    }
    if (!isQuestionComplete(q)) problems.push(`Question ${n} (${label}) is missing its text or options.`);
    if (!isSurvey && q.type !== 'passage' && !hasCompleteKey(q, keys[q.id])) problems.push(`Question ${n}: set the correct answer.`);
    if (q.type === 'passage' && q.children.length === 0) problems.push(`Question ${n}: the passage has no sub-questions.`);
    if (q.parentId !== null) {
      const parent = questions.find((p) => p.id === q.parentId);
      if (!parent || parent.type !== 'passage' || !parent.children.includes(q.id)) {
        problems.push(`A sub-question of question ${n} lost its passage. Delete and re-add it.`);
      }
    }
  });

  return [...new Set(problems)];
}

/* ───────────── inbox copies (what students see in their lists) ───────────── */

async function ownerDisplayName(uid: string): Promise<string> {
  const name = (await adminDb.doc(`users/${uid}`).get()).get('name');
  return typeof name === 'string' && name.trim() ? name.trim() : 'Teacher';
}

export async function inboxSnapshot(full: FullExam): Promise<Omit<InboxEntry, 'assignedAt' | 'via'>> {
  const { exam } = full;
  const { totalMarks, questionCount } = computeTotals(full.questions);
  return {
    examId: exam.id,
    ownerUid: exam.ownerUid,
    ownerName: await ownerDisplayName(exam.ownerUid),
    title: exam.title,
    subject: exam.subject,
    description: exam.description,
    status: exam.status,
    questionCount,
    totalMarks,
    durationSec: exam.settings.durationSec,
    startsAt: exam.settings.startsAt,
    deadlineAt: exam.settings.deadlineAt,
    requirePassword: exam.settings.requirePassword,
    linkSharing: exam.settings.linkSharing,
    showAnswers: exam.settings.showAnswers,
    attempts: exam.settings.attempts,
    leaderboard: exam.settings.leaderboard,
    updatedAt: Date.now(),
  };
}

export async function listAccess(examId: string): Promise<ExamAccess[]> {
  const snap = await examRef(examId).collection('access').get();
  return snap.docs.map((d) => d.data() as ExamAccess);
}

/** Rewrites every assigned student's copy of the exam so their lists show the latest version. */
export async function refreshInbox(full: FullExam): Promise<number> {
  // Guests have no profile or inbox — their copy lives on the access doc only.
  const access = (await listAccess(full.exam.id)).filter((a) => a.via !== 'guest');
  if (access.length === 0) return 0;
  const snapshot = await inboxSnapshot(full);
  for (let i = 0; i < access.length; i += 400) {
    const batch = adminDb.batch();
    for (const entry of access.slice(i, i + 400)) {
      batch.set(adminDb.doc(`users/${entry.uid}/inbox/${full.exam.id}`), { ...snapshot, via: entry.via }, { merge: true });
    }
    await batch.commit();
  }
  return access.length;
}

/* ───────────── access & roster ───────────── */

export interface StudentIdentity {
  uid: string;
  name: string;
  username: string;
  publicId: string;
  photoURL: string | null;
  email: string | null;
}

/** Looks up students' own records; unknown, unonboarded and non-student ids are dropped. */
export async function resolveStudents(uids: string[]): Promise<Map<string, StudentIdentity>> {
  const out = new Map<string, StudentIdentity>();
  const unique = [...new Set(uids)].filter((uid) => typeof uid === 'string' && uid.length >= 20);
  for (let i = 0; i < unique.length; i += 100) {
    const slice = unique.slice(i, i + 100);
    const snaps = await adminDb.getAll(...slice.map((uid) => adminDb.doc(`users/${uid}`)));
    for (const snap of snaps) {
      if (!snap.exists || snap.get('role') !== 'student' || snap.get('onboarded') !== true) continue;
      const photo = snap.get('photoURL');
      const email = snap.get('email');
      out.set(snap.id, {
        uid: snap.id,
        name: String(snap.get('name') ?? 'Student'),
        username: String(snap.get('username') ?? ''),
        publicId: String(snap.get('publicId') ?? ''),
        photoURL: typeof photo === 'string' ? photo : null,
        email: typeof email === 'string' ? email : null,
      });
    }
  }
  return out;
}

/**
 * Grants access, writes each student's inbox copy, adds the students to the teacher's
 * roster and returns the uids that did not have access before. Guests (via 'guest') only
 * get the access doc — they have no profile, inbox or roster entry.
 */
export async function grantAccess(
  full: FullExam,
  students: Map<string, StudentIdentity>,
  teacher: { uid: string },
  via: 'assign' | 'link' | 'guest',
  guest?: GuestInfo,
): Promise<string[]> {
  if (students.size === 0) return [];
  const exam = full.exam;
  // Guests get an inbox copy too, so the entry/result pages work without an account.
  const snapshot = await inboxSnapshot(full);
  const already = new Set((await listAccess(exam.id)).map((a) => a.uid));
  const newly: string[] = [];

  const entries = [...students.values()];
  for (let i = 0; i < entries.length; i += 150) {
    const now = Date.now();
    const batch = adminDb.batch();
    for (const s of entries.slice(i, i + 150)) {
      batch.set(adminDb.doc(`exams/${exam.id}/access/${s.uid}`), {
        uid: s.uid,
        role: 'student',
        name: s.name,
        username: s.username,
        publicId: s.publicId,
        photoURL: s.photoURL,
        email: s.email,
        via,
        ...(via === 'guest' ? { guest: guest ?? { class: '', studentId: '', extra: '' } } : {}),
        at: already.has(s.uid) ? FieldValue.delete() : now,
      });
      if (snapshot) batch.set(adminDb.doc(`users/${s.uid}/inbox/${exam.id}`), { ...snapshot, via, assignedAt: now }, { merge: true });
      if (via === 'assign') {
        batch.set(
          adminDb.doc(`users/${teacher.uid}/students/${s.uid}`),
          {
            uid: s.uid,
            name: s.name,
            // The roster read orders by nameLower; without it Firestore hides the doc.
            nameLower: s.name.toLowerCase(),
            username: s.username,
            publicId: s.publicId,
            photoURL: s.photoURL,
            email: s.email,
            role: 'student',
            addedAt: now,
            examsAssigned: FieldValue.increment(already.has(s.uid) ? 0 : 1),
          },
          { merge: true },
        );
      }
      if (!already.has(s.uid)) newly.push(s.uid);
    }
    await batch.commit();
  }

  if (newly.length > 0) await examRef(exam.id).update({ 'stats.assigned': FieldValue.increment(newly.length) });
  return newly;
}

export async function revokeAccess(examId: string, uids: string[]): Promise<number> {
  const existing = new Set((await listAccess(examId)).map((a) => a.uid));
  const targets = [...new Set(uids)].filter((uid) => existing.has(uid));
  for (let i = 0; i < targets.length; i += 300) {
    const batch = adminDb.batch();
    for (const uid of targets.slice(i, i + 300)) {
      batch.delete(adminDb.doc(`exams/${examId}/access/${uid}`));
      batch.delete(adminDb.doc(`users/${uid}/inbox/${examId}`));
    }
    await batch.commit();
  }
  if (targets.length > 0) await examRef(examId).update({ 'stats.assigned': FieldValue.increment(-targets.length) });
  return targets.length;
}

/* ───────────── attempts pointer, stats & attempt plan ───────────── */

export function pointerFor(submission: {
  id: string;
  attempt: number;
  status: string;
  startedAt: number;
  endsAt: number | null;
  submittedAt: number | null;
  gradedAt: number | null;
  grading: { percent: number } | null;
}): LatestAttempt {
  return {
    submissionId: submission.id,
    attempt: submission.attempt,
    status: submission.status as LatestAttempt['status'],
    startedAt: submission.startedAt,
    endsAt: submission.endsAt,
    submittedAt: submission.submittedAt,
    gradedAt: submission.gradedAt,
    percent: submission.grading?.percent ?? null,
    inProgress: submission.status === 'inProgress',
  };
}

export async function readException(examId: string, uid: string): Promise<ExamException> {
  const data = (await adminDb.doc(`exams/${examId}/exceptions/${uid}`).get()).data() as Partial<ExamException> | undefined;
  return {
    uid,
    extraAttempts: data?.extraAttempts ?? 0,
    extraTimeSec: data?.extraTimeSec ?? 0,
    extendedDeadlineAt: data?.extendedDeadlineAt ?? null,
    grantedBy: data?.grantedBy ?? '',
    grantedAt: data?.grantedAt ?? 0,
    note: data?.note ?? '',
  };
}

/** Keeps the rolling average and the highest score on an exam in sync as results come in. */
export function applyPercentToStats(
  stats: Exam['stats'],
  change: { gradedDelta: number; removePercent: number | null; addPercent: number | null },
): Exam['stats'] {
  const previousGraded = stats.graded ?? 0;
  const graded = Math.max(0, previousGraded + change.gradedDelta);
  let sum = (stats.avgPercent ?? 0) * previousGraded;
  if (change.removePercent !== null) sum -= change.removePercent;
  if (change.addPercent !== null) sum += change.addPercent;
  const highest = [stats.highestPercent, change.addPercent].filter((value): value is number => typeof value === 'number');
  return {
    ...stats,
    graded,
    avgPercent: graded > 0 ? round2(sum / graded) : null,
    highestPercent: highest.length > 0 ? Math.max(...highest) : null,
  };
}

/** Random question order, random subset and shuffled options for one attempt. */
export function buildAttemptPlan(full: Pick<FullExam, 'exam' | 'questions'>): { order: string[]; optionOrders: Record<string, string[]> } {
  const { exam, questions } = full;
  const rand = seededRandom((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0);
  let top = topLevelOf(questions);

  const subset = exam.settings.randomSubset ?? 0;
  if (subset > 0 && subset < top.length) top = shuffle(top, rand).slice(0, subset);
  else if (exam.settings.shuffleQuestions) top = shuffle(top, rand);

  const children = questions.filter((q) => q.parentId !== null);
  const order = flattenForAttempt([...top, ...children]).map((q) => q.id);

  const optionOrders: Record<string, string[]> = {};
  for (const q of questions) {
    const ids = shufflableIds(q);
    if (!ids) continue;
    // Matching and ordering questions are always shuffled; otherwise the answer would be given away.
    optionOrders[q.id] = q.type === 'match' || q.type === 'order' || exam.settings.shuffleOptions ? shuffle(ids, rand) : ids;
  }
  return { order, optionOrders };
}

/** Whether a student may read correct answers and marked responses at this moment. */
export function answersVisibleAt(exam: Exam, submission: { status: string }, now: number): boolean {
  if (submission.status === 'inProgress') return false;
  switch (exam.settings.showAnswers) {
    case 'afterFinish':
      return true;
    case 'afterDeadline':
      return exam.settings.deadlineAt !== null && now > exam.settings.deadlineAt;
    case 'afterReview':
      return submission.status === 'graded';
    default:
      return false;
  }
}

/* ───────────── deletion ───────────── */

/** Deletes every trace of an exam, including results, notifications pointers and inbox copies. */
export async function deleteExamData(examId: string): Promise<void> {
  const access = await listAccess(examId);
  const ref = examRef(examId);

  for (const collectionName of ['submissions']) {
    for (;;) {
      let query = adminDb.collection(collectionName).where('examId', '==', examId).limit(300);
      const snap = await query.get();
      if (snap.empty) break;
      const batch = adminDb.batch();
      snap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
      if (snap.size < 300) break;
    }
  }

  for (const collectionName of ['questions', 'access', 'attempts', 'exceptions', 'private', 'meta']) {
    for (;;) {
      const snap = await ref.collection(collectionName).limit(300).get();
      if (snap.empty) break;
      const batch = adminDb.batch();
      snap.docs.forEach((d: DocumentSnapshot) => batch.delete(d.ref));
      await batch.commit();
      if (snap.size < 300) break;
    }
  }

  for (let i = 0; i < access.length; i += 300) {
    const batch = adminDb.batch();
    for (const entry of access.slice(i, i + 300)) batch.delete(adminDb.doc(`users/${entry.uid}/inbox/${examId}`));
    await batch.commit();
  }

  await ref.delete();
}

