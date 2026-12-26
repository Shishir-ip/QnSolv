import type { ApiRequest } from './types.js';
import { ApiError, header } from './http.js';
import { adminAuth, adminDb } from './firebase.js';
import type { Role, UserRecord } from '../../shared/types.js';

export interface AuthedUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  /** Seconds since epoch of the most recent sign-in — used for sensitive actions. */
  authTime: number;
  role: Role | null;
  onboarded: boolean;
  name: string;
  username: string | null;
  publicId: string | null;
  photoURL: string | null;
  isAdmin: boolean;
  /** True for Firebase anonymous sessions (guests taking a public exam). */
  anonymous: boolean;
  /** The private record as stored, or null before onboarding. */
  record: UserRecord | null;
}

/**
 * Verifies the Firebase ID token and loads the caller's profile.
 * Every protected endpoint starts with this — the client never tells us who it is.
 */
export async function authenticate(req: ApiRequest): Promise<AuthedUser> {
  const value = header(req, 'authorization');
  const token = typeof value === 'string' && value.toLowerCase().startsWith('bearer ') ? value.slice(7).trim() : '';
  if (!token) throw new ApiError(401, 'unauthenticated', 'Please sign in again.');

  let decoded;
  try {
    // checkRevoked = true: sessions ended by "sign out everywhere" are rejected at once.
    decoded = await adminAuth.verifyIdToken(token, true);
  } catch {
    throw new ApiError(401, 'unauthenticated', 'Your session is no longer valid. Please sign in again.');
  }

  const snap = await adminDb.doc(`users/${decoded.uid}`).get();
  const data = snap.data() ?? {};
  const email = typeof decoded.email === 'string' ? decoded.email : null;
  const adminEmail = (process.env.ADMIN_EMAIL ?? '').trim().toLowerCase();

  // Banned accounts are rejected at once — the Firestore rules also block their reads
  // and writes via the `banned` custom claim once the ID token refreshes.
  if (data.banned === true) {
    throw new ApiError(403, 'banned', 'This account has been suspended. Contact the site owner if you think this is a mistake.');
  }

  return {
    uid: decoded.uid,
    email,
    emailVerified: decoded.email_verified === true,
    authTime: decoded.auth_time ?? 0,
    role: (data.role === 'teacher' || data.role === 'student' ? data.role : null),
    onboarded: data.onboarded === true,
    name: typeof data.name === 'string' ? data.name : '',
    username: typeof data.username === 'string' ? data.username : null,
    publicId: typeof data.publicId === 'string' ? data.publicId : null,
    photoURL: typeof data.photoURL === 'string' ? data.photoURL : null,
    // Ownership is proved by a verified sign-in to the configured address; a password account
    // must click the verification link before it counts, so nobody can claim it by typing it in.
    isAdmin: adminEmail.length > 0 && email !== null && email.toLowerCase() === adminEmail && decoded.email_verified === true,
    anonymous: decoded.firebase?.sign_in_provider === 'anonymous',
    record: snap.exists ? (snap.data() as UserRecord) : null,
  };
}

export function requireOnboarded(user: AuthedUser): AuthedUser {
  if (!user.onboarded || !user.role) throw new ApiError(403, 'onboarding_required', 'Finish setting up your profile first.');
  return user;
}

export function requireTeacher(user: AuthedUser): AuthedUser {
  requireOnboarded(user);
  if (user.role !== 'teacher') throw new ApiError(403, 'not_a_teacher', 'Only teacher accounts can do that.');
  return user;
}

export function requireStudent(user: AuthedUser): AuthedUser {
  requireOnboarded(user);
  if (user.role !== 'student') throw new ApiError(403, 'not_a_student', 'Only student accounts can do that.');
  return user;
}

/** A guest session: Firebase anonymous auth, no profile. Only public-exam routes accept it. */
export function requireGuest(user: AuthedUser): AuthedUser {
  if (!user.anonymous) throw new ApiError(403, 'not_a_guest', 'This endpoint is for guests without an account.');
  return user;
}

/** Exam taking is open to onboarded students and to anonymous guests with a guest access grant. */
export function requireStudentOrGuest(user: AuthedUser): AuthedUser {
  return user.anonymous ? user : requireStudent(user);
}

export function requireAdmin(user: AuthedUser): AuthedUser {
  requireOnboarded(user);
  if (!user.isAdmin) throw new ApiError(403, 'not_admin', 'You are not allowed to view this.');
  return user;
}
