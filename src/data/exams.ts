import {
  deleteField,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  limit,
  type DocumentSnapshot,
  type QueryDocumentSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import type { AnswerKey, Exam, ExamAccess, InboxEntry, Question } from '@shared/types';
import { DEFAULT_EXAM_SETTINGS } from '@shared/constants';
import { sortQuestions } from '@shared/questions';
import { newExamId, newQuestionId } from '@shared/ids';
import { db } from '../firebase';
import { col, ref } from './paths';

/** Firestore rules allow up to 20 document lookups per batch; each question write uses one. */
const RULES_BATCH = 10;

export interface ExamBundle {
  exam: Exam;
  /** Sorted by `order`. */
  questions: Question[];
  /** Answer keys by question id. Empty when the caller may not see them. */
  keys: Record<string, AnswerKey>;
}

export interface ExamPatch {
  title?: string;
  subject?: string;
  description?: string;
  coverImage?: string | null;
  settings?: Partial<Exam['settings']>;
  status?: Exam['status'];
  kind?: Exam['kind'];
  publishedAt?: number | null;
}

function dataOf<T>(snap: DocumentSnapshot): T | null {
  return snap.exists() ? (snap.data() as T) : null;
}

/** A fresh, empty draft owned by the teacher. Returns the new exam id. */
export async function createExam(ownerUid: string, title = 'Untitled exam'): Promise<string> {
  const id = newExamId();
  const now = Date.now();
  const exam: Exam = {
    id,
    ownerUid,
    title,
    subject: '',
    description: '',
    status: 'draft',
    createdAt: now,
    updatedAt: now,
    publishedAt: null,
    settings: { ...DEFAULT_EXAM_SETTINGS },
    totalMarks: 0,
    questionCount: 0,
    coverImage: null,
    stats: { assigned: 0, attempts: 0, graded: 0, avgPercent: null, highestPercent: null },
  };
  // The exam must be committed BEFORE the answer key: the key's create rule reads the
  // exam document (ownsExam), and rules evaluate get() against pre-batch state, so
  // creating both in one batch fails with PERMISSION_DENIED (null exam data).
  await setDoc(ref.exam(id), exam);
  await setDoc(ref.answerKey(id), { ownerUid, answers: {}, updatedAt: now });
  return id;
}

export async function getExam(examId: string): Promise<Exam> {
  const exam = dataOf<Exam>(await getDoc(ref.exam(examId)));
  if (!exam) throw new Error('This exam does not exist or was removed.');
  return exam;
}

export function subscribeExam(examId: string, onChange: (exam: Exam | null) => void, onError?: (err: Error) => void): Unsubscribe {
  return onSnapshot(ref.exam(examId), (snap) => onChange(dataOf<Exam>(snap)), (err) => onError?.(err));
}

export async function getQuestions(examId: string): Promise<Question[]> {
  const snap = await getDocs(query(col.questions(examId), orderBy('order'), limit(500)));
  return sortQuestions(snap.docs.map((d) => d.data() as Question));
}

export function subscribeQuestions(examId: string, onChange: (questions: Question[]) => void): Unsubscribe {
  return onSnapshot(query(col.questions(examId), orderBy('order'), limit(500)), (snap) =>
    onChange(sortQuestions(snap.docs.map((d: QueryDocumentSnapshot) => d.data() as Question))),
  );
}

/** Reads the answer key when the current user is allowed to; resolves null otherwise. */
export async function getAnswerKeyIfAllowed(examId: string): Promise<Record<string, AnswerKey> | null> {
  try {
    const key = dataOf<{ answers: Record<string, AnswerKey> }>(await getDoc(ref.answerKey(examId)));
    return key?.answers ?? null;
  } catch (err) {
    if ((err as { code?: string })?.code === 'permission-denied') return null;
    throw err;
  }
}

/** Everything a teacher needs to edit an exam: metadata, questions and the answer key. */
export async function loadExamBundle(examId: string): Promise<ExamBundle> {
  const [exam, questions, keys] = await Promise.all([getExam(examId), getQuestions(examId), getAnswerKeyIfAllowed(examId)]);
  return { exam, questions, keys: keys ?? {} };
}

/** The student's view: exam and questions, never the key. */
export async function loadStudentExam(examId: string): Promise<{ exam: Exam; questions: Question[] }> {
  const [exam, questions] = await Promise.all([getExam(examId), getQuestions(examId)]);
  return { exam, questions };
}

/** Updates title / subject / description / cover / settings / status. */
export async function updateExam(examId: string, patch: ExamPatch): Promise<void> {
  const clean: Record<string, unknown> = { updatedAt: Date.now() };
  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined) clean[key] = value;
  }
  await updateDoc(ref.exam(examId), clean);
}

export async function setExamStatus(examId: string, status: Exam['status']): Promise<void> {
  await updateExam(examId, status === 'published' ? { status, publishedAt: Date.now() } : { status });
}

export interface QuestionWrite {
  question: Question;
  /** Omit to leave the existing key untouched. */
  key?: AnswerKey;
}

/**
 * Persists questions together with their keys, so a question and its answer can never
 * drift apart, then refreshes the exam's totals. Each chunk is one atomic batch; chunks are
 * kept small because every question write costs a rule check against the exam document.
 */
export async function saveQuestions(examId: string, writes: QuestionWrite[], deleteIds: string[] = []): Promise<void> {
  if (writes.length === 0 && deleteIds.length === 0) return;
  const now = Date.now();
  const operations: Array<{ set?: QuestionWrite; delete?: string }> = [
    ...writes.map((set) => ({ set })),
    ...deleteIds.map((id) => ({ delete: id })),
  ];

  for (let i = 0; i < operations.length; i += RULES_BATCH) {
    const batch = writeBatch(db);
    for (const op of operations.slice(i, i + RULES_BATCH)) {
      if (op.set) {
        const { question, key } = op.set;
        batch.set(ref.question(examId, question.id), { ...question, updatedAt: now } as Record<string, unknown>);
        if (key) batch.update(ref.answerKey(examId), { [`answers.${question.id}`]: key, updatedAt: now });
      } else if (op.delete) {
        batch.delete(ref.question(examId, op.delete));
        batch.update(ref.answerKey(examId), { [`answers.${op.delete}`]: deleteField(), updatedAt: now });
      }
    }
    await batch.commit();
  }

  const questions = await getQuestions(examId);
  const top = questions.filter((q) => q.parentId === null);
  await updateDoc(ref.exam(examId), {
    updatedAt: Date.now(),
    totalMarks: top.reduce((sum, q) => sum + q.marks, 0),
    questionCount: top.length,
  });
}

/** Writes `order` for the given questions (top-level and sub-questions). */
export async function reorderQuestions(examId: string, ordered: Array<{ id: string; order: number }>): Promise<void> {
  const now = Date.now();
  for (let i = 0; i < ordered.length; i += RULES_BATCH) {
    const batch = writeBatch(db);
    for (const item of ordered.slice(i, i + RULES_BATCH)) {
      batch.update(ref.question(examId, item.id), { order: item.order, updatedAt: now });
    }
    await batch.commit();
  }
  if (ordered.length > 0) await updateDoc(ref.exam(examId), { updatedAt: now });
}

/** Live list of a teacher's exams, newest first. */
export function subscribeTeacherExams(ownerUid: string, onChange: (exams: Exam[]) => void, onError?: (err: Error) => void): Unsubscribe {
  return onSnapshot(
    query(col.exams(), where('ownerUid', '==', ownerUid), orderBy('updatedAt', 'desc'), limit(200)),
    (snap) => onChange(snap.docs.map((d: QueryDocumentSnapshot) => d.data() as Exam)),
    (err) => onError?.(err),
  );
}

/** Who may open the exam right now (teacher view). */
export function subscribeExamAccess(examId: string, onChange: (access: ExamAccess[]) => void): Unsubscribe {
  return onSnapshot(query(col.access(examId), orderBy('name'), limit(1000)), (snap) =>
    onChange(snap.docs.map((d: QueryDocumentSnapshot) => d.data() as ExamAccess)),
  );
}

export async function getExamAccess(examId: string): Promise<ExamAccess[]> {
  const snap = await getDocs(query(col.access(examId), orderBy('name'), limit(1000)));
  return snap.docs.map((d) => d.data() as ExamAccess);
}

/** The signed-in student's exam list. */
export function subscribeInbox(uid: string, onChange: (entries: InboxEntry[]) => void): Unsubscribe {
  return onSnapshot(query(col.inbox(uid), orderBy('assignedAt', 'desc'), limit(200)), (snap) =>
    onChange(snap.docs.map((d: QueryDocumentSnapshot) => d.data() as InboxEntry)),
  );
}

export async function getInboxEntry(uid: string, examId: string): Promise<InboxEntry | null> {
  return dataOf<InboxEntry>(await getDoc(ref.inboxEntry(uid, examId)));
}

export async function getAccess(examId: string, uid: string): Promise<ExamAccess | null> {
  return dataOf<ExamAccess>(await getDoc(ref.access(examId, uid)));
}

export async function getException(examId: string, uid: string): Promise<import('@shared/types').ExamException | null> {
  return dataOf<import('@shared/types').ExamException>(await getDoc(ref.exception(examId, uid)));
}

/** Copies an exam and its questions into a new draft. Returns the new id. */
export async function duplicateExam(examId: string, ownerUid: string, withQuestions = true): Promise<string> {
  const source = await loadExamBundle(examId);
  const newId = await createExam(ownerUid, `${source.exam.title} (copy)`);
  await updateExam(newId, {
    subject: source.exam.subject,
    description: source.exam.description,
    coverImage: source.exam.coverImage,
    settings: { ...source.exam.settings, requirePassword: false },
  });
  if (withQuestions && source.questions.length > 0) {
    const idMap = new Map(source.questions.map((q) => [q.id, newQuestionId()]));
    const writes: QuestionWrite[] = source.questions.map((q) => {
      let question: Question = { ...q, id: idMap.get(q.id)!, parentId: q.parentId ? idMap.get(q.parentId)! : null };
      if (question.type === 'passage') question = { ...question, children: q.type === 'passage' ? q.children.map((c) => idMap.get(c)!) : [] };
      const key = source.keys[q.id];
      return key ? { question, key } : { question };
    });
    await saveQuestions(newId, writes);
  }
  return newId;
}

