const part = encodeURIComponent;

export const studentHomePath = '/student';
export const historyPath = '/student/history';
export const leaderboardPath = '/student/leaderboard';

/** The exam's landing page (details, start / resume, previous attempts). */
export function examPath(examId: string): string {
  return `/student/exams/${part(examId)}`;
}

export function takeExamPath(examId: string, submissionId: string): string {
  return `${examPath(examId)}/take/${part(submissionId)}`;
}

export function resultPath(examId: string, submissionId: string): string {
  return `${examPath(examId)}/result/${part(submissionId)}`;
}

/** Navigation-state marker: the attempt was opened from this path. */
export interface CameFromState {
  from?: string;
}

export const cameFrom = (path: string): CameFromState => ({ from: path });
