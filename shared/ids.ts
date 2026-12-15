/**
 * ID helpers shared by the app and the server.
 *
 * Exam / question ids never contain "_" so that compound document ids
 * (`{examId}_{uid}_{attempt}`) can be split again safely.
 */

const ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';

/** Cryptographically random id built from URL-safe, unambiguous characters. */
export function randomId(length = 20): string {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += ALPHABET[bytes[i]! % ALPHABET.length];
  }
  return out;
}

export const newExamId = () => randomId(20);
export const newQuestionId = () => `q${randomId(10)}`;
export const newOptionId = () => randomId(6);
export const newBankItemId = () => `b${randomId(12)}`;

export const submissionIdFor = (examId: string, uid: string, attempt: number) =>
  `${examId}_${uid}_${attempt}`;

export const leaderboardIdFor = (examId: string, uid: string) => `${examId}_${uid}`;

/** Reads the exam id out of a compound document id. */
export function examIdFromCompound(id: string): string | null {
  const i = id.indexOf('_');
  return i > 0 ? id.slice(0, i) : null;
}

/** Reads the student uid out of a compound document id (`{examId}_{uid}` or `{examId}_{uid}_{n}`). */
export function uidFromCompound(id: string): string | null {
  const first = id.indexOf('_');
  if (first < 0) return null;
  const rest = id.slice(first + 1);
  const last = rest.lastIndexOf('_');
  // Firebase uids are 28 chars and contain no "_", so a trailing "_<attempt>" is the only other separator.
  const attempt = last > 0 ? Number(rest.slice(last + 1)) : NaN;
  return Number.isInteger(attempt) && attempt >= 1 ? rest.slice(0, last) : rest;
}
