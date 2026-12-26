/**
 * Request / response shapes for every QnSolv API function.
 *
 * All endpoints except `config`, `releases/latest` and `me` require
 * `Authorization: Bearer <Firebase ID token>`. Errors always have the shape
 * `{ error: { code: string; message: string } }`.
 *
 * Client usage:  `apiPost<PublishResponse>('/api/exams/publish', { examId })`
 */

import type { AnswerKey, ExamException, GradingSummary, Question, QuestionMedia, Role, SubmissionStatus, UserRecord } from './types.js';

/* ───────────── account ───────────── */

export interface MeResponse {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  role: Role | null;
  name: string | null;
  username: string | null;
  isAdmin: boolean;
  onboarded: boolean;
}

export interface ConfigResponse {
  appName: string;
  version: string;
  appUrl: string;
  /** Builds older than this are asked to update. */
  minSupportedVersion: string;
  maintenance: boolean;
  githubRepo: string;
  /** Public Firebase web-app identifiers (never secrets), used by the push service worker. */
  firebase: { apiKey: string; authDomain: string; projectId: string; messagingSenderId: string; appId: string };
}

/* ───────────── uploads ───────────── */

export interface UploadResponse {
  url: string;
  viewerUrl: string | null;
  thumbUrl: string | null;
  width: number | null;
  height: number | null;
  size: number;
  filename: string;
}

/* ───────────── exams ───────────── */

export interface PublishResponse {
  ok: true;
  questionCount: number;
  totalMarks: number;
  /** Students who already had access and were notified about the update. */
  notified: number;
}

export interface SyncResponse {
  ok: true;
  /** Inbox copies refreshed. */
  updated: number;
}

export interface AssignResponse {
  ok: true;
  assigned: number;
  /** How many of those students had already been added to the roster by this call. */
  notified: number;
}

export interface UnassignResponse {
  ok: true;
  removed: number;
}

export interface PasswordResponse {
  ok: true;
  hasPassword: boolean;
}

export interface DeleteExamResponse {
  ok: true;
}

export interface FinalizeResponse {
  ok: true;
  /** Attempts that were still open past their deadline and have now been auto-submitted. */
  finalized: number;
}

export interface ExceptionResponse {
  ok: true;
  exception: ExamException;
}

export interface RemindResponse {
  ok: true;
  reminded: number;
}

/* ───────────── links & attempts ───────────── */

export interface LinkJoinResponse {
  ok: true;
  examId: string;
}

/** A guest (anonymous session) joined a public exam without an account. */
export interface GuestJoinResponse {
  ok: true;
  examId: string;
}

/** Public facts about a share link, so the guest join form can render before sign-in. */
export interface LinkInfoResponse {
  title: string;
  published: boolean;
  publicAccess: boolean;
  requirePassword: boolean;
  guestFields: { class: boolean; studentId: boolean; extra: boolean };
  kind: 'exam' | 'survey';
}

export interface StartAttemptResponse {
  submissionId: string;
  /** Server time when the clock started (epoch ms). */
  startedAt: number;
  /** Server time when the attempt ends, or null for an untimed exam. */
  endsAt: number | null;
  durationSec: number | null;
  /** Question ids in the order this student sees them. */
  order: string[];
  /** Per question, the display order of options / items. */
  optionOrders: Record<string, string[]>;
}

export interface FinishAttemptResponse {
  ok: true;
  submissionId: string;
  status: SubmissionStatus;
  grading: GradingSummary;
  /** Whether the student may see correct answers and their marked responses right now. */
  answersVisible: boolean;
  /** True when the attempt was closed by the server because time ran out. */
  autoSubmitted: boolean;
}

export interface ReviewResponse {
  ok: true;
  submissionId: string;
  grading: GradingSummary;
}

/* ───────────── roster ───────────── */

export interface RosterResponse {
  ok: true;
  added: number;
}

export interface RosterRemoveResponse {
  ok: true;
  removed: number;
}

/* ───────────── releases ───────────── */

export interface LatestReleaseResponse {
  version: string;
  notes: string;
  publishedAt: number;
  apkUrl: string | null;
  apkSize: number | null;
  pageUrl: string;
}

/* ───────────── admin ───────────── */

export interface AdminStatsResponse {
  users: { total: number; students: number; teachers: number; unverified: number; banned: number };
  active: { today: number; week: number; month: number };
  content: { exams: number; publishedExams: number; submissions: number; questions: number };
  signups: Array<{ day: string; count: number }>;
  versions: Array<{ version: string; count: number }>;
  recentUsers: Array<{ uid: string; name: string; email: string | null; role: Role | null; photoURL: string | null; createdAt: number }>;
  generatedAt: number;
}

export interface BroadcastResponse {
  ok: true;
  sent: number;
}

/** One row in the admin user directory. */
export interface AdminUserRow {
  uid: string;
  name: string;
  username: string | null;
  email: string | null;
  role: Role | null;
  photoURL: string | null;
  publicId: string | null;
  createdAt: number;
  lastActiveAt: number;
  emailVerified: boolean;
  onboarded: boolean;
  banned: boolean;
  platform: string;
  appVersion: string;
}

export interface AdminUsersResponse {
  users: AdminUserRow[];
  /** Total accounts matching the filters (before pagination). */
  total: number;
  generatedAt: number;
}

export interface AdminUserDetailResponse {
  user: AdminUserRow & { provider: string; usernameDisplay: string | null };
  ban: { reason: string; at: number; byName: string } | null;
  counts: { exams: number; publishedExams: number; submissions: number; roster: number; bankItems: number };
  recentExams: Array<{ id: string; title: string; subject: string; status: string; createdAt: number; questionCount: number; attempts: number }>;
  recentSubmissions: Array<{ id: string; examId: string; examTitle: string; status: string; percent: number | null; submittedAt: number | null }>;
  generatedAt: number;
}

export type AdminUserAction = 'ban' | 'unban' | 'revoke' | 'delete';

export interface AdminUserActionResponse {
  ok: true;
  action: AdminUserAction;
}

/** One row in the admin exam directory. */
export interface AdminExamRow {
  id: string;
  title: string;
  subject: string;
  status: string;
  ownerUid: string;
  ownerName: string;
  ownerEmail: string | null;
  createdAt: number;
  updatedAt: number;
  publishedAt: number | null;
  questionCount: number;
  totalMarks: number;
  assigned: number;
  attempts: number;
  avgPercent: number | null;
}

export interface AdminExamsResponse {
  exams: AdminExamRow[];
  total: number;
  generatedAt: number;
}

export type AdminExamAction = 'archive' | 'delete';

export interface AdminExamActionResponse {
  ok: true;
  action: AdminExamAction;
}

/** One entry of the admin audit trail. */
export interface AdminLogEntry {
  id: string;
  at: number;
  actorUid: string;
  actorName: string;
  action: string;
  targetLabel: string;
  detail: string;
}

export interface AdminLogResponse {
  entries: AdminLogEntry[];
  generatedAt: number;
}

export interface DeleteAccountResponse {
  ok: true;
}

export interface OnboardResponse {
  ok: true;
  user: UserRecord;
}

export interface ProfileResponse {
  ok: true;
  user: UserRecord;
}

/* ───────────── file storage & question media ───────────── */

/** Masked S3-compatible storage account row for the admin console — secrets never leave the server. */
export interface StorageProviderRow {
  id: string;
  name: string;
  enabled: boolean;
  createdAt: number;
  preset: 'b2' | 'r2' | 'custom';
  region: string;
  bucket: string;
  endpointHost: string;
  publicBase: string;
  keyIdLast4: string;
}

export interface StorageListResponse {
  providers: StorageProviderRow[];
  maxProviders: number;
}

export interface StorageActionResponse {
  ok: true;
  providers: StorageProviderRow[];
}

/** Server hands the browser a presigned PUT so large clips upload straight to the bucket. */
export interface MediaPrepareResponse {
  uploadUrl: string;
  method: 'PUT';
  /** The browser must send this exact Content-Type header with the PUT. */
  contentType: string;
  /** Playable URL once the upload completes. */
  publicUrl: string;
  /** Object key echoed back to /api/media/finalize. */
  key: string;
}

export type MediaFinalizeResponse = QuestionMedia;

/* ───────────── AI question studio ───────────── */

/** Masked AI provider row — the real API key never leaves the server. */
export interface AiProviderRow {
  id: string;
  name: string;
  baseUrl: string;
  model: string;
  keyLast4: string;
  createdAt: number;
  updatedAt: number;
}

export interface AiProvidersResponse {
  providers: AiProviderRow[];
}

export interface AiProviderMutationResponse {
  ok: true;
  providers: AiProviderRow[];
}

export interface AiModelsResponse {
  models: string[];
}

/** A generated question together with its answer key, ready for review and saveQuestions(). */
export interface AiDraft {
  question: Question;
  key: AnswerKey;
}

export interface AiChatResponse {
  reply: string;
  questions: AiDraft[];
  /** Model items that failed validation and were discarded. */
  dropped: number;
}
