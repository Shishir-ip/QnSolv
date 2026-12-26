import { useAuth } from '@/stores/authStore';

const part = encodeURIComponent;

export const studentHomePath = '/student';
export const historyPath = '/student/history';
export const leaderboardPath = '/student/leaderboard';

/** Guests (anonymous exam takers) get the same pages under /guest, without the app shell. */
export const isGuestSession = (): boolean => useAuth.getState().status === 'guest';

const examBase = (): string => (isGuestSession() ? '/guest/exams' : '/student/exams');

/** The exam's landing page (details, start / resume, previous attempts). */
export function examPath(examId: string): string {
  return `${examBase()}/${part(examId)}`;
}

export function takeExamPath(examId: string, submissionId: string): string {
  return `${examPath(examId)}/take/${part(submissionId)}`;
}

export function resultPath(examId: string, submissionId: string): string {
  return `${examPath(examId)}/result/${part(submissionId)}`;
}

/** Per-exam ranking page for guests (signed-in students use the global leaderboard). */
export function guestLeaderboardPath(examId: string): string {
  return `/guest/exams/${part(examId)}/leaderboard`;
}

/** Navigation-state marker: the attempt was opened from this path. */
export interface CameFromState {
  from?: string;
}

export const cameFrom = (path: string): CameFromState => ({ from: path });