/**
 * QnSolv domain model — shared by the web/app client and the serverless API.
 *
 * Security note: `Exam` and `Question` documents are visible to students while they
 * take an exam, so they must never contain correct answers. Everything that reveals
 * an answer lives in the separate `ExamAnswerKey` document, which Firestore rules
 * release only when the teacher's "show answers" setting allows it.
 */

export type Role = 'student' | 'teacher';

export type ThemePreference = 'system' | 'light' | 'dark';

export interface UserSettings {
  theme: ThemePreference;
  pushNotifications: boolean;
  haptics: boolean;
  reduceMotion: boolean;
}

/** Private self document: `users/{uid}` — only its owner (and the server) can read it. */
export interface UserRecord {
  uid: string;
  role: Role;
  email: string | null;
  emailVerified: boolean;
  provider: string;
  name: string;
  username: string | null;
  usernameDisplay: string | null;
  photoURL: string | null;
  publicId: string | null;
  createdAt: number;
  lastActiveAt: number;
  /** True once the account has role + name + username + public id. */
  onboarded: boolean;
  settings: UserSettings;
  platform: 'web' | 'android' | 'ios';
  appVersion: string;
}

/** Public identity: `profiles/{uid}` — what other signed-in users may see. */
export interface PublicProfile {
  uid: string;
  role: Role;
  name: string;
  nameLower: string;
  username: string;
  usernameLower: string;
  photoURL: string | null;
  publicId: string;
  createdAt: number;
  updatedAt: number;
}

/* ───────────────────────────── Questions ───────────────────────────── */

export type QuestionType =
  | 'mcq'
  | 'multi'
  | 'boolean'
  | 'short'
  | 'long'
  | 'upload'
  | 'fill'
  | 'numeric'
  | 'match'
  | 'order'
  | 'matrix'
  | 'hotspot'
  | 'passage';

export interface QuestionOption {
  id: string;
  text: string;
  image: string | null;
}

/** An audio or video clip attached to a question (hosted on the configured file store). */
export interface QuestionMedia {
  kind: 'audio' | 'video';
  url: string;
  /** Original file name, shown as a caption. */
  name: string;
}

export interface QuestionCore {
  id: string;
  type: QuestionType;
  /** Plain text. Newlines are kept; **bold**, *italic* and `code` are rendered. */
  statement: string;
  images: string[];
  /** Optional audio/video clips. Absent on questions created before media support. */
  media?: QuestionMedia[];
  marks: number;
  /** Marks subtracted for a wrong objective answer. null inherits the exam default, 0 disables it. */
  negativeMarks: number | null;
  required: boolean;
  /** Id of the passage this question belongs to, or null for top-level questions. */
  parentId: string | null;
  order: number;
  createdAt: number;
  updatedAt: number;
}

export interface McqQuestion extends QuestionCore {
  type: 'mcq';
  options: QuestionOption[];
  display: 'list' | 'dropdown';
  columns: 1 | 2;
}

export interface MultiQuestion extends QuestionCore {
  type: 'multi';
  options: QuestionOption[];
  columns: 1 | 2;
  /** all = everything-or-nothing, partial = per-option with penalty, partialNoPenalty = per-option, floor at 0. */
  scoring: 'all' | 'partial' | 'partialNoPenalty';
}

export interface BooleanQuestion extends QuestionCore {
  type: 'boolean';
  trueLabel: string;
  falseLabel: string;
}

export interface ShortQuestion extends QuestionCore {
  type: 'short';
  maxChars: number;
  lines: 1 | 2 | 3;
  /** Optional for exams created before photo attachments existed; treated as enabled when absent. */
  allowImages?: boolean;
  maxImages?: number;
}

export interface LongQuestion extends QuestionCore {
  type: 'long';
  maxChars: number;
  minWords: number;
  allowImages: boolean;
  maxImages: number;
}

export interface UploadQuestion extends QuestionCore {
  type: 'upload';
  maxImages: number;
}

/** Blanks are written as `___` (three or more underscores) inside `statement`. */
export interface FillQuestion extends QuestionCore {
  type: 'fill';
  /** Optional for exams created before photo attachments existed; treated as enabled when absent. */
  allowImages?: boolean;
  maxImages?: number;
}

export interface NumericQuestion extends QuestionCore {
  type: 'numeric';
  unit: string;
  /** Optional for exams created before photo attachments existed; treated as enabled when absent. */
  allowImages?: boolean;
  maxImages?: number;
}

export interface ListItem {
  id: string;
  text: string;
  image: string | null;
}

export interface MatchQuestion extends QuestionCore {
  type: 'match';
  left: ListItem[];
  right: ListItem[];
}

export interface OrderQuestion extends QuestionCore {
  type: 'order';
  items: ListItem[];
}

export interface MatrixQuestion extends QuestionCore {
  type: 'matrix';
  rows: ListItem[];
  columns: ListItem[];
}

export interface HotspotQuestion extends QuestionCore {
  type: 'hotspot';
  image: string;
  /** How many markers the student must place. */
  spots: number;
}

export interface PassageQuestion extends QuestionCore {
  type: 'passage';
  passage: string;
  passageImages: string[];
  /** Question ids, in display order. */
  children: string[];
}

export type Question =
  | McqQuestion
  | MultiQuestion
  | BooleanQuestion
  | ShortQuestion
  | LongQuestion
  | UploadQuestion
  | FillQuestion
  | NumericQuestion
  | MatchQuestion
  | OrderQuestion
  | MatrixQuestion
  | HotspotQuestion
  | PassageQuestion;

/** Question types that own a set of options/items whose display order can be shuffled. */
export type ShufflableQuestion = McqQuestion | MultiQuestion | MatchQuestion | OrderQuestion;

/* ───────────────────────────── Answer keys ───────────────────────────── */

export interface HotspotPoint {
  /** Fraction of the image width/height (0–1). */
  x: number;
  y: number;
  /** Accepted radius as a fraction of the image width (same units as x and y). */
  r: number;
}

interface KeyBase {
  /** Shown to students together with the correct answer. */
  explanation: string;
}

export type AnswerKey =
  | (KeyBase & { kind: 'choice'; optionIds: string[] })
  | (KeyBase & { kind: 'boolean'; value: boolean })
  | (KeyBase & { kind: 'text'; accepted: string[]; caseSensitive: boolean; modelAnswer: string })
  | (KeyBase & { kind: 'manual'; modelAnswer: string })
  | (KeyBase & { kind: 'fill'; blanks: string[][] })
  | (KeyBase & { kind: 'numeric'; value: number; tolerance: number })
  | (KeyBase & { kind: 'match'; pairs: Record<string, string> })
  | (KeyBase & { kind: 'order'; itemIds: string[]; partial: boolean })
  | (KeyBase & { kind: 'matrix'; rows: Record<string, string> })
  | (KeyBase & { kind: 'hotspot'; points: HotspotPoint[]; manual: boolean })
  | (KeyBase & { kind: 'composite' });

/* ───────────────────────────── Student answers ───────────────────────────── */

export type Answer =
  | { kind: 'choice'; optionIds: string[] }
  | { kind: 'boolean'; value: boolean }
  | { kind: 'text'; text: string; images?: string[] }
  | { kind: 'long'; text: string; images: string[] }
  | { kind: 'upload'; images: string[] }
  | { kind: 'fill'; blanks: string[]; images?: string[] }
  | { kind: 'numeric'; value: number | null; text: string; images?: string[] }
  | { kind: 'match'; pairs: Record<string, string> }
  | { kind: 'order'; itemIds: string[] }
  | { kind: 'matrix'; rows: Record<string, string> }
  | { kind: 'hotspot'; points: { x: number; y: number }[] }
  | { kind: 'composite' };

export type AnswerMap = Record<string, Answer>;

/* ───────────────────────────── Exams ───────────────────────────── */

export type ExamStatus = 'draft' | 'published' | 'archived';
/** exam = graded test; survey = ungraded collection of responses (polls, feedback). */
export type ExamKind = 'exam' | 'survey';
/**
 * afterFinish    – as soon as the student submits
 * afterDeadline  – once the exam's deadline has passed
 * afterReview    – once the teacher has marked the written answers
 * never          – answers are never released to students
 */
export type ShowAnswersMode = 'afterFinish' | 'afterDeadline' | 'afterReview' | 'never';
export type LeaderboardMode = 'off' | 'immediate' | 'afterDeadline';

/** Optional details a guest (no account) is asked for before joining a public exam. */
export interface GuestFields {
  class: boolean;
  studentId: boolean;
  extra: boolean;
}

/** What a guest typed on the join form. Empty strings mean "not provided". */
export interface GuestInfo {
  class: string;
  studentId: string;
  extra: string;
}

/** Proctoring controls the teacher can switch on per exam. */
export interface AntiCheatSettings {
  /** Force fullscreen while answering; leaving it is recorded as a focus loss. */
  fullscreen: boolean;
  /** Block copy / cut / paste / right-click inside the runner. */
  blockCopyPaste: boolean;
  /** Block screen capture on Android (FLAG_SECURE). Best-effort deterrents on the web. */
  blockCapture: boolean;
}

export interface ExamSettings {
  /** Time limit in seconds, or null for an untimed exam. The clock starts when the student starts. */
  durationSec: number | null;
  /** Earliest moment a student may start (epoch ms), or null for "right away". */
  startsAt: number | null;
  /** Moment after which the exam can no longer be started (epoch ms), or null for open-ended. */
  deadlineAt: number | null;
  /** When students may see correct answers and their marked responses. */
  showAnswers: ShowAnswersMode;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  attempts: number;
  /** Marks subtracted for each wrong objective answer when the question has no own override. */
  negativeMarks: number;
  /** Whether the numeric score is shown to the student even when answers stay hidden. */
  showScore: boolean;
  leaderboard: LeaderboardMode;
  /** Students opening the exam through a shared link must type a password. */
  requirePassword: boolean;
  /** Whether students may join with the link (without being assigned). */
  linkSharing: boolean;
  confirmSubmit: boolean;
  showQuestionMarks: boolean;
  instructions: string;
  /** Percent needed to "pass"; 0 disables the pass/fail label. */
  passPercent: number;
  /** Give every student a different random subset of this many questions (null = all). */
  randomSubset: number | null;
  /** Require students to tick an honest-work acknowledgement before starting. */
  integrityPledge: boolean;
  /** Allow anyone with the link to take the exam without an account (guest mode). */
  publicAccess?: boolean;
  /** Which optional details guests are asked for. Name is always required. */
  guestFields?: GuestFields;
  /** Proctoring controls. Absent = all off (exams created before this feature). */
  antiCheat?: AntiCheatSettings;
}

/** `exams/{examId}` — carries no answers. */
export interface Exam {
  id: string;
  ownerUid: string;
  title: string;
  subject: string;
  description: string;
  status: ExamStatus;
  /** Absent on exams created before surveys existed; treated as 'exam'. */
  kind?: ExamKind;
  createdAt: number;
  updatedAt: number;
  publishedAt: number | null;
  settings: ExamSettings;
  totalMarks: number;
  questionCount: number;
  coverImage: string | null;
  stats: ExamStats;
}

export interface ExamStats {
  assigned: number;
  attempts: number;
  graded: number;
  avgPercent: number | null;
  highestPercent: number | null;
}

/** `exams/{examId}/answerKey` — the only place correct answers exist. */
export interface ExamAnswerKey {
  ownerUid: string;
  answers: Record<string, AnswerKey>;
  updatedAt: number;
}

/** `exams/{examId}/access/{uid}` — who may open the exam. */
export interface ExamAccess {
  uid: string;
  role: Role;
  name: string;
  username: string;
  publicId: string;
  photoURL: string | null;
  email: string | null;
  via: 'assign' | 'link' | 'guest';
  /** Details typed by a guest on the join form (only when via === 'guest'). */
  guest?: GuestInfo;
  at: number;
}

/** `users/{uid}/inbox/{examId}` — the student's copy of the exam summary. */
export interface InboxEntry {
  examId: string;
  ownerUid: string;
  ownerName: string;
  title: string;
  subject: string;
  description: string;
  status: ExamStatus;
  questionCount: number;
  totalMarks: number;
  durationSec: number | null;
  startsAt: number | null;
  deadlineAt: number | null;
  requirePassword: boolean;
  linkSharing: boolean;
  showAnswers: ShowAnswersMode;
  attempts: number;
  leaderboard: LeaderboardMode;
  assignedAt: number;
  via: 'assign' | 'link' | 'guest';
  updatedAt: number;
  kind?: ExamKind;
  publicAccess?: boolean;
}

/**
 * `exams/{examId}/exceptions/{uid}` — an accommodation granted to one student.
 * Only the server writes it.
 */
export interface ExamException {
  uid: string;
  extraAttempts: number;
  extraTimeSec: number;
  extendedDeadlineAt: number | null;
  grantedBy: string;
  grantedAt: number;
  note: string;
}

/* ───────────────────────────── Submissions ───────────────────────────── */

export type SubmissionStatus = 'inProgress' | 'submitted' | 'graded' | 'expired';
export type Verdict = 'correct' | 'wrong' | 'partial' | 'pending' | 'unanswered';

export interface QuestionResult {
  awarded: number;
  max: number;
  verdict: Verdict;
}

export interface GradingSummary {
  obtained: number;
  total: number;
  percent: number;
  correct: number;
  wrong: number;
  unanswered: number;
  /** Auto-graded part only — full marks pending manual review. */
  pending: number;
  pendingMarks: number;
  perQuestion: Record<string, QuestionResult>;
  passed: boolean | null;
}

export interface ReviewEntry {
  awarded: number;
  comment: string;
}

/** `submissions/{examId}_{uid}_{attempt}` */
export interface Submission {
  id: string;
  examId: string;
  ownerUid: string;
  studentUid: string;
  attempt: number;
  student: {
    name: string;
    username: string;
    publicId: string;
    photoURL: string | null;
    email: string | null;
  };
  status: SubmissionStatus;
  /** Server timestamp when the attempt was created — the timer is anchored to this. */
  startedAt: number;
  endsAt: number | null;
  submittedAt: number | null;
  gradedAt: number | null;
  reviewedAt: number | null;
  lastSavedAt: number | null;
  autoSubmitted: boolean;
  durationSec: number | null;
  order: string[];
  optionOrders: Record<string, string[]>;
  answers: AnswerMap;
  grading: GradingSummary | null;
  review: Record<string, ReviewEntry> | null;
  /** Best-effort proctoring signal: times the page was hidden / app backgrounded during a web attempt. */
  visibilityChanges: number;
  /** Question ids the student flagged to look at again before submitting. */
  flagged: string[];
  /** True when the student accepted the honest-work acknowledgement. */
  pledged: boolean;
  /** Details typed by a guest (no account) on the join form; null for signed-in students. */
  guest?: GuestInfo | null;
  client: { platform: string; appVersion: string };
}

/** One student's latest finished attempt, as shown on an exam's leaderboard. */
export interface LeaderboardEntry {
  /** 1-based position (ties share the earlier gradedAt). */
  rank: number;
  examId: string;
  ownerUid: string;
  studentUid: string;
  name: string;
  username: string;
  publicId: string;
  photoURL: string | null;
  obtained: number;
  total: number;
  percent: number;
  attempt: number;
  gradedAt: number;
  submittedAt: number;
}

/**
 * `exams/{examId}/board` — the whole leaderboard of one exam in a single document.
 * The server writes it; students can read it only while the exam's leaderboard is open.
 */
export interface LeaderboardBoard {
  examId: string;
  ownerUid: string;
  updatedAt: number;
  entries: LeaderboardEntry[];
}

/* ───────────────────────────── Notifications ───────────────────────────── */

export type NotificationType =
  | 'exam_assigned'
  | 'exam_updated'
  | 'exam_graded'
  | 'exam_reminder'
  | 'welcome'
  | 'announcement'
  | 'system';

export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  createdAt: number;
  read: boolean;
  data: { examId?: string; submissionId?: string; path?: string };
  from: { uid: string; name: string } | null;
}

/* ───────────────────────────── Teacher rosters & question bank ───────────────────────────── */

/** `users/{teacherUid}/students/{studentUid}` — a saved student on a teacher's roster. */
export interface RosterEntry {
  uid: string;
  name: string;
  username: string;
  publicId: string;
  photoURL: string | null;
  email: string | null;
  role: Role;
  addedAt: number;
  examsAssigned: number;
}

/** `bank/{teacherUid}/{itemId}` — a saved question together with its answer key. */
export interface BankItem {
  id: string;
  question: Question;
  key: AnswerKey;
  /** child questions for saved passages, in order */
  children: Array<{ question: Question; key: AnswerKey }>;
  tags: string[];
  useCount: number;
  createdAt: number;
  updatedAt: number;
}

/* ───────────────────────────── Client helpers ───────────────────────────── */

export type AttemptPhase = 'notStarted' | 'inProgress' | 'submitted' | 'graded' | 'expired' | 'locked' | 'ended';

export interface LatestAttempt {
  submissionId: string;
  attempt: number;
  status: SubmissionStatus;
  startedAt: number;
  endsAt: number | null;
  submittedAt: number | null;
  gradedAt: number | null;
  percent: number | null;
  inProgress: boolean;
}
