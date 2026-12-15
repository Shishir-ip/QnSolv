import { adminDb } from './firebase.js';
import { ApiError } from './http.js';

/**
 * Fixed-window counter kept in Firestore so the limit holds across all serverless
 * instances (a single instance never sees the whole traffic).
 */
export async function rateLimit(key: string, limit: number, windowMs: number): Promise<void> {
  const ref = adminDb.doc(`ratelimits/${key}`);
  const now = Date.now();

  const allowed = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.data() ?? {};
    const inWindow = typeof data.windowStart === 'number' && now - data.windowStart < windowMs;
    const count = inWindow ? (typeof data.count === 'number' ? data.count : 0) : 0;
    if (count >= limit) return false;
    tx.set(ref, { count: count + 1, windowStart: inWindow ? data.windowStart : now });
    return true;
  });

  if (!allowed) {
    throw new ApiError(429, 'too_many_requests', 'Too many attempts. Please wait a few minutes and try again.');
  }
}

/** Key part that is safe inside a document id. */
export function hashPart(value: string): string {
  return Buffer.from(value, 'utf8').toString('base64url').slice(0, 60);
}
