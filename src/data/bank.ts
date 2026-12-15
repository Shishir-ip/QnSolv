import { deleteDoc, increment, onSnapshot, orderBy, query, setDoc, writeBatch, type QueryDocumentSnapshot, type Unsubscribe } from 'firebase/firestore';
import type { AnswerKey, BankItem, Question, QuestionType } from '@shared/types';
import { createAnswerKey, createQuestion } from '@shared/questions';
import { newBankItemId, newOptionId, newQuestionId } from '@shared/ids';
import { db } from '../firebase';
import { col, ref } from './paths';

export interface BankInput {
  question: Question;
  key: AnswerKey;
  children?: Array<{ question: Question; key: AnswerKey }>;
  tags?: string[];
}

/** Creates or updates a saved question (key included — the bank is private to its owner). */
export async function saveBankItem(uid: string, input: BankInput, existingId?: string): Promise<string> {
  const now = Date.now();
  const id = existingId ?? newBankItemId();
  const item: BankItem = {
    id,
    question: input.question,
    key: input.key,
    children: input.children ?? [],
    tags: input.tags ?? [],
    useCount: 0,
    createdAt: now,
    updatedAt: now,
  };
  if (existingId) {
    await setDoc(ref.bankItem(uid, id), { ...item, createdAt: undefined, useCount: undefined }, { merge: true });
  } else {
    await setDoc(ref.bankItem(uid, id), item);
  }
  return id;
}

export async function deleteBankItem(uid: string, id: string): Promise<void> {
  await deleteDoc(ref.bankItem(uid, id));
}

export async function recordBankUse(uid: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const batch = writeBatch(db);
  for (const id of ids) batch.update(ref.bankItem(uid, id), { useCount: increment(1) });
  await batch.commit();
}

export function subscribeBank(uid: string, onChange: (items: BankItem[]) => void, onError?: (err: Error) => void): Unsubscribe {
  return onSnapshot(
    query(col.bank(uid), orderBy('updatedAt', 'desc')),
    (snap) => onChange(snap.docs.map((d: QueryDocumentSnapshot) => d.data() as BankItem)),
    (err) => onError?.(err),
  );
}

/**
 * Copies a bank item into an exam, giving everything fresh ids.
 * Passage children are copied along and re-linked.
 */
export function bankItemToWrites(item: BankItem, order: number): Array<{ question: Question; key: AnswerKey }> {
  if (item.question.type !== 'passage' || item.children.length === 0) {
    return [{ question: { ...item.question, id: newQuestionId(), order, parentId: null }, key: item.key }];
  }
  const passageId = newQuestionId();
  const childIds = item.children.map(() => newQuestionId());
  const passage: Question = { ...item.question, id: passageId, order, parentId: null, children: childIds };
  const out: Array<{ question: Question; key: AnswerKey }> = [{ question: passage, key: item.key }];
  item.children.forEach((child, i) => {
    out.push({ question: { ...child.question, id: childIds[i]!, order: i, parentId: passageId }, key: child.key });
  });
  return out;
}

/* ───────────── Quick import ─────────────
   A forgiving text format for pasting questions in bulk:

     Q: What is the capital of France?
     A) London
     B) Paris
     Answer: B

   Optional lines: `Type: short|fill|numeric|long|order|boolean`,
   `Tags: geography, capitals`, `Marks: 2`, `Explanation: …`,
   `Answer: a | an | one` for accepted short answers,
   `Answer: 42`, `Tolerance: 0.5` for numeric answers. */

export interface ImportedQuestion {
  question: Question;
  key: AnswerKey;
}

export interface ImportResult {
  items: ImportedQuestion[];
  errors: Array<{ line: number; message: string }>;
}

const OPTION_RE = /^\s*([A-Ha-h])\s*[).:]\s+(.+)$/;
const BLANK = /_{3,}/;

export function parseQuickImport(text: string): ImportResult {
  const items: ImportedQuestion[] = [];
  const errors: ImportResult['errors'] = [];
  const lines = text.replace(/\r/g, '').split('\n');

  type Block = { start: number; lines: string[] };
  const blocks: Block[] = [];
  let current: Block | null = null;
  lines.forEach((line, index) => {
    const isQuestion = /^\s*(Q\b|Q\.|Q:|Question\s*[:.)]|\d+[.)]\s)/i.test(line);
    if (isQuestion) {
      if (current) blocks.push(current);
      current = { start: index + 1, lines: [line.replace(/^\s*(Q\b|Q\.|Q:|Question\s*[:.)]|\d+[.)])\s*/i, '')] };
    } else if (current && line.trim()) {
      current.lines.push(line);
    }
  });
  if (current) blocks.push(current);

  blocks.forEach((block) => {
    try {
      items.push(parseBlock(block.lines));
    } catch (err) {
      errors.push({ line: block.start, message: err instanceof Error ? err.message : 'Could not read this question' });
    }
  });

  return { items, errors };
}

function parseBlock(lines: string[]): ImportedQuestion {
  const statementLines: string[] = [];
  const options: Array<{ id: string; text: string }> = [];
  const fields: Record<string, string> = {};
  let pendingOption: { id: string; text: string } | null = null;

  for (const raw of lines) {
    const field = raw.match(/^\s*(Type|Answer|Answers|Marks|Explanation|Tags|Tolerance|Negative)\s*:\s*(.*)$/i);
    if (field) {
      pendingOption = null;
      fields[field[1]!.toLowerCase()] = field[2]!.trim();
      continue;
    }
    const option = raw.match(OPTION_RE);
    if (option) {
      pendingOption = { id: newOptionId(), text: option[2]!.trim() };
      options.push(pendingOption);
      continue;
    }
    if (pendingOption) pendingOption.text += ` ${raw.trim()}`;
    else statementLines.push(raw);
  }

  const statement = statementLines.join('\n').trim();
  if (!statement) throw new Error('Missing the question text');
  const answer = (fields.answer ?? fields.answers ?? '').trim();
  const explicit = (fields.type ?? '').toLowerCase();
  const marks = Number(fields.marks) || 1;

  let type: QuestionType;
  if (['mcq', 'multi', 'boolean', 'short', 'fill', 'numeric', 'long', 'order'].includes(explicit)) type = explicit as QuestionType;
  else if (options.length >= 2) type = /[,/|]/.test(answer) ? 'multi' : 'mcq';
  else if (/^(true|false)$/i.test(answer)) type = 'boolean';
  else if (BLANK.test(statement)) type = 'fill';
  else if (/^[+-]?\d+(\.\d+)?$/.test(answer) && !Number.isNaN(Number(answer))) type = 'numeric';
  else if (answer) type = 'short';
  else type = 'long';

  const question = { ...createQuestion(type, 0), statement, marks } as Question;
  const key = createAnswerKey(type) as AnswerKey & Record<string, unknown>;
  const explanation = (fields.explanation ?? '').slice(0, 2000);

  const optionIds = options.map((o) => o.id);
  const lettersToIds = (value: string) =>
    value
      .split(/[,/|]/)
      .map((v) => v.trim())
      .filter(Boolean)
      .map((v) => {
        const index = v.charCodeAt(0) >= 97 ? v.charCodeAt(0) - 97 : v.charCodeAt(0) - 65;
        return optionIds[index];
      });

  switch (type) {
    case 'mcq':
    case 'multi': {
      if (options.length < 2) throw new Error('Add at least two options (A, B, …)');
      Object.assign(question, { options: options.map((o) => ({ id: o.id, text: o.text, image: null })), ...(type === 'mcq' ? { display: 'list', columns: 1 } : { columns: 1, scoring: 'all' }) });
      const ids = lettersToIds(answer).filter(Boolean);
      if (ids.length === 0) throw new Error('Missing "Answer: B"');
      Object.assign(key, { kind: 'choice', optionIds: type === 'mcq' ? [ids[0]] : ids, explanation });
      break;
    }
    case 'boolean':
      Object.assign(key, { kind: 'boolean', value: /^true$/i.test(answer), explanation });
      break;
    case 'short':
      Object.assign(key, { kind: 'text', accepted: answer.split('|').map((s) => s.trim()).filter(Boolean), caseSensitive: false, explanation });
      break;
    case 'long':
      Object.assign(key, { kind: 'manual', modelAnswer: answer, explanation });
      break;
    case 'fill': {
      const count = [...statement.matchAll(/_{3,}/g)].length;
      const groups = answer.split(';').map((g) => g.split('|').map((s) => s.trim()).filter(Boolean));
      if (groups.length !== count) throw new Error(`Expected ${count} blank group(s) separated by ";"`);
      Object.assign(key, { kind: 'fill', blanks: groups, explanation });
      break;
    }
    case 'numeric': {
      const value = Number(answer);
      if (!Number.isFinite(value)) throw new Error('Numeric questions need a numeric "Answer:"');
      Object.assign(key, { kind: 'numeric', value, tolerance: Number(fields.tolerance) || 0, explanation });
      break;
    }
    case 'order': {
      if (options.length < 2) throw new Error('List the items as options (A, B, …)');
      Object.assign(question, { items: options.map((o) => ({ id: o.id, text: o.text, image: null })) });
      const ids = lettersToIds(answer).filter(Boolean);
      if (ids.length !== options.length) throw new Error('"Answer:" must list every item in the correct order');
      Object.assign(key, { kind: 'order', itemIds: ids, partial: false, explanation });
      break;
    }
  }

  if (fields.negative && Number(fields.negative) >= 0) question.negativeMarks = Number(fields.negative);
  return { question, key };
}
