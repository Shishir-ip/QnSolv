import { getDoc, getDocs, limit, onSnapshot, query, updateDoc, where, type DocumentSnapshot, type QueryDocumentSnapshot, type Unsubscribe } from 'firebase/firestore';
import type { Answer, LeaderboardBoard, LeaderboardEntry, LatestAttempt, Submission } from '@shared/types';
import { col, ref } from './paths';

function dataOf<T>(snap: DocumentSnapshot): T | null {
  return snap.exists() ? (snap.data() as T) : null;
}

export async function getSubmission(id: string): Promise<Submission> {
  const sub = dataOf<Submission>(await getDoc(ref.submission(id)));
  if (!sub) throw new Error('This attempt could not be found.');
  return sub;
}

export function subscribeSubmission(id: string, onChange: (sub: Submission | null) => void, onError?: (err: Error) => void): Unsubscribe {
  return onSnapshot(ref.submission(id), (snap) => onChange(dataOf<Submission>(snap)), (err) => onError?.(err));
}

/** All of the signed-in student's attempts across exams. */
export function subscribeStudentSubmissions(uid: string, onChange: (subs: Submission[]) => void): Unsubscribe {
  return onSnapshot(query(col.submissions(), where('studentUid', '==', uid), limit(500)), (snap) =>
    onChange(snap.docs.map((d: QueryDocumentSnapshot) => d.data() as Submission)),
  );
}

export async function listStudentSubmissions(uid: string): Promise<Submission[]> {
  const snap = await getDocs(query(col.submissions(), where('studentUid', '==', uid), limit(500)));
  return snap.docs.map((d) => d.data() as Submission);
}

/** Live list of every attempt on one of the teacher's exams. */
export function subscribeExamSubmissions(examId: string, ownerUid: string, onChange: (subs: Submission[]) => void, onError?: (err: Error) => void): Unsubscribe {
  return onSnapshot(
    query(col.submissions(), where('ownerUid', '==', ownerUid), where('examId', '==', examId), limit(1000)),
    (snap) => onChange(snap.docs.map((d: QueryDocumentSnapshot) => d.data() as Submission)),
    (err) => onError?.(err),
  );
}

/** Live list of every attempt on all of the teacher's exams (analytics, dashboard). */
export function subscribeTeacherSubmissions(ownerUid: string, onChange: (subs: Submission[]) => void, onError?: (err: Error) => void): Unsubscribe {
  return onSnapshot(
    query(col.submissions(), where('ownerUid', '==', ownerUid), limit(2000)),
    (snap) => onChange(snap.docs.map((d: QueryDocumentSnapshot) => d.data() as Submission)),
    (err) => onError?.(err),
  );
}

/** The server-maintained pointer to a student's latest attempt on an exam. */
export function subscribeLatestAttempt(examId: string, uid: string, onChange: (attempt: LatestAttempt | null) => void): Unsubscribe {
  return onSnapshot(ref.attempt(examId, uid), (snap) => onChange(dataOf<LatestAttempt>(snap)));
}

export async function getLatestAttempt(examId: string, uid: string): Promise<LatestAttempt | null> {
  return dataOf<LatestAttempt>(await getDoc(ref.attempt(examId, uid)));
}

/**
 * Stores one answer. Firestore rules accept this only while the attempt is open,
 * so the server clock — not the phone's clock — decides when answers stop counting.
 */
export async function saveAnswer(submissionId: string, questionId: string, answer: Answer): Promise<void> {
  await updateDoc(ref.submission(submissionId), {
    [`answers.${questionId}`]: answer,
    lastSavedAt: Date.now(),
  });
}

/** Saves several answers at once (used when coming back online). */
export async function saveAnswers(submissionId: string, answers: Record<string, Answer>): Promise<void> {
  const patch: Record<string, unknown> = { lastSavedAt: Date.now() };
  for (const [questionId, answer] of Object.entries(answers)) patch[`answers.${questionId}`] = answer;
  await updateDoc(ref.submission(submissionId), patch);
}

export async function saveFlags(submissionId: string, flagged: string[]): Promise<void> {
  await updateDoc(ref.submission(submissionId), { flagged, lastSavedAt: Date.now() });
}

export async function saveVisibilityCount(submissionId: string, count: number): Promise<void> {
  await updateDoc(ref.submission(submissionId), { visibilityChanges: count, lastSavedAt: Date.now() });
}

/** The exam's leaderboard document. Empty when nobody has a graded attempt yet. */
async function readBoard(examId: string): Promise<LeaderboardBoard | null> {
  try {
    const snap = await getDoc(ref.board(examId));
    return snap.exists() ? (snap.data() as LeaderboardBoard) : null;
  } catch (err) {
    // The teacher has not opened the leaderboard yet — that is a valid, empty answer.
    if ((err as { code?: string })?.code === 'permission-denied') return null;
    throw err;
  }
}

export async function fetchLeaderboard(examId: string): Promise<LeaderboardEntry[]> {
  return (await readBoard(examId))?.entries ?? [];
}

export function subscribeLeaderboard(
  examId: string,
  onChange: (rows: LeaderboardEntry[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  return onSnapshot(
    ref.board(examId),
    (snap) => onChange((snap.data() as LeaderboardBoard | undefined)?.entries ?? []),
    (err) => onError?.(err),
  );
}
