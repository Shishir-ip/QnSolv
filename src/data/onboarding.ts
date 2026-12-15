import {
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  startAt,
  endAt,
  where,
  type DocumentSnapshot,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import type { PublicProfile, Role, UserRecord } from '@shared/types';
import { cleanName, normalizeUsername } from '@shared/account';
import type { OnboardResponse, ProfileResponse } from '@shared/api-contract';
import { ApiError, apiPost } from '../api/client';
import { col, ref } from './paths';

export class UsernameTakenError extends Error {
  constructor(public readonly username: string) {
    super(`@${username} is already taken`);
    this.name = 'UsernameTakenError';
  }
}

/** Resolves with the lookup, or rejects after `ms` so a stalled channel can never hang the UI. */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('username lookup timed out')), ms);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export async function isUsernameTaken(username: string): Promise<boolean> {
  const normalized = normalizeUsername(username);
  if (!normalized) return false;
  // The first lookup right after sign-in can be queued on a Firestore channel that
  // aborts during the auth-token handshake and is never resent. Retry once with a
  // fresh request; if that still fails, assume free — the server claim is authoritative.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const snap = await withTimeout(getDoc(ref.username(normalized)), 5000);
      return snap.exists();
    } catch {
      // timeout or network failure — try again, then fall through
    }
  }
  return false;
}
/**
 * Creates the account's identity. The server checks that the username is really free and
 * writes the record, profile and both claims in one transaction.
 */
export async function completeOnboarding(input: { role: Role; name: string; username: string }): Promise<UserRecord> {
  try {
    const res = await apiPost<OnboardResponse>('/api/account/onboard', {
      role: input.role,
      name: cleanName(input.name),
      username: normalizeUsername(input.username),
    });
    return res.user;
  } catch (err) {
    if (err instanceof ApiError && err.code === 'username_taken') throw new UsernameTakenError(normalizeUsername(input.username));
    throw err;
  }
}

/** Changes the display name and / or photo everywhere other users see them. */
export async function updateProfile(patch: { name?: string; photoURL?: string | null }): Promise<UserRecord> {
  const res = await apiPost<ProfileResponse>('/api/account/profile', patch);
  return res.user;
}
/** Searches public profiles by username prefix, name prefix or exact public id. */
export async function searchProfiles(search: string, role: Role | 'all', max = 20): Promise<PublicProfile[]> {
  const q = search.trim().toLowerCase().replace(/^@/, '');
  if (q.length < 2) return [];
  const results = new Map<string, PublicProfile>();

  const roleFilter = role === 'all' ? [] : [where('role', '==', role)];

  const byPrefix = async (field: 'usernameLower' | 'nameLower') => {
    const snap = await getDocs(
      query(
        col.profiles(),
        ...roleFilter,
        orderBy(field),
        startAt(q),
        endAt(`${q}\uf8ff`),
        limit(max),
      ),
    );
    snap.forEach((doc: QueryDocumentSnapshot) => results.set(doc.id, doc.data() as PublicProfile));
  };

  await Promise.all([byPrefix('usernameLower'), byPrefix('nameLower')]);

  if (/^\d{6,10}$/.test(q)) {
    const snap = await getDocs(query(col.profiles(), ...roleFilter, where('publicId', '==', q), limit(1)));
    snap.forEach((doc: DocumentSnapshot) => results.set(doc.id, doc.data() as PublicProfile));
  }

  return [...results.values()]
    .sort((a, b) => Number(b.publicId === q) - Number(a.publicId === q) || a.nameLower.localeCompare(b.nameLower))
    .slice(0, max);
}
