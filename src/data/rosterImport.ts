import type { PublicProfile } from '@shared/types';
import { searchProfiles } from './onboarding';

/**
 * Bulk roster import: teachers paste a list (or upload a CSV) of usernames,
 * student IDs or names — one per line, or comma/tab separated columns — and
 * each entry is resolved against public student profiles before anything is
 * saved. Nothing is written until the teacher confirms the matched list.
 */

export type ImportStatus = 'matched' | 'ambiguous' | 'notfound' | 'skipped';

export interface ImportRow {
  /** The identifier extracted from the line. */
  token: string;
  status: ImportStatus;
  profile: PublicProfile | null;
  /** Possible matches when the token was not exact. */
  candidates: PublicProfile[];
  /** Human explanation for skipped / not-found rows. */
  note: string | null;
}

export const IMPORT_ROW_LIMIT = 200;

const HEADER_RE = /^(name|full\s*name|username|user\s*name|email|e-mail|id|student\s*id|public\s*id|roll|roll\s*no|class|section)$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ID_RE = /^\d{6,10}$/;
const USERNAME_RE = /^[a-z0-9][a-z0-9._]{2,29}$/i;

/** Extracts one identifier per line from pasted text or CSV content. */
export function extractTokens(text: string): { tokens: string[]; skipped: Array<{ token: string; note: string }> } {
  const tokens: string[] = [];
  const skipped: Array<{ token: string; note: string }> = [];
  const seen = new Set<string>();

  const lines = text.replace(/\r/g, '').split('\n').map((l) => l.trim()).filter(Boolean);
  for (const line of lines) {
    const cells = line.split(/[,;\t]/).map((c) => c.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
    if (cells.length === 0) continue;
    // Header row (e.g. "Name,Username,Email") — skip quietly.
    if (cells.every((c) => HEADER_RE.test(c))) continue;

    // Prefer an explicit @username, then a numeric student ID, then a
    // username-shaped cell, then the first non-email cell (a name).
    const at = cells.find((c) => c.startsWith('@') && USERNAME_RE.test(c.slice(1)));
    const id = cells.find((c) => ID_RE.test(c));
    const uname = cells.find((c) => USERNAME_RE.test(c) && !c.includes(' '));
    const named = cells.find((c) => !EMAIL_RE.test(c));
    const pick = at?.slice(1) ?? id ?? uname ?? named;

    if (!pick) {
      skipped.push({ token: line.slice(0, 60), note: 'Only an email address — search works by @username, student ID or name.' });
      continue;
    }
    const key = pick.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    if (tokens.length + skipped.length >= IMPORT_ROW_LIMIT) {
      skipped.push({ token: pick, note: `Row limit reached (${IMPORT_ROW_LIMIT}). Import the rest in a second batch.` });
      continue;
    }
    tokens.push(pick);
  }
  return { tokens, skipped };
}

/** Resolves one token to a student profile: exact match wins, otherwise candidates. */
async function resolveToken(token: string): Promise<ImportRow> {
  const q = token.trim().toLowerCase().replace(/^@/, '');
  const base: ImportRow = { token, status: 'notfound', profile: null, candidates: [], note: null };
  if (q.length < 2) return { ...base, status: 'skipped', note: 'Too short to search.' };
  try {
    const results = await searchProfiles(token, 'student', 6);
    const exact = results.filter(
      (p) => p.usernameLower === q || p.publicId === q || p.nameLower === q,
    );
    if (exact.length === 1) return { ...base, status: 'matched', profile: exact[0]! };
    if (exact.length > 1) return { ...base, status: 'ambiguous', candidates: exact, note: 'Several students share this name — pick the right one.' };
    if (results.length > 0) return { ...base, status: 'ambiguous', candidates: results, note: 'No exact match — pick the right student or skip.' };
    return { ...base, note: 'No student found with this @username, ID or name.' };
  } catch {
    return { ...base, note: 'Search failed for this row — check your connection and retry.' };
  }
}

/** Resolves all tokens with limited concurrency so a big list stays gentle on Firestore. */
export async function resolveImport(
  tokens: string[],
  onProgress?: (done: number, total: number) => void,
): Promise<ImportRow[]> {
  const rows: ImportRow[] = new Array(tokens.length);
  let cursor = 0;
  let done = 0;
  const worker = async () => {
    while (cursor < tokens.length) {
      const index = cursor++;
      rows[index] = await resolveToken(tokens[index]!);
      done++;
      onProgress?.(done, tokens.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, tokens.length) }, worker));
  return rows;
}

/** A small CSV template teachers can fill in. */
export const IMPORT_TEMPLATE = 'Name,Username,Student ID\nAsha Rahman,asha_rahman,\nTanvir Ahmed,,123456789\n';