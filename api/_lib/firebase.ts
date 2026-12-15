import { generateKeyPairSync } from 'node:crypto';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';

/**
 * Throwaway RSA key for emulator mode only, generated at runtime so no key material
 * ever lives in the repo. The Admin SDK parses the key eagerly, so the placeholder
 * must be a well-formed PEM; the emulator never verifies signatures against it.
 */
function emulatorPrivateKey(): string {
  const { privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  return privateKey;
}

/**
 * Initialises the Admin SDK exactly once per cold start.
 *
 * Credentials come from FIREBASE_SERVICE_ACCOUNT_B64 (base64 of the service-account JSON).
 * With the emulators running a placeholder is enough because nothing is verified remotely.
 */
function credential(): ReturnType<typeof cert> {
  const usingEmulators = !!process.env.FIRESTORE_EMULATOR_HOST;
  const raw = (process.env.FIREBASE_SERVICE_ACCOUNT_B64 ?? process.env.FIREBASE_SERVICE_ACCOUNT ?? '').trim();
  if (!raw) {
    if (usingEmulators) {
      return cert({ projectId: 'demo-qnsolv', clientEmail: 'demo@demo-qnsolv.iam.gserviceaccount.com', privateKey: emulatorPrivateKey() });
    }
    throw new Error('FIREBASE_SERVICE_ACCOUNT_B64 is not configured.');
  }
  try {
    const json = raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
    return cert(JSON.parse(json));
  } catch {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_B64 is not valid.');
  }
}

const existing = getApps()[0];
export const adminApp = existing ?? initializeApp({ credential: credential() });
export const adminDb = getFirestore(adminApp);
export const adminAuth = getAuth(adminApp);
export const adminMessaging = getMessaging(adminApp);

export const PROJECT_ID = process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT || adminApp.options.projectId || 'qnsolv';
