# QnSolv — Handoff

## Goal
QnSolv is a production web + Android exam platform (`com.qnsolv.app`, live at `https://qnsolv.vercel.app`, repo `https://github.com/Shishir-ip/QnSolv`).
- **Roles**: Teachers create exams (13 question types: MCQ/multi with images, true/false, short/long written with camera/gallery photo uploads, fill-in-blank, numeric, match, order, matrix, hotspot, passages with sub-questions), set timers/deadlines/leaderboards/passwords, assign students or share deep links, grade written work, manage rosters/question bank, and view analytics. Students take timed exams, get instant/graded results, history, and leaderboards. Owner gets an `/admin` dashboard (verified `ADMIN_EMAIL` only).
- **Requirements**: Black-and-white theme with light/dark mode (minimal semantic color for marks/verdicts), smooth animations, responsive phone/tablet/PC, persistent login (email/password + one-tap Google on web & Android), animated taken-username onboarding, backend-only image hosting (`freeimage.host`, JPG/PNG/BMP/GIF/WebP validation), strict anti-cheat/answer secrecy, in-app update prompt with download progress bar + Android installer, About page with GitHub/project links, zero secrets in git.

## Done (through v1.2.4)
- **Frontend (`src/`)**: Complete React 19 + Vite 8 + Tailwind 4 + Motion 15 SPA — landing page with live demo, auth + Google one-tap + onboarding, teacher wizard builder/list/share/grading/review/leaderboard/bank/students/analytics, student home/entry/list+single-view runner/results/history/leaderboard/join, notifications, profile, settings, privacy, about, download, 404, and full `/admin` suite (`AdminPage`, `AdminUsersPage`, `AdminUserDetailPage`, `AdminExamsPage`, `AdminBroadcastPage`, `AdminLogPage`).
- **Serverless API (`api/`)**: Single Vercel entry `api/handler.ts` dispatching `api/_routes/**` (account onboard/profile/delete, exams publish/sync/assign/unassign/password/exception/remind/finalize/delete, link join, attempts start/finish, grading review, students add/remove, image upload proxy `freeimage.host`, releases latest, admin stats/users/exams/broadcast/log, config, me).
- **Security & Rules (`firestore.rules`, `firestore.indexes.json`)**: Deny-by-default; answer keys isolated in `exams/{id}/meta/answerKey` and released only by policy; server-owned identity & trusted writes; time-bound student answer updates. Rules suite (`scripts/rules-test.ts`) previously verified 114/114 checks.
- **Android (`android/`, `capacitor.config.ts`, `scripts/build-apk.ts`)**: Capacitor 9 Android app (`versionCode 16`, `versionName "1.2.4"`), native `AppUpdaterPlugin.java` (download progress + APK install intent), native Google auth, signed release APKs built up through `release/QnSolv-v1.2.4.apk` and published on GitHub Releases (`v1.2.4`).
- **SEO & Prerender (`scripts/prerender.ts`, `prerendered/`, `public/`)**: Prerendered public HTML snapshots, `sitemap.xml`, `robots.txt`, `og-image.png`, PNG icons, `firebase-messaging-sw.js`, IndexNow key.
- **Tests (`e2e/`)**: Playwright E2E specs (`landing`, `exam-flow`, `wizard`, `runner-views`, `attachments`, `admin`, `guards`, `pages`, `prod`).

## Current State (verified against repo)
- **Working**: `git status` is clean on `main` (synced with `origin/main`, commit `320473c`). `npm run typecheck` passes with **0 errors**. Production site (`https://qnsolv.vercel.app`) and GitHub Release `v1.2.4` are live; no `TODO`/`FIXME` markers remain.
- **Gaps / Watch-outs**:
  - `android/app/src/main/AndroidManifest.xml:34` has `android:autoVerify="false"` and there is no `public/.well-known/assetlinks.json` yet (HTTPS App Links won't auto-verify without it).
  - Firebase CLI is not logged in (`firebase login` required before running `npm run deploy` for rules/indexes).
  - Local git tags end at `v1.1.2` (GitHub Releases are at `v1.2.4`; run `git fetch --tags` if needed).
  - No automated CI workflow yet; `e2e/` and `npm run rules:test` should be re-run after any functional change.

## Next Steps (in order)
1. **Run verification baseline**: execute `npm run typecheck`, `npm run build`, `npm run rules:test` (emulators), and `npm run test:e2e` to confirm everything passes locally before making changes.
2. **Verify Android App Links (if desired)**: generate `public/.well-known/assetlinks.json` using the SHA-256 fingerprint of `~/.qnsolv/release.jks`, add a `vercel.json` rewrite/header for `/.well-known/assetlinks.json`, and set `android:autoVerify="true"` in `AndroidManifest.xml` for the `qnsolv.vercel.app` `/e/` intent filter.
3. **Sync local git tags & Firebase auth**: `git fetch --tags`, and run `firebase login` (ask the user for the auth code/confirmation if needed) so rules/indexes can be deployed cleanly.
4. **Implement whatever feature/fix the user requests next**: follow existing conventions (strict TS, black-and-white theme, server-owned writes, single-router `api/_routes/**`, update `package.json` + `android/app/build.gradle` `versionCode`/`versionName` when cutting a new APK release).
5. **Release checklist (when shipping a new version)**: bump version in `package.json` & `android/app/build.gradle` → `npm run build` → `npm run android:apk` → `gh release create vX.Y.Z release/QnSolv-vX.Y.Z.apk` → `vercel --prod` → verify `/api/config`, `/api/releases/latest`, and `/download`.

## Key Facts
- **Stack**: Vite 8.4, React 19.3, TS 5.9 (`strict`, `verbatimModuleSyntax`, `noUnusedLocals/Parameters`), Tailwind 4.3, `motion` 15, `firebase` 12.19, `firebase-admin` 14.6, `capacitor` 9.2, `@capacitor-firebase/authentication` 8.7, `zod` 4, `zustand` 5, Playwright.
- **Commands**: `npm run dev` (web + local API on `:8788`), `npm run emulators` (Firestore `:8210`, Auth `:9098`), `npm run typecheck`, `npm run build`, `npm run rules:test`, `npm run test:e2e`, `npm run test:e2e:prod`, `npm run android:sync`, `npm run android:apk`.
- **Credentials & Config Locations (paths only — never commit secrets)**:
  - Local env files (gitignored): `.env` (dev/emulators), `.env.local` (Vercel pull), `.env.production` (public `VITE_*` prod values).
  - Server secrets live in Vercel Project Settings (`prj_DMBhgAFqhh9NZj4bTcmuvUwlutVh`): `FIREBASE_SERVICE_ACCOUNT_B64`, `FREEIMAGE_HOST_KEY`, `ADMIN_EMAIL`, `GITHUB_REPO`, `GITHUB_TOKEN`, `APP_URL`, `VITE_FIREBASE_*`.
  - Android signing keystore (outside repo): `~/.qnsolv/release.jks` and `~/.qnsolv/keystore.properties`.
  - Gitignored Firebase Android config: `android/app/google-services.json`.
- **Architecture Decisions**:
  - Identity (`users`/`profiles`/`usernames`/`ids`) is server-created via `/api/account/onboard` & `/api/account/profile` because Firestore rules cannot cross-check documents created inside the same client batch.
  - Single Vercel function (`api/handler.ts`) avoids Vercel Hobby's 12-function limit.
  - Auth domain is `qnsolv.vercel.app` via `/__/auth/*` proxy so Google OAuth consent shows the QnSolv domain.
- **Environment Gotchas**:
  - Windows Hyper-V reserves ports 3001–3800 & 7905–8604 (`EACCES`) — keep emulators on `8210`/`9098`, Vite on `5173`, dev API on `8788`.
  - Java/Android paths: JDK 21 at `D:\Android Studio\jbr` (JDK 23 at `C:\Program Files\Java\jdk-23`); Android SDK at `D:\Android\SDK` (`android/local.properties` points there).
  - GitHub CLI binary: `/c/Users/SHISHIR/tools/gh/bin/gh.exe` (account `Shishir-ip`). Vercel CLI logged in as `githubaccshishir`.
  - Firestore batched rule checks cap at 20 `get()` calls → client chunks writes at 10 (`RULES_BATCH = 10`).
  - Every student submission update must include `lastSavedAt` (number) to pass `firestore.rules`.
  - `lucide-react` 1.x has no `Github` icon → use `GithubIcon` in `src/components/brand/BrandIcons.tsx`.
