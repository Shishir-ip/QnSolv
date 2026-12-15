/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_FIREBASE_API_KEY: string;
  readonly VITE_FIREBASE_AUTH_DOMAIN: string;
  readonly VITE_FIREBASE_PROJECT_ID: string;
  readonly VITE_FIREBASE_STORAGE_BUCKET: string;
  readonly VITE_FIREBASE_MESSAGING_SENDER_ID: string;
  readonly VITE_FIREBASE_APP_ID: string;
  readonly VITE_FIREBASE_VAPID_KEY?: string;
  readonly VITE_APP_URL?: string;
  /** Absolute base of the serverless API. Falls back to the current origin (web). */
  readonly VITE_API_BASE?: string;
  /** "1" connects the browser SDKs to the local Firebase Emulator Suite. */
  readonly VITE_USE_EMULATORS?: string;
  readonly VITE_APP_VERSION?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** App version injected from package.json by vite.config.ts. */
declare const __APP_VERSION__: string;
