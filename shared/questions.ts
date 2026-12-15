import type {
  Answer,
  AnswerKey,
  ListItem,
  Question,
  QuestionCore,
  QuestionOption,
  QuestionType,
  ShufflableQuestion,
} from './types.js';
import { newOptionId, newQuestionId } from './ids.js';

/* ───────────────────────── type catalogue ───────────────────────── */

export type QuestionGroup = 'choice' | 'written' | 'advanced';

export interface QuestionTypeMeta {
  type: QuestionType;
  label: string;
  group: QuestionGroup;
  description: string;
  graded: 'auto' | 'auto-or-manual' | 'manual' | 'children';
}

export const QUESTION_GROUPS: Array<{ id: QuestionGroup; label: string }> = [
  { id: 'choice', label: 'Objective' },
  { id: 'written', label: 'Written' },
  { id: 'advanced', label: 'Advanced' },
];

export const QUESTION_TYPES: QuestionTypeMeta[] = [
  {
    type: 'mcq',
    label: 'Multiple choice',
    group: 'choice',
    description: 'One correct answer from a list or dropdown. Options can carry images.',
    graded: 'auto',
  },
  {
    type: 'multi',
    label: 'Multiple answers',
    group: 'choice',
    description: 'Several correct answers with all-or-nothing or partial scoring.',
    graded: 'auto',
  },
  {
    type: 'boolean',
    label: 'True / False',
    group: 'choice',
    description: 'Two opposing statements with custom labels.',
    graded: 'auto',
  },
  {
    type: 'short',
    label: 'Short answer',
    group: 'written',
    description: 'A one-line answer. Auto-marked against accepted answers, or marked by hand.',
    graded: 'auto-or-manual',
  },
  {
    type: 'fill',
    label: 'Fill in the blanks',
    group: 'written',
    description: 'A sentence with blanks. Each blank accepts several correct answers.',
    graded: 'auto',
  },
  {
    type: 'numeric',
    label: 'Numeric',
    group: 'written',
    description: 'A number with an optional unit and tolerance.',
    graded: 'auto',
  },
  {
    type: 'long',
    label: 'Broad / essay',
    group: 'written',
    description: 'A long written answer. Students can attach photos from the camera or gallery.',
    graded: 'manual',
  },
  {
    type: 'upload',
    label: 'Photo submission',
    group: 'written',
    description: 'Students answer only with photos of their work, captured or picked from the gallery.',
    graded: 'manual',
  },
  {
    type: 'match',
    label: 'Matching',
    group: 'advanced',
    description: 'Pair each item on the left with one on the right.',
    graded: 'auto',
  },
  {
    type: 'order',
    label: 'Ordering',
    group: 'advanced',
    description: 'Arrange items into the correct sequence.',
    graded: 'auto',
  },
  {
    type: 'matrix',
    label: 'Grid (matrix)',
    group: 'advanced',
    description: 'One answer per row from a shared set of columns.',
    graded: 'auto',
  },
  {
    type: 'hotspot',
    label: 'Mark on image',
    group: 'advanced',
    description: 'Students tap points on a picture to label or locate things.',
    graded: 'manual',
  },
  {
    type: 'passage',
    label: 'Passage with sub-questions',
    group: 'advanced',
    description: 'A reading passage followed by any number of sub-questions.',
    graded: 'children',
  },
];

export const QUESTION_TYPE_MAP = Object.fromEntries(
  QUESTION_TYPES.map((meta) => [meta.type, meta]),
) as Record<QuestionType, QuestionTypeMeta>;

/** Types that are marked automatically and need an answer from the teacher. */
export const AUTO_GRADED_TYPES: QuestionType[] = ['mcq', 'multi', 'boolean', 'fill', 'numeric', 'match', 'order', 'matrix'];

/* ───────────────────────── factories ───────────────────────── */

const option = (): QuestionOption => ({ id: newOptionId(), text: '', image: null });
const item = (): ListItem => ({ id: newOptionId(), text: '', image: null });

function core(type: QuestionType, order: number, parentId: string | null, marks: number): QuestionCore {
  const now = Date.now();
  return {
    id: newQuestionId(),
    type,
    statement: '',
    images: [],
    marks,
    negativeMarks: null,
    required: true,
    parentId,
    order,
    createdAt: now,
    updatedAt: now,
  };
}

/** A fresh question of any type, ready for the editor. */
export function createQuestion(type: QuestionType, order: number, parentId: string | null = null): Question {
  const base = core(type, order, parentId, type === 'passage' ? 0 : 1);
  switch (type) {
    case 'mcq':
      return { ...base, type, options: [option(), option(), option(), option()], display: 'list', columns: 1 };
    case 'multi':
      return { ...base, type, options: [option(), option(), option(), option()], columns: 1, scoring: 'all' };
    case 'boolean':
      return { ...base, type, trueLabel: 'True', falseLabel: 'False' };
    case 'short':
      return { ...base, type, maxChars: 200, lines: 1, allowImages: true, maxImages: 4 };
    case 'long':
      return { ...base, type, maxChars: 5000, minWords: 0, allowImages: true, maxImages: 4 };
    case 'upload':
      return { ...base, type, maxImages: 6 };
    case 'fill':
      return { ...base, type, statement: '___ ', allowImages: true, maxImages: 4 };
    case 'numeric':
      return { ...base, type, unit: '', allowImages: true, maxImages: 4 };
    case 'match':
      return { ...base, type, left: [item(), item(), item(), item()], right: [item(), item(), item(), item()] };
    case 'order':
      return { ...base, type, items: [item(), item(), item(), item()] };
    case 'matrix':
      return {
        ...base,
        type,
        rows: [item(), item(), item()],
        columns: [item(), item(), item()],
      };
    case 'hotspot':
      return { ...base, type, image: '', spots: 1 };
    case 'passage':
      return { ...base, type, passage: '', passageImages: [], children: [] };
  }
}

/** A fresh, empty answer key for a question type. */
export function createAnswerKey(type: QuestionType): AnswerKey {
  const explanation = '';
  switch (type) {
    case 'mcq':
    case 'multi':
      return { kind: 'choice', optionIds: [], explanation };
    case 'boolean':
      return { kind: 'boolean', value: true, explanation };
    case 'short':
      return { kind: 'text', accepted: [], caseSensitive: false, modelAnswer: '', explanation };
    case 'long':
    case 'upload':
      return { kind: 'manual', modelAnswer: '', explanation };
    case 'fill':
      return { kind: 'fill', blanks: [['']], explanation };
    case 'numeric':
      return { kind: 'numeric', value: 0, tolerance: 0, explanation };
    case 'match':
      return { kind: 'match', pairs: {}, explanation };
    case 'order':
      return { kind: 'order', itemIds: [], partial: false, explanation };
    case 'matrix':
      return { kind: 'matrix', rows: {}, explanation };
    case 'hotspot':
      return { kind: 'hotspot', points: [], manual: true, explanation };
    case 'passage':
      return { kind: 'composite', explanation };
  }
}

/** True when the teacher has supplied everything needed to mark this question automatically. */
export function hasCompleteKey(q: Question, key: AnswerKey | undefined): boolean {
  if (!key) return false;
  switch (q.type) {
    case 'mcq':
      return key.kind === 'choice' && key.optionIds.length === 1 && q.options.some((o) => o.id === key.optionIds[0]);
    case 'multi':
      return (
        key.kind === 'choice' &&
        key.optionIds.length > 0 &&
        key.optionIds.length <= q.options.length &&
        key.optionIds.every((id) => q.options.some((o) => o.id === id))
      );
    case 'boolean':
      return key.kind === 'boolean';
    case 'short':
      // Without accepted answers the question is marked by hand, which is a valid configuration.
      return key.kind === 'text';
    case 'long':
    case 'upload':
      return key.kind === 'manual';
    case 'fill': {
      if (key.kind !== 'fill') return false;
      const n = countBlanks(q.statement);
      return key.blanks.length === n && key.blanks.every((accepted) => accepted.some((a) => a.trim().length > 0));
    }
    case 'numeric':
      return key.kind === 'numeric' && Number.isFinite(key.value) && key.tolerance >= 0;
    case 'match':
      return (
        key.kind === 'match' &&
        q.left.length > 0 &&
        q.left.every((l) => l.id in key.pairs && q.right.some((r) => r.id === key.pairs[l.id]))
      );
    case 'order':
      return (
        key.kind === 'order' &&
        key.itemIds.length === q.items.length &&
        new Set(key.itemIds).size === q.items.length &&
        key.itemIds.every((id) => q.items.some((i) => i.id === id))
      );
    case 'matrix':
      return (
        key.kind === 'matrix' &&
        q.rows.length > 0 &&
        q.rows.every((r) => r.id in key.rows && q.columns.some((c) => c.id === key.rows[r.id]))
      );
    case 'hotspot':
      return key.kind === 'hotspot' && (key.manual || key.points.length === q.spots);
    case 'passage':
      return key.kind === 'composite';
  }
}

/** True when the question itself (its visible part) is complete enough to publish. */
export function isQuestionComplete(q: Question): boolean {
  if (!q.statement.trim() && q.type !== 'passage' && q.type !== 'upload') return false;
  const text = (s: string) => s.trim().length > 0;
  switch (q.type) {
    case 'mcq':
    case 'multi':
      return q.options.length >= 2 && q.options.every((o) => text(o.text) || o.image !== null);
    case 'boolean':
      return text(q.trueLabel) && text(q.falseLabel);
    case 'fill':
      return countBlanks(q.statement) > 0;
    case 'match':
      return (
        q.left.length > 0 &&
        q.right.length >= q.left.length &&
        [...q.left, ...q.right].every((i) => text(i.text) || i.image !== null)
      );
    case 'order':
      return q.items.length >= 2 && q.items.every((i) => text(i.text) || i.image !== null);
    case 'matrix':
      return q.rows.length > 0 && q.columns.length > 0 && [...q.rows, ...q.columns].every((i) => text(i.text) || i.image);
    case 'hotspot':
      return q.image.length > 0 && q.spots >= 1;
    case 'passage':
      return text(q.passage) && q.children.length > 0;
    case 'long':
    case 'short':
    case 'numeric':
    case 'upload':
      return true;
  }
}

/* ───────────────────────── fill-in-the-blanks ───────────────────────── */

export type FillSegment = { type: 'text'; text: string } | { type: 'blank'; index: number };

const BLANK = /_{3,}/g;

/** Splits a statement into literal text and blank placeholders. */
export function parseFillSegments(statement: string): FillSegment[] {
  const out: FillSegment[] = [];
  let last = 0;
  let index = 0;
  for (const match of statement.matchAll(BLANK)) {
    const start = match.index ?? 0;
    if (start > last) out.push({ type: 'text', text: statement.slice(last, start) });
    out.push({ type: 'blank', index: index++ });
    last = start + match[0].length;
  }
  if (last < statement.length) out.push({ type: 'text', text: statement.slice(last) });
  return out;
}

export function countBlanks(statement: string): number {
  return [...statement.matchAll(BLANK)].length;
}

/* ───────────────────────── answers ───────────────────────── */

/** True when the student has given something meaningful for this question. */
export function isAnswered(_q: Question, a: Answer | undefined): boolean {
  if (!a) return false;
  switch (a.kind) {
    case 'choice':
      return a.optionIds.length > 0;
    case 'boolean':
      return typeof a.value === 'boolean';
    case 'text':
      return a.text.trim().length > 0 || (a.images?.length ?? 0) > 0;
    case 'long':
      return a.text.trim().length > 0 || a.images.length > 0;
    case 'upload':
      return a.images.length > 0;
    case 'fill':
      return a.blanks.some((b) => b.trim().length > 0) || (a.images?.length ?? 0) > 0;
    case 'numeric':
      return a.text.trim().length > 0 || a.value !== null || (a.images?.length ?? 0) > 0;
    case 'match':
      return Object.keys(a.pairs).length > 0;
    case 'order':
      return a.itemIds.length > 0;
    case 'matrix':
      return Object.keys(a.rows).length > 0;
    case 'hotspot':
      return a.points.length > 0;
    case 'composite':
      return false;
  }
}

export function normalizeText(value: string, caseSensitive: boolean): string {
  const collapsed = value.replace(/\s+/g, ' ').trim();
  return caseSensitive ? collapsed : collapsed.toLowerCase();
}

export function parseNumber(text: string): number | null {
  const cleaned = text.replace(/[\s,]/g, '');
  if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/* ───────────────────────── ordering ───────────────────────── */

/** Ids of the options / items whose display order may be shuffled for this question. */
export function shufflableIds(q: Question): string[] | null {
  switch (q.type) {
    case 'mcq':
    case 'multi':
      return q.options.map((o) => o.id);
    case 'match':
      return q.right.map((r) => r.id);
    case 'order':
      // Ordering questions are always shown shuffled; otherwise the answer is given away.
      return q.items.map((i) => i.id);
    default:
      return null;
  }
}

/** Deterministic PRNG so every device shows the same shuffled order for one attempt. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(items: T[], rand: () => number): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = out[i]!;
    out[i] = out[j]!;
    out[j] = tmp;
  }
  return out;
}

function reorderOptions(options: QuestionOption[], ids: string[]): QuestionOption[] {
  return ids.map((id) => options.find((o) => o.id === id) ?? { id, text: '', image: null });
}

function reorderItems(items: ListItem[], ids: string[]): ListItem[] {
  return ids.map((id) => items.find((i) => i.id === id) ?? { id, text: '', image: null });
}

/** Returns the question as a student should see it, with options in the attempt's order. */
export function applyOptionOrder(q: Question, ids: string[] | undefined): Question {
  if (!ids || ids.length === 0) return q;
  switch (q.type) {
    case 'mcq':
    case 'multi':
      return { ...q, options: reorderOptions(q.options, ids) };
    case 'match':
      return { ...q, right: reorderItems(q.right, ids) };
    case 'order':
      return { ...q, items: reorderItems(q.items, ids) };
    default:
      return q;
  }
}

export function isShufflable(q: Question): q is ShufflableQuestion {
  return shufflableIds(q) !== null;
}

export function totalMarksOf(questions: Question[]): number {
  return questions.filter((q) => q.parentId === null).reduce((sum, q) => sum + q.marks, 0);
}

/** Top-level questions in display order (sub-questions follow their passage). */
export function sortQuestions(questions: Question[]): Question[] {
  return questions.slice().sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);
}

/**
 * Flattens questions into the sequence a student works through:
 * each passage immediately followed by its sub-questions.
 */
export function flattenForAttempt(sorted: Question[]): Question[] {
  const out: Question[] = [];
  for (const q of sorted) {
    if (q.parentId !== null) continue;
    out.push(q);
    if (q.type === 'passage') {
      for (const childId of q.children) {
        const child = sorted.find((c) => c.id === childId);
        if (child) out.push(child);
      }
    }
  }
  return out;
}
