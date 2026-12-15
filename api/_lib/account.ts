import type { PublicProfile, Role, UserRecord } from '../../shared/types.js';
import { cleanName, DEFAULT_USER_SETTINGS, newPublicId, normalizeUsername, validateName, validateUsername } from '../../shared/account.js';
import { adminAuth, adminDb } from './firebase.js';
import { ApiError, badRequest, header, notFound } from './http.js';
import type { ApiRequest } from './types.js';

export interface ClientInfo {
  platform: 'web' | 'android' | 'ios';
  appVersion: string;
}

/** The platform / version headers every client sends. Recorded for statistics only. */
export function clientInfo(req: ApiRequest): ClientInfo {
  const platform = header(req, 'x-client-platform') ?? 'web';
  return {
    platform: platform === 'android' || platform === 'ios' ? platform : 'web',
    appVersion: (header(req, 'x-client-version') ?? '').slice(0, 20),
  };
}

/**
 * Creates an account's whole identity in one transaction: private record, public profile,
 * the username claim and the public id claim. Rules cannot cross-check documents inside a
 * client batch, so this is the only way to guarantee a username is unique and never squatted.
 */
export async function onboardAccount(uid: string, input: { role: Role; name: string; username: string }, client: ClientInfo): Promise<UserRecord> {
  const problem = validateName(input.name) ?? validateUsername(input.username);
  if (problem) throw badRequest(problem);

  const name = cleanName(input.name);
  const username = normalizeUsername(input.username);
  let account;
  try {
    account = await adminAuth.getUser(uid);
  } catch {
    throw new ApiError(401, 'unauthenticated', 'Please sign in again.');
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    const publicId = newPublicId();
    const outcome = await adminDb.runTransaction(async (tx) => {
      const userRef = adminDb.doc(`users/${uid}`);
      const profileRef = adminDb.doc(`profiles/${uid}`);
      const claimRef = adminDb.doc(`usernames/${username}`);
      const idRef = adminDb.doc(`ids/${publicId}`);
      const [existing, claim, idClaim] = await Promise.all([tx.get(userRef), tx.get(claimRef), tx.get(idRef)]);
      if (existing.exists) throw new ApiError(409, 'already_onboarded', 'Your profile is already set up.');
      if (claim.exists) throw new ApiError(409, 'username_taken', `@${username} is already taken. Try another one.`);
      // 8 random digits: a collision is astronomically rare, but it is handled anyway.
      if (idClaim.exists) return 'retry' as const;

      const now = Date.now();
      const record: UserRecord = {
        uid,
        role: input.role,
        email: account.email ?? null,
        emailVerified: account.emailVerified,
        provider: account.providerData[0]?.providerId ?? 'password',
        name,
        username,
        usernameDisplay: input.username.trim().replace(/^@+/, '').slice(0, 24),
        photoURL: account.photoURL ?? null,
        publicId,
        createdAt: now,
        lastActiveAt: now,
        onboarded: true,
        settings: DEFAULT_USER_SETTINGS,
        platform: client.platform,
        appVersion: client.appVersion,
      };
      const profile: PublicProfile = {
        uid,
        role: input.role,
        name,
        nameLower: name.toLowerCase(),
        username,
        usernameLower: username,
        photoURL: record.photoURL,
        publicId,
        createdAt: now,
        updatedAt: now,
      };
      tx.set(userRef, record);
      tx.set(profileRef, profile);
      tx.set(claimRef, { uid, role: input.role, publicId, createdAt: now });
      tx.set(idRef, { uid, createdAt: now });
      return record;
    });
    if (outcome !== 'retry') return outcome;
  }
  throw new ApiError(500, 'internal', 'Could not create your profile. Please try again.');
}

/** Changes the display name and / or photo in both the private record and the public profile. */
export async function updateProfile(uid: string, input: { name?: string; photoURL?: string | null }): Promise<UserRecord> {
  if (input.name !== undefined) {
    const problem = validateName(input.name);
    if (problem) throw badRequest(problem);
  }
  if (input.photoURL != null && !/^https:\/\/\S{1,2040}$/.test(input.photoURL)) throw badRequest('That profile photo link is not valid.');

  return adminDb.runTransaction(async (tx) => {
    const userRef = adminDb.doc(`users/${uid}`);
    const profileRef = adminDb.doc(`profiles/${uid}`);
    const [userSnap, profileSnap] = await Promise.all([tx.get(userRef), tx.get(profileRef)]);
    if (!userSnap.exists) throw notFound('Finish setting up your profile first.');

    const before = userSnap.data() as UserRecord;
    const after: UserRecord = {
      ...before,
      name: input.name === undefined ? before.name : cleanName(input.name),
      photoURL: input.photoURL === undefined ? before.photoURL : input.photoURL,
    };
    tx.set(userRef, after);
    tx.set(profileRef, {
      ...(profileSnap.data() ?? {}),
      uid,
      role: before.role,
      name: after.name,
      nameLower: after.name.toLowerCase(),
      username: before.username ?? '',
      usernameLower: before.username ?? '',
      photoURL: after.photoURL,
      publicId: before.publicId ?? '',
      createdAt: before.createdAt,
      updatedAt: Date.now(),
    });
    return after;
  });
}
