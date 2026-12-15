import { useEffect, useSyncExternalStore } from 'react';
import type { Exam, ExamSettings } from '@shared/types';
import { getExam } from '@/data/exams';

type Entry = { settings: ExamSettings } | { failed: true };

/**
 * Inbox entries don't carry every setting (no `showScore`, `passPercent` or `negativeMarks`),
 * so lists that must respect "hide the score" read the exam once and remember it here.
 */
const cache = new Map<string, Entry>();
const inflight = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();
let version = 0;

function notify() {
  version += 1;
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const getVersion = () => version;

/** Remembers an exam's settings after any screen has loaded the exam document. */
export function primeExamSettings(exam: Exam) {
  cache.set(exam.id, { settings: exam.settings });
  notify();
}

/** The cached settings, or null while they are loading / could not be read. */
export function cachedExamSettings(examId: string): ExamSettings | null {
  const entry = cache.get(examId);
  return entry && 'settings' in entry ? entry.settings : null;
}

function load(examId: string): Promise<void> {
  const running = inflight.get(examId);
  if (running) return running;
  const task = getExam(examId)
    .then((exam) => {
      cache.set(examId, { settings: exam.settings });
    })
    .catch(() => {
      // Not readable (no access, removed, offline): callers fall back to the cautious rule.
      cache.set(examId, { failed: true });
    })
    .finally(() => {
      inflight.delete(examId);
      notify();
    });
  inflight.set(examId, task);
  return task;
}

/** Settings by exam id for the given exams, reading any that haven't been seen yet. */
export function useExamSettings(examIds: string[]): { settings: Record<string, ExamSettings>; loading: boolean } {
  useSyncExternalStore(subscribe, getVersion);
  const key = examIds.join(',');

  useEffect(() => {
    if (!key) return;
    for (const examId of key.split(',')) {
      if (!cache.has(examId)) void load(examId);
    }
  }, [key]);

  const settings: Record<string, ExamSettings> = {};
  let loading = false;
  for (const examId of examIds) {
    const found = cachedExamSettings(examId);
    if (found) settings[examId] = found;
    else if (!cache.has(examId)) loading = true;
  }
  return { settings, loading };
}
