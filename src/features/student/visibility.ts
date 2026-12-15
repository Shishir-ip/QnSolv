import type { LeaderboardMode, ShowAnswersMode, SubmissionStatus } from '@shared/types';

/**
 * The exam facts the release rules depend on. An `Exam` satisfies this shape, and so does an
 * object assembled from an inbox entry when the exam document itself cannot be read.
 */
export interface ReleaseRules {
  showAnswers: ShowAnswersMode;
  deadlineAt: number | null;
}

/** True when the student may see correct answers and their marked responses. */
export function answersVisible(rules: ReleaseRules, submission: { status: SubmissionStatus }, now: number): boolean {
  if (submission.status === 'inProgress') return false;
  switch (rules.showAnswers) {
    case 'afterFinish':
      return true;
    case 'afterDeadline':
      return rules.deadlineAt !== null && now > rules.deadlineAt;
    case 'afterReview':
      return submission.status === 'graded';
    case 'never':
      return false;
  }
}

/** True when the class ranking may be shown for this exam. */
export function leaderboardVisible(mode: LeaderboardMode, deadlineAt: number | null, now: number): boolean {
  if (mode === 'off') return false;
  if (mode === 'immediate') return true;
  return deadlineAt !== null && now > deadlineAt;
}

/**
 * The score a student may be shown for a finished attempt, or null when it must stay hidden.
 * `showScore` is null when the setting could not be read — then only a released answer sheet
 * proves the teacher is willing to show marks.
 */
export function visiblePercent(
  submission: { status: SubmissionStatus; grading: { percent: number } | null },
  rules: ReleaseRules & { showScore: boolean | null },
  now: number,
): number | null {
  if (!submission.grading || submission.status === 'inProgress') return null;
  if (rules.showScore || answersVisible(rules, submission, now)) return submission.grading.percent;
  return null;
}

const SHOW_ANSWERS_LABEL: Record<ShowAnswersMode, string> = {
  afterFinish: 'After you finish',
  afterDeadline: 'After the deadline',
  afterReview: 'After marking',
  never: 'Not for this exam',
};

export const showAnswersLabel = (mode: ShowAnswersMode): string => SHOW_ANSWERS_LABEL[mode];

/** One sentence telling a student when — or whether — the answers will be released. */
export function answersUnavailableText(rules: ReleaseRules, now: number): string {
  switch (rules.showAnswers) {
    case 'afterFinish':
      return 'Your answers are being submitted. Correct answers appear here as soon as the exam is marked.';
    case 'afterDeadline':
      if (rules.deadlineAt === null) return 'This exam has no deadline yet, so the teacher has not released the answers. Ask your teacher when they will be available.';
      if (now <= rules.deadlineAt) return 'Correct answers are released once the exam deadline has passed. Come back after the deadline to review your work.';
      return 'The deadline has passed, but the answers have not been released yet. Ask your teacher to release them.';
    case 'afterReview':
      return 'Correct answers are released after your teacher has marked the written answers. Check back soon.';
    case 'never':
      return 'The teacher does not share correct answers for this exam.';
  }
}

export const leaderboardLabel = (mode: LeaderboardMode): string => {
  if (mode === 'off') return 'No leaderboard';
  if (mode === 'immediate') return 'Live as students finish';
  return 'After the deadline';
};
