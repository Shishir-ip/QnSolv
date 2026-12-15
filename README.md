# QnSolv — Questions, solved.

Teachers create and share timed exams; students solve them on the web or on Android. Auto-grading, leaderboards, analytics and a full result review — in a clean black-and-white interface.

## Features

- **Exam builder** — 12 question types (multiple choice, multiple answers, true/false, short answer, fill in the blanks, numeric, essay, photo submission, matching, ordering, grid/matrix, mark-on-image) plus passage-based question sets. Per-question marks, negative marking, shuffling, random subsets, attempt limits, open/deadline windows and optional exam passwords.
- **Sharing** — public join links, QR codes, direct student assignment and password-protected access.
- **Exam runner** — server-authoritative timer, autosave with offline resilience, question palette, flags, integrity pledge and visibility tracking.
- **Grading & results** — instant auto-grading, manual review for written work, per-question answer review once the teacher releases answers.
- **Leaderboards & analytics** — best-attempt ranking, score distributions, per-exam trends and CSV export.
- **Notifications** — in-app inbox plus Web Push / FCM on supported devices.
- **Apps** — installable PWA and a signed Android APK with an in-app updater (download progress + one-tap install).
- **Comfort** — dark/light/system theme, reduced motion, haptics, full keyboard navigation.

## Tech stack

React 19 · TypeScript · Vite · Tailwind CSS 4 · Zustand · Firebase (Auth, Firestore, Cloud Messaging) · Vercel serverless API (Node) · Capacitor 9 (Android) · Playwright (E2E).

## Local development

```bash
npm install
cp .env.example .env        # fill in your Firebase web config (or use emulators, below)
npm run emulators           # Firebase Auth + Firestore emulators (demo project, no credentials)
npm run dev                 # web on http://localhost:5173 + local API on :8788
```

For a zero-credential local setup, point `.env` at the emulators (`VITE_USE_EMULATORS=true`, `FIRESTORE_EMULATOR_HOST=127.0.0.1:8210`, `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9098`, `GCLOUD_PROJECT=demo-qnsolv`). Any email can sign up on the emulators.

### Checks

```bash
npm run typecheck           # strict TS across app + API
npm run build               # production bundle
npm run rules:test          # 114 Firestore security-rule checks on the emulator
npm run test:e2e            # Playwright: teacher + student flows, zero console errors
```

## Security model

- **Deny-by-default Firestore rules.** Clients never write trusted state: attempts, grading, access grants, notifications and identity are written only by the server (Admin SDK).
- **Answer keys live in one protected document per exam** and are readable by students only when the teacher's release policy allows it. Question documents can never contain answers (enforced by rules).
- **Students write answers only while the server-side clock says the attempt is open**, and only to answer fields.
- Secrets (service account, image-host key) stay server-side; the browser bundle contains only public Firebase identifiers. Security headers and a strict CSP are set in `vercel.json`.

## Environment variables

See `.env.example`. Client (`VITE_*`): Firebase web config, optional VAPID key, `VITE_APP_URL`, `VITE_API_BASE`. Server-only: `FIREBASE_SERVICE_ACCOUNT_B64`, `FREEIMAGE_HOST_KEY`, `ADMIN_EMAIL`, `GITHUB_REPO`, optional `GITHUB_TOKEN` (release-feed rate limits). Never commit `.env` or any key material.

## Android build

1. Create a release keystore **outside the repo** at `~/.qnsolv/release.jks` and `~/.qnsolv/keystore.properties` (`storeFile`, `storePassword`, `keyAlias`, `keyPassword`). Optionally override the path with `QNSOLV_KEYSTORE_PROPS`.
2. `npm run android:apk` — builds the web bundle, syncs Capacitor and produces a signed `release/QnSolv-v<version>.apk`. Without a keystore it builds unsigned; `-- --debug` builds a debug APK.
3. Push notifications additionally require `android/app/google-services.json` from your Firebase project (git-ignored).

## Download

The latest signed Android APK is attached to the [latest GitHub release](https://github.com/Shishir-ip/QnSolv/releases/latest). The web app is installable as a PWA from the browser menu, and the in-app updater (Settings → About) downloads and installs new versions directly.

## License

All rights reserved.