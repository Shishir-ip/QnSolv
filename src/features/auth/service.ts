import {
  GoogleAuthProvider,
  applyActionCode,
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  verifyPasswordResetCode,
  type User,
} from 'firebase/auth';
import { auth } from '@/firebase';
import { isNative } from '@/platform';

/**
 * Google one-tap sign-in. On Android this opens the system account chooser
 * (Credential Manager) and lists every Google account on the phone; in the
 * browser it opens Google's standard pop-up.
 */
export async function signInWithGoogle(): Promise<User> {
  if (isNative) {
    const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
    const isCancel = (err: unknown) => (err as { message?: string })?.message === 'cancel';
    const detail = (err: unknown) => {
      const e = err as { message?: string; code?: string };
      return [e?.code, e?.message].filter(Boolean).join(' — ') || 'Unknown error';
    };
    let idToken: string | null | undefined;
    try {
      const result = await FirebaseAuthentication.signInWithGoogle();
      idToken = result.credential?.idToken;
    } catch (err) {
      if (isCancel(err)) throw new DOMException('Sign-in cancelled', 'AbortError');
      // Credential Manager can fail on some devices/Play-services versions; retry with the
      // classic Google account chooser, which is more widely compatible.
      try {
        const result = await FirebaseAuthentication.signInWithGoogle({ useCredentialManager: false });
        idToken = result.credential?.idToken;
      } catch (fallbackErr) {
        if (isCancel(fallbackErr)) throw new DOMException('Sign-in cancelled', 'AbortError');
        throw new Error(`Google sign-in failed: ${detail(fallbackErr)}`);
      }
    }
    if (!idToken) throw new Error('Google did not return an account. Please try again.');
    return (await signInWithCredential(auth, GoogleAuthProvider.credential(idToken, null))).user;
  }

  const provider = new GoogleAuthProvider();
  provider.addScope('email');
  provider.addScope('profile');
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    return (await signInWithPopup(auth, provider)).user;
  } catch (err) {
    const code = (err as { code?: string })?.code;
    // Pop-ups can be blocked; fall back to a full-page redirect, which returns to this app.
    if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
      await signInWithRedirect(auth, provider);
      return new Promise<User>(() => {
        // The page navigates away; onAuthStateChanged picks the session up after the redirect.
      });
    }
    throw err;
  }
}

export async function signUpWithEmail(email: string, password: string): Promise<User> {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  // Verification is not blocking — many students use school accounts with restricted mail.
  sendEmailVerification(cred.user).catch(() => {});
  return cred.user;
}

export async function signInWithEmail(email: string, password: string): Promise<User> {
  return (await signInWithEmailAndPassword(auth, email.trim(), password)).user;
}

export async function requestPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function validateResetCode(code: string): Promise<string> {
  return verifyPasswordResetCode(auth, code);
}

export async function completePasswordReset(code: string, newPassword: string): Promise<void> {
  await confirmPasswordReset(auth, code, newPassword);
}

export async function confirmEmailVerification(code: string): Promise<void> {
  await applyActionCode(auth, code);
}

export async function resendVerification(user: User): Promise<void> {
  await sendEmailVerification(user);
}

/** True when the user only has a password account (so must type it to confirm sensitive actions). */
export function hasPasswordProvider(user: User | null): boolean {
  return !!user?.providerData.some((p) => p.providerId === 'password');
}

export async function reauthenticateWithPassword(user: User, email: string, password: string): Promise<void> {
  const { EmailAuthProvider } = await import('firebase/auth');
  const credential = EmailAuthProvider.credential(email, password);
  const { reauthenticateWithCredential } = await import('firebase/auth');
  await reauthenticateWithCredential(user, credential);
}
