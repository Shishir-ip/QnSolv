import { connectAuthEmulator, getAuth, setPersistence, browserLocalPersistence } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore';
import { initializeApp, type FirebaseOptions } from 'firebase/app';
import { env, firebaseConfigured } from './env';

// A placeholder keeps every export non-null; App.tsx shows a setup screen when the real config is missing.
const options: FirebaseOptions = firebaseConfigured
  ? env.firebase
  : { apiKey: 'missing-config', projectId: 'qnsolv-unconfigured', appId: '1:0:web:missing', authDomain: 'invalid' };

export const app = initializeApp(options);
export const auth = getAuth(app);
export const db = getFirestore(app);

// Sessions survive app restarts and browser updates — users stay signed in until they log out.
void setPersistence(auth, browserLocalPersistence);

if (env.useEmulators) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9098', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8210);
}

/** Lazy on purpose: Web Push is optional and unsupported in many WebViews. */
export async function getPushMessaging() {
  if (env.useEmulators || !env.vapidKey) return null;
  try {
    const { isSupported, getMessaging } = await import('firebase/messaging');
    if (!(await isSupported())) return null;
    return getMessaging(app);
  } catch {
    return null;
  }
}
