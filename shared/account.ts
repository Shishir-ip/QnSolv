import { LIMITS } from './constants.js';
import type { UserSettings } from './types.js';

export const DEFAULT_USER_SETTINGS: UserSettings = {
  theme: 'system',
  pushNotifications: true,
  haptics: true,
  reduceMotion: false,
};

/** Lowercase letters, digits and underscores. Must start with a letter. */
export const USERNAME_PATTERN = /^[a-z][a-z0-9_]{3,23}$/;
/** Reserved names nobody can claim (they would collide with routes or impersonate the product). */
export const RESERVED_USERNAMES = new Set([
  'admin',
  'qnsolv',
  'support',
  'help',
  'system',
  'staff',
  'moderator',
  'teacher',
  'student',
  'root',
  'official',
  'announce',
  'announcement',
  'team',
  'security',
  'noreply',
]);

/** Cleans user input into the canonical username form (no "@", lowercase, trimmed). */
export function normalizeUsername(input: string): string {
  return input.trim().replace(/^@+/, '').toLowerCase().replace(/\s+/g, '');
}

/** Returns an error message, or null when the username is well-formed. */
export function validateUsername(input: string): string | null {
  const username = normalizeUsername(input);
  if (username.length < LIMITS.usernameMinLength) return `At least ${LIMITS.usernameMinLength} characters`;
  if (username.length > LIMITS.usernameMaxLength) return `At most ${LIMITS.usernameMaxLength} characters`;
  if (!USERNAME_PATTERN.test(username)) {
    return 'Letters, numbers and _ only. Must start with a letter';
  }
  if (RESERVED_USERNAMES.has(username)) return 'This username is reserved';
  return null;
}

/** Unchecked variants offered when the wanted username is already taken. */
export function usernameSuggestions(input: string, count = 4): string[] {
  const base = normalizeUsername(input).replace(/[^a-z0-9_]/g, '').slice(0, 20) || 'user';
  const out = new Set<string>();
  const suffixes = ['', '_hq', '_01', '_x'];
  let n = 10 + Math.floor(Math.random() * 80);
  for (const suffix of suffixes) {
    out.add(`${base}${suffix}${suffix ? '' : n}`.slice(0, LIMITS.usernameMaxLength));
  }
  while (out.size < count) {
    n = 100 + Math.floor(Math.random() * 899);
    out.add(`${base}_${n}`.slice(0, LIMITS.usernameMaxLength));
  }
  return [...out].filter((u) => USERNAME_PATTERN.test(u)).slice(0, count);
}

/** Collapses whitespace and trims. Keeps the user's own letter case. */
export function cleanName(input: string): string {
  return input.replace(/\s+/g, ' ').trim().slice(0, LIMITS.nameMaxLength);
}

export function validateName(input: string): string | null {
  const name = cleanName(input);
  if (name.length < LIMITS.nameMinLength) return 'Please enter your full name';
  if (!/^[\p{L}][\p{L}\p{M}\p{N} .'-]*$/u.test(name)) return 'Only letters, numbers, spaces, . \' and - are allowed';
  return null;
}

/** A short, human-friendly public id such as "48291370" used by teachers to find a student. */
export function newPublicId(): string {
  const digits = '0123456789';
  let out = '';
  const bytes = new Uint8Array(8);
  globalThis.crypto.getRandomValues(bytes);
  for (let i = 0; i < 8; i++) {
    const d = bytes[i]! % 10;
    out += i === 0 && d === 0 ? String(1 + (bytes[i]! % 9)) : digits[d];
  }
  return out;
}

export function validateEmail(email: string): string | null {
  const value = email.trim().toLowerCase();
  if (!value) return 'Email is required';
  if (value.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) return 'Enter a valid email address';
  return null;
}

export function validatePassword(password: string): string | null {
  if (password.length < LIMITS.passwordMinLength) return `Use at least ${LIMITS.passwordMinLength} characters`;
  return null;
}

/** Turns a Firebase Auth error code into a friendly sentence. */
export function authErrorMessage(code: string | undefined, fallback = 'Something went wrong. Please try again.'): string {
  switch (code) {
    case 'auth/invalid-email':
      return 'Enter a valid email address';
    case 'auth/user-disabled':
      return 'This account has been disabled';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
    case 'auth/invalid-login-credentials':
      return 'Incorrect email or password';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists';
    case 'auth/weak-password':
      return 'Choose a stronger password (at least 8 characters)';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again';
    case 'auth/network-request-failed':
      return 'No internet connection';
    case 'auth/popup-closed-by-user':
      return 'Sign-in window was closed';
    case 'auth/cancelled-popup-request':
      return 'Sign-in was cancelled';
    case 'auth/popup-blocked':
      return 'Allow pop-ups for this site to sign in with Google';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorised for sign-in';
    case 'auth/operation-not-allowed':
      return 'This sign-in method is not enabled';
    case 'auth/requires-recent-login':
      return 'Please sign in again to continue';
    case 'auth/user-cancelled':
      return 'Sign-in was cancelled';
    case 'auth/invalid-verification-code':
    case 'auth/invalid-action-code':
      return 'This link is invalid or has expired. Request a new one';
    case 'auth/expired-action-code':
      return 'This link has expired. Request a new one';
    case 'auth/quota-exceeded':
      return 'Service is temporarily busy. Please try again later';
    default:
      return fallback;
  }
}
