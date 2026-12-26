/**
 * Runtime validation (zod). The server never trusts a request body or a stored document
 * that has not passed through one of these schemas; the app reuses the same schemas
 * in forms so both sides agree on every limit.
 */
import { z } from 'zod';
import { LIMITS } from './constants.js';

/* ───────────────────────── primitives ───────────────────────── */

/** Hosts whose images QnSolv is willing to display or store. */
export const IMAGE_HOSTS = ['iili.io', 'freeimage.host'] as const;
const AVATAR_HOSTS = ['lh3.googleusercontent.com'] as const;

export function isTrustedImageUrl(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  const host = parsed.hostname.toLowerCase();
  return (
    [...IMAGE_HOSTS, ...AVATAR_HOSTS].some((allowed) => host === allowed || host.endsWith(`.${allowed}`)) &&
    !parsed.username &&
    !parsed.password
  );
}

/** Hosts whose audio/video files QnSolv is willing to play (S3-compatible media buckets). */
export const MEDIA_HOSTS = ['backblazeb2.com', 'r2.dev', 'r2.cloudflarestorage.com'] as const;

export function isTrustedMediaUrl(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  const host = parsed.hostname.toLowerCase();
  return MEDIA_HOSTS.some((allowed) => host === allowed || host.endsWith(`.${allowed}`)) && !parsed.username && !parsed.password;
}

const text = (max: number) => z.string().max(max);
const idField = z.string().min(1).max(64);
const timestamp = z.number().int().nonnegative().max(8.64e15);
const marks = z.number().min(0).max(LIMITS.maxMarks);

export const imageUrl = z
  .url()
  .max(2048)
  .refine(isTrustedImageUrl, { message: 'Image must come from the QnSolv image host' });

const imageList = z.array(imageUrl).max(LIMITS.maxImagesPerQuestion);
const explanation = text(LIMITS.maxExplanationLength);

export const examIdSchema = z.string().regex(/^[a-z0-9]{10,32}$/, 'Invalid exam id');
export const uidSchema = z.string().min(20).max(128).regex(/^[A-Za-z0-9-]+$/, 'Invalid user id');
export const submissionIdSchema = z
  .string()
  .regex(/^[a-z0-9]{10,32}_[A-Za-z0-9-]{20,128}_\d{1,3}$/, 'Invalid submission id');

/* ───────────────────────── questions ───────────────────────── */

const optionSchema = z.object({
  id: idField,
  text: text(500),
  image: imageUrl.nullable(),
});

export const mediaItemSchema = z.object({
  kind: z.enum(['audio', 'video']),
  url: z.url().max(2048).refine(isTrustedMediaUrl, { message: 'Media must come from the QnSolv file store' }),
  name: text(120),
});

const questionCore = {
  id: idField,
  statement: text(LIMITS.maxStatementLength),
  images: imageList,
  media: z.array(mediaItemSchema).max(LIMITS.maxMediaPerQuestion).optional(),
  marks,
  negativeMarks: marks.nullable(),
  required: z.boolean(),
  parentId: idField.nullable(),
  order: z.number().int().min(0).max(5000),
  createdAt: timestamp,
  updatedAt: timestamp,
};

const columns = z.union([z.literal(1), z.literal(2)]);

export const questionSchema = z.discriminatedUnion('type', [
  z.object({
    ...questionCore,
    type: z.literal('mcq'),
    options: z.array(optionSchema).min(LIMITS.minOptions).max(LIMITS.maxOptions),
    display: z.enum(['list', 'dropdown']),
    columns,
  }),
  z.object({
    ...questionCore,
    type: z.literal('multi'),
    options: z.array(optionSchema).min(LIMITS.minOptions).max(LIMITS.maxOptions),
    columns,
    scoring: z.enum(['all', 'partial', 'partialNoPenalty']),
  }),
  z.object({
    ...questionCore,
    type: z.literal('boolean'),
    trueLabel: text(60),
    falseLabel: text(60),
  }),
  z.object({
    ...questionCore,
    type: z.literal('short'),
    maxChars: z.number().int().min(10).max(LIMITS.maxAnswerTextLength),
    lines: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    allowImages: z.boolean().optional(),
    maxImages: z.number().int().min(1).max(LIMITS.maxUploadImagesAnswer).optional(),
  }),
  z.object({
    ...questionCore,
    type: z.literal('long'),
    maxChars: z.number().int().min(10).max(LIMITS.maxAnswerTextLength),
    minWords: z.number().int().min(0).max(5000),
    allowImages: z.boolean(),
    maxImages: z.number().int().min(1).max(LIMITS.maxUploadImagesAnswer),
  }),
  z.object({
    ...questionCore,
    type: z.literal('upload'),
    maxImages: z.number().int().min(1).max(LIMITS.maxUploadImagesAnswer),
  }),
  z.object({
    ...questionCore,
    type: z.literal('fill'),
    allowImages: z.boolean().optional(),
    maxImages: z.number().int().min(1).max(LIMITS.maxUploadImagesAnswer).optional(),
  }),
  z.object({
    ...questionCore,
    type: z.literal('numeric'),
    unit: text(30),
    allowImages: z.boolean().optional(),
    maxImages: z.number().int().min(1).max(LIMITS.maxUploadImagesAnswer).optional(),
  }),
  z.object({
    ...questionCore,
    type: z.literal('match'),
    left: z.array(optionSchema).min(2).max(LIMITS.maxMatchPairs),
    right: z.array(optionSchema).min(2).max(LIMITS.maxMatchPairs),
  }),
  z.object({
    ...questionCore,
    type: z.literal('order'),
    items: z.array(optionSchema).min(2).max(LIMITS.maxMatchPairs),
  }),
  z.object({
    ...questionCore,
    type: z.literal('matrix'),
    rows: z.array(optionSchema).min(1).max(LIMITS.maxMatrixRows),
    columns: z.array(optionSchema).min(2).max(LIMITS.maxMatrixColumns),
  }),
  z.object({
    ...questionCore,
    type: z.literal('hotspot'),
    image: imageUrl,
    spots: z.number().int().min(1).max(LIMITS.maxHotspotSpots),
  }),
  z.object({
    ...questionCore,
    type: z.literal('passage'),
    passage: text(LIMITS.maxPassageLength),
    passageImages: imageList,
    children: z.array(idField).min(1).max(60),
  }),
]);

export type QuestionInput = z.infer<typeof questionSchema>;

/* ───────────────────────── answer keys ───────────────────────── */

const point = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  r: z.number().min(0).max(2),
});

export const answerKeyEntrySchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('choice'), optionIds: z.array(idField).min(1).max(LIMITS.maxOptions), explanation }),
  z.object({ kind: z.literal('boolean'), value: z.boolean(), explanation }),
  z.object({
    kind: z.literal('text'),
    accepted: z.array(text(500)).max(LIMITS.maxAcceptedAnswers),
    caseSensitive: z.boolean(),
    modelAnswer: text(LIMITS.maxModelAnswerLength),
    explanation,
  }),
  z.object({ kind: z.literal('manual'), modelAnswer: text(LIMITS.maxModelAnswerLength), explanation }),
  z.object({
    kind: z.literal('fill'),
    blanks: z.array(z.array(text(500)).max(LIMITS.maxAcceptedAnswers)).max(100),
    explanation,
  }),
  z.object({ kind: z.literal('numeric'), value: z.number().finite(), tolerance: z.number().min(0).max(1e12), explanation }),
  z.object({ kind: z.literal('match'), pairs: z.record(idField, idField), explanation }),
  z.object({
    kind: z.literal('order'),
    itemIds: z.array(idField).min(1).max(LIMITS.maxMatchPairs),
    partial: z.boolean(),
    explanation,
  }),
  z.object({ kind: z.literal('matrix'), rows: z.record(idField, idField), explanation }),
  z.object({
    kind: z.literal('hotspot'),
    points: z.array(point).max(LIMITS.maxHotspotSpots),
    manual: z.boolean(),
    explanation,
  }),
  z.object({ kind: z.literal('composite'), explanation }),
]);

export const answerKeyDocSchema = z.object({
  ownerUid: uidSchema,
  answers: z.record(idField, answerKeyEntrySchema),
  updatedAt: timestamp,
});

/* ───────────────────────── student answers ───────────────────────── */

const answerImageList = z.array(imageUrl).max(LIMITS.maxUploadImagesAnswer);
const answerPoint = z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) });

export const answerSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('choice'), optionIds: z.array(idField).min(1).max(LIMITS.maxOptions) }),
  z.object({ kind: z.literal('boolean'), value: z.boolean() }),
  z.object({ kind: z.literal('text'), text: text(LIMITS.maxAnswerTextLength), images: answerImageList.optional() }),
  z.object({ kind: z.literal('long'), text: text(LIMITS.maxAnswerTextLength), images: answerImageList }),
  z.object({ kind: z.literal('upload'), images: answerImageList.min(1) }),
  z.object({ kind: z.literal('fill'), blanks: z.array(text(2000)).max(100), images: answerImageList.optional() }),
  z.object({ kind: z.literal('numeric'), value: z.number().finite().nullable(), text: text(200), images: answerImageList.optional() }),
  z.object({ kind: z.literal('match'), pairs: z.record(idField, idField) }),
  z.object({ kind: z.literal('order'), itemIds: z.array(idField).min(1).max(LIMITS.maxMatchPairs) }),
  z.object({ kind: z.literal('matrix'), rows: z.record(idField, idField) }),
  z.object({ kind: z.literal('hotspot'), points: z.array(answerPoint).min(1).max(LIMITS.maxHotspotSpots) }),
  z.object({ kind: z.literal('composite') }),
]);

export type AnswerInput = z.infer<typeof answerSchema>;
export const answerMapSchema = z.record(idField, answerSchema);

export const reviewEntrySchema = z.object({
  awarded: marks,
  comment: text(LIMITS.maxExplanationLength),
});
export const reviewMapSchema = z.record(idField, reviewEntrySchema);

/* ───────────────────────── exams ───────────────────────── */

export const examSettingsSchema = z.object({
  durationSec: z.number().int().min(LIMITS.minDurationSec).max(LIMITS.maxDurationSec).nullable(),
  startsAt: timestamp.nullable(),
  deadlineAt: timestamp.nullable(),
  showAnswers: z.enum(['afterFinish', 'afterDeadline', 'afterReview', 'never']),
  shuffleQuestions: z.boolean(),
  shuffleOptions: z.boolean(),
  attempts: z.number().int().min(1).max(LIMITS.maxAttempts),
  negativeMarks: marks,
  showScore: z.boolean(),
  leaderboard: z.enum(['off', 'immediate', 'afterDeadline']),
  requirePassword: z.boolean(),
  linkSharing: z.boolean(),
  confirmSubmit: z.boolean(),
  showQuestionMarks: z.boolean(),
  instructions: text(LIMITS.maxInstructionsLength),
  passPercent: z.number().min(0).max(100),
  randomSubset: z.number().int().min(1).max(LIMITS.maxQuestionsPerExam).nullable(),
  integrityPledge: z.boolean(),
  publicAccess: z.boolean().optional(),
  guestFields: z
    .object({ class: z.boolean(), studentId: z.boolean(), extra: z.boolean() })
    .optional(),
  antiCheat: z
    .object({ fullscreen: z.boolean(), blockCopyPaste: z.boolean(), blockCapture: z.boolean() })
    .optional(),
});

export const examSchema = z.object({
  ownerUid: uidSchema,
  title: text(LIMITS.maxTitleLength).refine((v) => v.trim().length > 0, 'Title is required'),
  subject: text(LIMITS.maxSubjectLength),
  description: text(LIMITS.maxDescriptionLength),
  status: z.enum(['draft', 'published', 'archived']),
  kind: z.enum(['exam', 'survey']).optional(),
  createdAt: timestamp,
  updatedAt: timestamp,
  publishedAt: timestamp.nullable(),
  settings: examSettingsSchema,
  totalMarks: z.number().min(0),
  questionCount: z.number().int().min(0),
  coverImage: imageUrl.nullable(),
});

/* ───────────────────────── API request bodies ───────────────────────── */

const bodyExamId = z.object({ examId: examIdSchema });

export const startAttemptBody = z.object({ examId: examIdSchema, pledged: z.boolean().optional() });
export const finishAttemptBody = z.object({ submissionId: submissionIdSchema });
export const publishBody = bodyExamId;
export const syncBody = bodyExamId;
export const finalizeBody = bodyExamId;
export const deleteExamBody = bodyExamId;

const uidList = z.array(uidSchema).min(1).max(500);
export const assignBody = z.object({ examId: examIdSchema, uids: uidList });
export const unassignBody = z.object({ examId: examIdSchema, uids: uidList });
export const rosterAddBody = z.object({ uids: uidList });
export const rosterRemoveBody = z.object({ uids: z.array(uidSchema).min(1).max(500) });

const passwordValue = z
  .string()
  .min(LIMITS.minPasswordLength)
  .max(LIMITS.maxPasswordLength);
export const examPasswordBody = z.object({ examId: examIdSchema, password: passwordValue.nullable() });
export const linkJoinBody = z.object({
  examId: examIdSchema,
  password: z.string().max(LIMITS.maxPasswordLength).optional(),
});

/** A guest (no account) joining a public exam. Name is required; the rest are optional. */
export const guestJoinBody = z.object({
  examId: examIdSchema,
  name: z.string().trim().min(2).max(LIMITS.maxGuestNameLength),
  password: z.string().max(LIMITS.maxPasswordLength).optional(),
  class: z.string().trim().max(LIMITS.maxGuestFieldLength).optional(),
  studentId: z.string().trim().max(LIMITS.maxGuestFieldLength).optional(),
  extra: z.string().trim().max(LIMITS.maxGuestFieldLength).optional(),
});

export const exceptionBody = z.object({
  examId: examIdSchema,
  uid: uidSchema,
  extraAttempts: z.number().int().min(0).max(20).optional(),
  extraTimeSec: z.number().int().min(0).max(24 * 60 * 60).optional(),
  extendedDeadlineAt: timestamp.nullable().optional(),
  note: text(300).optional(),
});
export const remindBody = bodyExamId;

export const reviewBody = z.object({ submissionId: submissionIdSchema, review: reviewMapSchema });

export const broadcastBody = z.object({
  title: text(120).refine((v) => v.trim().length > 0, 'Title is required'),
  body: text(1000).refine((v) => v.trim().length > 0, 'Message is required'),
  audience: z.enum(['all', 'students', 'teachers']).optional(),
});

export const deleteAccountBody = z.object({ confirm: z.literal('DELETE') });

/* ───────────────────────── admin console ───────────────────────── */

export const adminUserActionBody = z.object({
  uid: uidSchema,
  action: z.enum(['ban', 'unban', 'revoke', 'delete']),
  reason: text(300).optional(),
});

export const adminExamActionBody = z.object({
  examId: examIdSchema,
  action: z.enum(['archive', 'delete']),
});

export const onboardBody = z.object({
  role: z.enum(['student', 'teacher']),
  name: z.string().trim().min(1).max(60),
  username: z.string().trim().min(1).max(40),
});

export const profileBody = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  photoURL: z.url().max(2048).nullable().optional(),
});

/* ───────────────────────── file storage & question media ───────────────────────── */

/** Content types the runner can play inline; the extension is derived server-side from this. */
export const MEDIA_CONTENT_TYPES: Record<string, { kind: 'audio' | 'video'; ext: string }> = {
  'audio/mpeg': { kind: 'audio', ext: 'mp3' },
  'audio/mp4': { kind: 'audio', ext: 'm4a' },
  'audio/wav': { kind: 'audio', ext: 'wav' },
  'audio/x-wav': { kind: 'audio', ext: 'wav' },
  'audio/ogg': { kind: 'audio', ext: 'ogg' },
  'audio/webm': { kind: 'audio', ext: 'webm' },
  'audio/aac': { kind: 'audio', ext: 'aac' },
  'audio/flac': { kind: 'audio', ext: 'flac' },
  'video/mp4': { kind: 'video', ext: 'mp4' },
  'video/webm': { kind: 'video', ext: 'webm' },
  'video/ogg': { kind: 'video', ext: 'ogv' },
  'video/quicktime': { kind: 'video', ext: 'mov' },
};

export const mediaPrepareBody = z.object({
  name: text(120).refine((v) => v.trim().length > 0, 'File name is required'),
  kind: z.enum(['audio', 'video']),
  contentType: z.string().refine((v) => v in MEDIA_CONTENT_TYPES, 'Unsupported audio/video format'),
  sizeBytes: z.number().int().positive().max(LIMITS.maxMediaUploadBytes),
});

/** Object keys are generated server-side; keep the charset tight so they are safe inside a URL path. */
export const MEDIA_KEY_PATTERN = /^media\/[A-Za-z0-9._/-]{6,160}$/;

export const mediaFinalizeBody = z.object({
  key: z.string().regex(MEDIA_KEY_PATTERN, 'Invalid media key').refine((v) => !v.includes('..'), 'Invalid media key'),
  name: text(120).refine((v) => v.trim().length > 0, 'File name is required'),
  kind: z.enum(['audio', 'video']),
});

const storageName = z.string().trim().min(1).max(60);
const storageId = z.string().min(1).max(64);
const storagePreset = z.enum(['b2', 'r2', 'custom']);
const storageRegion = z.string().trim().min(2).max(40).regex(/^[a-z0-9-]+$/, 'Region may only contain lowercase letters, numbers and hyphens');
const storageBucket = z.string().trim().min(3).max(63).regex(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/, 'Invalid bucket name');
const storageKeyId = z.string().trim().min(8).max(200).regex(/^\S+$/, 'Key ID cannot contain spaces');
const storageSecret = z.string().trim().min(8).max(200).regex(/^\S+$/, 'Secret key cannot contain spaces');
const storageUrl = z.url().max(300).refine((v) => v.startsWith('https://'), 'Must be an https:// URL');

/** Fields shared by add and update; the server resolves endpoint/publicBase from the preset when omitted. */
export const storageProviderBody = z.object({
  name: storageName,
  preset: storagePreset,
  region: storageRegion,
  bucket: storageBucket,
  accessKeyId: storageKeyId,
  secretAccessKey: storageSecret,
  endpoint: storageUrl.optional(),
  publicBase: storageUrl.optional(),
});

export const storageActionBody = z.discriminatedUnion('action', [
  z.object({ action: z.literal('add'), ...storageProviderBody.shape }),
  z.object({
    action: z.literal('update'),
    id: storageId,
    name: storageName.optional(),
    preset: storagePreset.optional(),
    region: storageRegion.optional(),
    bucket: storageBucket.optional(),
    accessKeyId: storageKeyId.optional(),
    secretAccessKey: storageSecret.optional(),
    endpoint: storageUrl.optional(),
    publicBase: storageUrl.optional(),
  }),
  z.object({ action: z.literal('toggle'), id: storageId, enabled: z.boolean() }),
  z.object({ action: z.literal('delete'), id: storageId }),
  z.object({ action: z.literal('test'), id: storageId }),
]);

/* ───────────────────────── AI question studio ───────────────────────── */

/** Question types the AI generator supports (a subset of the full catalogue). */
export const AI_QUESTION_TYPES = ['mcq', 'multi', 'boolean', 'short', 'long', 'numeric', 'fill'] as const;
export type AiQuestionType = (typeof AI_QUESTION_TYPES)[number];

const aiProviderId = z.string().min(1).max(64);
const aiProviderName = z.string().trim().min(1).max(60);
const aiBaseUrl = z.url().max(300).refine((v) => v.startsWith('https://'), 'Base URL must be an https:// URL');
const aiApiKey = z.string().trim().min(8).max(400).regex(/^\S+$/, 'API key cannot contain spaces');
const aiModel = z.string().trim().min(1).max(120);

export const aiProviderCreateBody = z.object({ name: aiProviderName, baseUrl: aiBaseUrl, apiKey: aiApiKey, model: aiModel });
export const aiProviderUpdateBody = z.object({
  id: aiProviderId,
  name: aiProviderName.optional(),
  baseUrl: aiBaseUrl.optional(),
  apiKey: aiApiKey.optional(),
  model: aiModel.optional(),
});
export const aiProviderDeleteBody = z.object({ id: aiProviderId });
export const aiModelsBody = z.object({ providerId: aiProviderId });

export const aiChatOptionsSchema = z.object({
  difficulty: z.enum(['easy', 'medium', 'hard', 'mixed']).optional(),
  marks: z.number().min(0).max(LIMITS.maxMarks).optional(),
  count: z.number().int().min(1).max(60).optional(),
  types: z.array(z.enum(AI_QUESTION_TYPES)).max(AI_QUESTION_TYPES.length).optional(),
  language: z.string().trim().max(60).optional(),
  instructions: z.string().max(2000).optional(),
});

/** Images travel as base64 data URLs so no external host is ever contacted from the browser. */
const aiImageDataUrl = z
  .string()
  .max(6_000_000)
  .regex(/^data:image\/(jpeg|png|gif|webp|bmp);base64,[A-Za-z0-9+/=]+$/, 'Images must be base64 data URLs');

export const aiChatMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().max(80_000),
  images: z.array(aiImageDataUrl).max(4).optional(),
});

/** Compact summary of drafts the teacher already has, so follow-ups add instead of regenerate. */
export const aiExistingQuestionSchema = z.object({
  type: z.enum(AI_QUESTION_TYPES),
  prompt: z.string().max(400),
  marks: z.number().min(0).optional(),
});

export const aiChatBody = z.object({
  providerId: aiProviderId,
  messages: z.array(aiChatMessageSchema).min(1).max(40),
  options: aiChatOptionsSchema.optional(),
  wantQuestions: z.boolean(),
  existingQuestions: z.array(aiExistingQuestionSchema).max(60).optional(),
});

/** One simplified question item as the model is instructed to output it. */
export const aiDraftItemSchema = z.object({
  type: z.enum(AI_QUESTION_TYPES),
  prompt: z.string().trim().min(1).max(LIMITS.maxStatementLength),
  marks: z.number().min(0).max(LIMITS.maxMarks).optional(),
  explanation: z.string().max(LIMITS.maxExplanationLength).optional(),
  options: z.array(z.string().trim().min(1).max(500)).max(LIMITS.maxOptions).optional(),
  correctIndex: z.number().int().min(0).optional(),
  correctIndexes: z.array(z.number().int().min(0)).max(LIMITS.maxOptions).optional(),
  correct: z.boolean().optional(),
  accepted: z.array(z.string().trim().min(1).max(500)).max(LIMITS.maxAcceptedAnswers).optional(),
  modelAnswer: z.string().max(LIMITS.maxModelAnswerLength).optional(),
  value: z.number().finite().optional(),
  tolerance: z.number().min(0).max(1e12).optional(),
  unit: z.string().max(30).optional(),
  blanks: z.array(z.array(z.string().trim().min(1).max(500)).min(1).max(LIMITS.maxAcceptedAnswers)).max(100).optional(),
});

export type AiDraftItem = z.infer<typeof aiDraftItemSchema>;
