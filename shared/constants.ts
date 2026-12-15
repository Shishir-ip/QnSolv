export const APP_NAME = 'QnSolv';

/** Limits that keep documents small, uploads safe and screens sane. */
export const LIMITS = {
  maxTitleLength: 120,
  maxSubjectLength: 60,
  maxDescriptionLength: 1200,
  maxInstructionsLength: 2000,
  maxQuestionsPerExam: 200,
  maxStatementLength: 8000,
  maxPassageLength: 20000,
  maxExplanationLength: 2000,
  maxModelAnswerLength: 5000,
  maxOptions: 8,
  minOptions: 2,
  maxImagesPerQuestion: 4,
  maxMatchPairs: 12,
  maxMatrixRows: 10,
  maxMatrixColumns: 6,
  maxHotspotSpots: 6,
  maxMarks: 1000,
  maxAcceptedAnswers: 20,
  maxUploadImagesAnswer: 6,
  maxAnswerTextLength: 20000,
  /** hard cap for question/cover images sent to the image host */
  maxImageUploadBytes: 15 * 1024 * 1024,
  /** hard cap for images students attach to written answers */
  maxAnswerImageBytes: 10 * 1024 * 1024,
  /** uploads per user per day through the image proxy */
  uploadsPerDay: 300,
  minDurationSec: 30,
  maxDurationSec: 24 * 60 * 60,
  maxAttempts: 10,
  minPasswordLength: 4,
  maxPasswordLength: 64,
  usernameMinLength: 4,
  usernameMaxLength: 24,
  nameMinLength: 2,
  nameMaxLength: 60,
  passwordMinLength: 8,
} as const;

export const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/bmp']);
export const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp']);

export const DEFAULT_EXAM_SETTINGS = {
  durationSec: null,
  startsAt: null,
  deadlineAt: null,
  showAnswers: 'afterFinish',
  shuffleQuestions: false,
  shuffleOptions: false,
  attempts: 1,
  negativeMarks: 0,
  showScore: true,
  // No deadline means the exam stays open indefinitely, so the leaderboard
  // must not depend on a deadline by default.
  leaderboard: 'immediate',
  requirePassword: false,
  linkSharing: true,
  confirmSubmit: true,
  showQuestionMarks: true,
  instructions: '',
  passPercent: 0,
  randomSubset: null,
  integrityPledge: false,
} as const;
