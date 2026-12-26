import { onAuthStateChanged, signInAnonymously, signOut as fbSignOut, type User } from 'firebase/auth';
import { onSnapshot, updateDoc } from 'firebase/firestore';
import { create } from 'zustand';
import type { UserRecord, UserSettings, Role } from '@shared/types';
import { auth } from '../firebase';
import { ref } from '../data/paths';
import { completeOnboarding, updateProfile } from '../data/onboarding';
import { platformName, APP_VERSION } from '../platform';

export type AuthStatus = 'loading' | 'signedOut' | 'needsOnboarding' | 'ready' | 'guest' | 'error';

export interface OnboardingInput {
  role: Role;
  name: string;
  username: string;
}

interface AuthState {
  user: User | null;
  record: UserRecord | null;
  status: AuthStatus;
  error: string | null;
  init: () => void;
  signOut: () => Promise<void>;
  /** Signs in anonymously so a visitor can take a public exam without an account. */
  signInAsGuest: () => Promise<void>;
  completeProfile: (input: OnboardingInput) => Promise<void>;
  patchSettings: (patch: Partial<UserSettings>) => Promise<void>;
  /** Edits the name / photo. Identity is server-owned, so this goes through the API. */
  updateProfile: (patch: { name?: string; photoURL?: string | null }) => Promise<void>;
  /** Mirrors the verified flag locally; the server persists it on the next /api/me call. */
  markEmailVerified: () => void;
}

let booted = false;
let unsubscribeUser: (() => void) | null = null;
let lastActivityTouch = 0;

/** Keeps `lastActiveAt` fresh without spamming writes (at most every 5 minutes). */
function touchActivity(uid: string, force = false) {
  const now = Date.now();
  if (!force && now - lastActivityTouch < 5 * 60_000) return;
  lastActivityTouch = now;
  updateDoc(ref.user(uid), { lastActiveAt: now, appVersion: APP_VERSION, platform: platformName }).catch(() => {
    // purely analytical — ignore failures
  });
}

export const useAuth = create<AuthState>((set, get) => ({
  user: null,
  record: null,
  status: 'loading',
  error: null,

  init: () => {
    if (booted) return;
    booted = true;

    onAuthStateChanged(auth, (user) => {
      unsubscribeUser?.();
      unsubscribeUser = null;
      if (!user) {
        set({ user: null, record: null, status: 'signedOut', error: null });
        return;
      }
      // Anonymous guests have no profile document; they only take public exams.
      if (user.isAnonymous) {
        set({ user, record: null, status: 'guest', error: null });
        return;
      }
      set({ user, status: 'loading', error: null });
      unsubscribeUser = onSnapshot(
        ref.user(user.uid),
        (snap) => {
          if (!snap.exists()) {
            set({ record: null, status: 'needsOnboarding' });
            return;
          }
          const record = snap.data() as UserRecord;
          set({ record, status: record.onboarded ? 'ready' : 'needsOnboarding' });
          // Only touch activity once the record exists — writing to a missing doc
          // during onboarding aborts the first Firestore channel and stalls lookups.
          if (record.onboarded) touchActivity(user.uid);
        },
        (err) => {
          console.error('profile snapshot failed', err);
          set({ status: 'error', error: 'Your profile could not be loaded. Please sign in again.' });
        },
      );
    });

    // Refresh activity when the app comes back to the foreground.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        const uid = get().user?.uid;
        if (uid && get().status === 'ready') touchActivity(uid);
      }
    });
    window.setInterval(() => {
      const uid = get().user?.uid;
      if (uid && get().status === 'ready' && document.visibilityState === 'visible') touchActivity(uid);
    }, 5 * 60_000);
  },

  signOut: async () => {
    unsubscribeUser?.();
    unsubscribeUser = null;
    await fbSignOut(auth);
  },

  signInAsGuest: async () => {
    await signInAnonymously(auth);
  },

  completeProfile: async (input) => {
    const { user } = get();
    if (!user) throw new Error('You are signed out. Please sign in again.');
    const record = await completeOnboarding({ role: input.role, name: input.name, username: input.username });
    set({ record, status: 'ready' });
  },

  patchSettings: async (patch) => {
    const { user, record } = get();
    if (!user || !record) return;
    const settings = { ...record.settings, ...patch };
    await updateDoc(ref.user(user.uid), { settings });
    set({ record: { ...record, settings } });
  },

  updateProfile: async (patch) => {
    const { user, record } = get();
    if (!user || !record) return;
    const next = await updateProfile(patch);
    set({ record: next });
  },

  markEmailVerified: () => {
    const { record } = get();
    if (record) set({ record: { ...record, emailVerified: true } });
  },
}));

/** Convenience selectors. */
export const selectIsTeacher = (s: AuthState) => s.record?.role === 'teacher';
