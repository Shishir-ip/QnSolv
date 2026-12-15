const e = import.meta.env;

export const env = {
  firebase: {
    apiKey: e.VITE_FIREBASE_API_KEY ?? '',
    authDomain: e.VITE_FIREBASE_AUTH_DOMAIN ?? '',
    projectId: e.VITE_FIREBASE_PROJECT_ID ?? '',
    storageBucket: e.VITE_FIREBASE_STORAGE_BUCKET ?? '',
    messagingSenderId: e.VITE_FIREBASE_MESSAGING_SENDER_ID ?? '',
    appId: e.VITE_FIREBASE_APP_ID ?? '',
  },
  vapidKey: e.VITE_FIREBASE_VAPID_KEY || undefined,
  useEmulators: e.VITE_USE_EMULATORS === '1',
};

export const firebaseConfigured = Boolean(env.firebase.apiKey && env.firebase.projectId && env.firebase.appId);
