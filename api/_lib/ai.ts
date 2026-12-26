import { adminDb } from './firebase.js';
import { ApiError, notFound } from './http.js';
import { createAnswerKey, createQuestion, countBlanks, hasCompleteKey, isQuestionComplete } from '../../shared/questions.js';
import { newOptionId } from '../../shared/ids.js';
import { answerKeyEntrySchema, questionSchema } from '../../shared/validation.js';
import type { AiDraftItem } from '../../shared/validation.js';
import type { AiDraft, AiProviderRow } from '../../shared/api-contract.js';

/** Stored at `users/{uid}/aiProviders/{id}` — server-only; Firestore rules deny all client access. */
export interface StoredAiProvider {
  id: string;
  name: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  createdAt: number;
  updatedAt: number;
}

const providerDoc = (uid: string, id: string) => adminDb.doc(`users/${uid}/aiProviders/${id}`);

export async function readAiProviders(uid: string): Promise<StoredAiProvider[]> {
  const snap = await adminDb.collection(`users/${uid}/aiProviders`).orderBy('createdAt').get();
  return snap.docs.map((d) => d.data() as StoredAiProvider);
}

export async function getAiProvider(uid: string, id: string): Promise<StoredAiProvider> {
  const snap = await providerDoc(uid, id).get();
  if (!snap.exists) throw notFound('That AI provider no longer exists.');
  return snap.data() as StoredAiProvider;
}

export async function writeAiProvider(uid: string, provider: StoredAiProvider): Promise<void> {
  await providerDoc(uid, provider.id).set(provider);
}

export async function deleteAiProvider(uid: string, id: string): Promise<void> {
  await providerDoc(uid, id).delete();
}

export function maskAiProvider(p: StoredAiProvider): AiProviderRow {
  return { id: p.id, name: p.name, baseUrl: p.baseUrl, model: p.model, keyLast4: p.apiKey.slice(-4), createdAt: p.createdAt, updatedAt: p.updatedAt };
}

export function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, '');
}

/**
 * Calls an OpenAI-compatible endpoint with the teacher's key. The key is never logged
 * and never returned; provider error messages are surfaced verbatim (minus the key).
 */
export async function providerJson(
  url: string,
  apiKey: string,
  timeoutMs: number,
  init?: { method?: string; body?: string },
): Promise<Record<string, unknown>> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: init?.method ?? 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init?.body,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new ApiError(504, 'ai_timeout', 'The AI provider did not respond in time. Check the base URL or try again.');
  }
  const text = await res.text();
  let data: Record<string, unknown> | null = null;
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const err = data?.error as { message?: unknown } | undefined;
    const raw = typeof err?.message === 'string' ? err.message : typeof data?.message === 'string' ? data.message : text.slice(0, 300);
    const message = (raw || `HTTP ${res.status}`).split(apiKey).join('••••');
    throw new ApiError(502, 'ai_provider_error', `The AI provider rejected the request (${res.status}): ${message}`);
  }
  if (!data) throw new ApiError(502, 'ai_provider_error', 'The AI provider returned a response that is not JSON. Check the base URL.');
  return data;
}

/**
 * Turns one simplified model item into a full Question + AnswerKey using the real
 * factories, then validates both against the shared schemas. Returns null when the
 * item is unusable (the caller counts it as dropped).
 */
export function normalizeAiDraft(item: AiDraftItem, order: number): AiDraft | null {
  const q = createQuestion(item.type, order);
  q.statement = item.prompt;
  q.marks = item.marks ?? 1;
  const key = createAnswerKey(item.type);
  key.explanation = item.explanation ?? '';

  switch (q.type) {
    case 'mcq':
    case 'multi': {
      if (key.kind !== 'choice') return null;
      const texts = item.options ?? [];
      if (texts.length < 2) return null;
      q.options = texts.map((text) => ({ id: newOptionId(), text, image: null }));
      const indexes = q.type === 'mcq' ? (item.correctIndex !== undefined ? [item.correctIndex] : []) : (item.correctIndexes ?? []);
      if (indexes.length === 0 || new Set(indexes).size !== indexes.length) return null;
      if (indexes.some((i) => i >= texts.length)) return null;
      if (q.type === 'mcq' && indexes.length !== 1) return null;
      key.optionIds = indexes.map((i) => q.options[i]!.id);
      break;
    }
    case 'boolean':
      if (key.kind !== 'boolean' || typeof item.correct !== 'boolean') return null;
      key.value = item.correct;
      break;
    case 'short':
      if (key.kind !== 'text') return null;
      key.accepted = item.accepted ?? [];
      key.modelAnswer = item.modelAnswer ?? '';
      break;
    case 'long':
      if (key.kind !== 'manual') return null;
      key.modelAnswer = item.modelAnswer ?? '';
      break;
    case 'numeric':
      if (key.kind !== 'numeric' || item.value === undefined) return null;
      key.value = item.value;
      key.tolerance = item.tolerance ?? 0;
      q.unit = item.unit ?? '';
      break;
    case 'fill': {
      if (key.kind !== 'fill') return null;
      const blanks = item.blanks ?? [];
      if (blanks.length === 0 || blanks.length !== countBlanks(q.statement)) return null;
      key.blanks = blanks;
      break;
    }
    default:
      return null;
  }

  if (!isQuestionComplete(q) || !hasCompleteKey(q, key)) return null;
  if (!questionSchema.safeParse(q).success || !answerKeyEntrySchema.safeParse(key).success) return null;
  return { question: q, key };
}

/** Extracts the JSON object from a model reply, tolerating markdown fences and stray prose. */
export function parseModelJson(text: string): Record<string, unknown> | null {
  let t = text.trim();
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(t);
  if (fence?.[1]) t = fence[1].trim();
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    const parsed: unknown = JSON.parse(t.slice(start, end + 1));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * Recovers usable content when the model's JSON was cut off mid-stream (token limit):
 * walks the "questions" array with a string-aware brace counter and keeps every item
 * that closed cleanly. Also extracts the "reply" string if it completed.
 */
export function salvageModelJson(text: string): { reply?: string; questions: unknown[] } | null {
  let t = text.trim();
  const fence = /```(?:json)?\s*([\s\S]*)/i.exec(t);
  if (fence?.[1]) t = fence[1].replace(/```\s*$/, '').trim();
  const keyMatch = /"questions"\s*:\s*\[/.exec(t);
  if (!keyMatch) return null;
  const arrStart = t.indexOf('[', keyMatch.index);
  const questions: unknown[] = [];
  let depth = 0;
  let inStr = false;
  let esc = false;
  let objStart = -1;
  for (let i = arrStart; i < t.length; i++) {
    const c = t[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === '{' || c === '[') {
      if (c === '{' && depth === 1) objStart = i;
      depth += 1;
    } else if (c === '}' || c === ']') {
      depth -= 1;
      if (depth === 1 && objStart >= 0) {
        try {
          questions.push(JSON.parse(t.slice(objStart, i + 1)));
        } catch {
          /* incomplete item — skip */
        }
        objStart = -1;
      }
      if (depth <= 0) break;
    }
  }
  if (questions.length === 0) return null;
  const replyMatch = /"reply"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(t);
  let reply: string | undefined;
  if (replyMatch?.[1]) {
    try {
      reply = JSON.parse(`"${replyMatch[1]}"`) as string;
    } catch {
      reply = undefined;
    }
  }
  return { reply, questions };
}