/**
 * Live data for the teacher screens. Each hook owns one Firestore listener and exposes
 * `null` until the first snapshot, so callers can tell "loading" from "empty".
 */
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { limit, onSnapshot, orderBy, query, type QueryDocumentSnapshot, type Unsubscribe } from 'firebase/firestore';
import type { BankItem, Exam, ExamAccess, Submission } from '@shared/types';
import { loadExamBundle, subscribeExam, subscribeTeacherExams, type ExamBundle } from '@/data/exams';
import { subscribeExamSubmissions, subscribeTeacherSubmissions } from '@/data/submissions';
import { subscribeBank } from '@/data/bank';
import { col } from '@/data/paths';
import { useAuth } from '@/stores/authStore';
import { toast } from '@/stores/toastStore';
import { useAsync, type AsyncState } from '@/lib/hooks';

export interface Live<T> {
  /** Null until the first snapshot arrives. */
  data: T | null;
  error: string | null;
  /** Optimistic updates; the next snapshot always wins. */
  setData: Dispatch<SetStateAction<T | null>>;
  retry: () => void;
}

type Listener<T> = (key: string, onChange: (data: T) => void, onError: (err: Error) => void) => Unsubscribe;

function useLive<T>(key: string | undefined, listener: Listener<T>): Live<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Same trick as useAsync: read the latest listener through a ref so the effect only re-runs for `key`.
  const listenerRef = useRef(listener);
  listenerRef.current = listener;

  useEffect(() => {
    if (!key) return;
    let active = true;
    const stop = listenerRef.current(
      key,
      (next) => {
        if (!active) return;
        setData(next);
        setError(null);
      },
      (err) => {
        if (!active) return;
        setError(err.message || 'The data could not be loaded.');
        toast.error('Could not load data', err.message || 'Check your connection and try again.');
      },
    );
    return () => {
      active = false;
      stop();
    };
  }, [key, attempt]);

  return { data, error, setData, retry: () => setAttempt((n) => n + 1) };
}

/**
 * Same query as `subscribeExamAccess` in the data layer, but with an error callback so a
 * failed read surfaces to the teacher instead of only in the console.
 */
function subscribeAccess(examId: string, onChange: (rows: ExamAccess[]) => void, onError: (err: Error) => void): Unsubscribe {
  return onSnapshot(
    query(col.access(examId), orderBy('name'), limit(1000)),
    (snap) => onChange(snap.docs.map((doc: QueryDocumentSnapshot) => doc.data() as ExamAccess)),
    onError,
  );
}

/** Every exam of the signed-in teacher, newest first. */
export function useTeacherExams(): Live<Exam[]> {
  const uid = useAuth((s) => s.user?.uid);
  return useLive(uid, (owner, onChange, onError) => subscribeTeacherExams(owner, onChange, onError));
}

/** Every attempt on any of the teacher's exams. */
export function useTeacherSubmissions(): Live<Submission[]> {
  const uid = useAuth((s) => s.user?.uid);
  return useLive(uid, (owner, onChange, onError) => subscribeTeacherSubmissions(owner, onChange, onError));
}

/** Every attempt on one exam, live. */
export function useExamSubmissions(examId: string): Live<Submission[]> {
  const uid = useAuth((s) => s.user?.uid);
  return useLive(
    uid && examId ? examId : undefined,
    (id, onChange, onError) => subscribeExamSubmissions(id, uid ?? '', onChange, onError),
  );
}

/** Everyone who may open the exam right now. */
export function useExamAccess(examId: string): Live<ExamAccess[]> {
  return useLive(examId || undefined, (id, onChange, onError) => subscribeAccess(id, onChange, onError));
}

/** The exam document, live, so title, status and settings never go stale on screen. */
export function useExam(examId: string): Live<Exam> {
  return useLive(
    examId || undefined,
    (id, onChange, onError) =>
      subscribeExam(
        id,
        (exam) => {
          if (exam) onChange(exam);
          else onError(new Error('This exam does not exist or was removed.'));
        },
        onError,
      ),
  );
}

/**
 * Questions and answer keys of one exam. A one-off read, so pass `enabled` and load it only
 * when the screen actually needs it (the key document is large and not public).
 */
export function useExamBundle(examId: string, enabled = true): AsyncState<ExamBundle> & { bundle: ExamBundle | null } {
  const state = useAsync(() => loadExamBundle(examId), [examId], { enabled });
  // useAsync keeps the previous result while the next one loads; hide it when it belongs to another exam.
  const bundle = state.data && state.data.exam.id === examId ? state.data : null;
  return { ...state, bundle };
}

/** The teacher's saved questions, most recently updated first. */
export function useBank(): Live<BankItem[]> {
  const uid = useAuth((s) => s.user?.uid);
  return useLive(uid, (owner, onChange, onError) => subscribeBank(owner, onChange, onError));
}
