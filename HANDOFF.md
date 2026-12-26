# QnSolv — Handoff

## Goal
QnSolv is a production web + Android exam platform (`com.qnsolv.app`, live at `https://qnsolv.vercel.app`, repo `https://github.com/Shishir-ip/QnSolv`).
- **Roles**: Teachers create exams & surveys (13 question types: MCQ/multi with images, true/false, short/long written with camera/gallery photo uploads, fill-in-blank, numeric, match, order, matrix, hotspot, passages with sub-questions), set timers/deadlines/leaderboards/passwords, assign students or share deep links + fullscreen QR, grade written work (explicit Correct/Half/Wrong), manage rosters (single add + bulk CSV/paste import)/question bank, generate questions with AI, and view analytics. Students (logged-in or **guests without an account**) take timed exams/surveys, get instant/graded results, pass certificates, history, and leaderboards. Owner gets a dedicated `/admin` console (verified `ADMIN_EMAIL` only): users/moderation (ban/unban/delete), exams, announcements, activity log, storage providers.
- **Requirements**: Black-and-white theme with light/dark mode (minimal semantic color for marks/verdicts), smooth animations, responsive phone/tablet/PC, persistent login (email/password + one-tap Google on web & Android), animated taken-username onboarding, strict anti-cheat/answer secrecy, in-app update prompt with download progress + Android installer, zero secrets in git.

## Done (through v1.4.0 — current release)
- **Frontend (`src/`)**: Complete React 19 + Vite 8 + Tailwind 4 + Motion 15 SPA — premium landing page with interactive live exam demo, auth + Google one-tap + onboarding, teacher wizard builder (Details→Questions→Settings→Preview with red-alert gating)/list/share (QR + fullscreen)/grading/review/leaderboard/bank/students (+bulk import)/analytics, **AI Studio** (`src/features/teacher/ai/`), student home/entry/list+single-view runner (high-contrast answered palette)/results (+certificate)/history/leaderboard/join, **guest join flow** (name + optional class/ID, password support) + guest leaderboard, notifications, profile, settings (web: About & links card; app: haptics + updater), privacy, about, download, 404, and full `/admin` suite (Overview, Users, UserDetail, Exams, Broadcast, Log, **Storage**).
- **Serverless API (`api/`)**: Single Vercel entry `api/handler.ts` dispatching `api/_routes/**` — account onboard/profile/delete, exams publish/sync/assign/unassign/password/exception/remind/finalize/delete, link join/**guest-join/info**, attempts start/finish (guest-aware), grading review, students add/remove, image upload proxy (`freeimage.host`), **media prepare/finalize** (S3 presigned), **ai providers/models/chat**, releases latest, admin stats/users/exams/broadcast/log/**storage**, config, me.
- **AI Question Studio (v1.4.0)**: Unlimited switchable providers per teacher (Gemini/Grok/OpenRouter presets + any OpenAI-compatible custom base URL), model slugs (manual entry + auto-fetch available models), ChatGPT-style chat with PDF/image attachments, prompt templates, advanced options (difficulty/marks/type mix), schema-validated question drafts with one-click add to builder. Keys stored server-side only (`users/{uid}/aiProviders/*`, rules deny client reads), masked in UI.
  - **File handling — NO persistent storage**: PDFs are parsed **entirely in the browser** (`src/lib/pdfText.ts`, pdfjs-dist; ≤10 MB file, text capped ~60k chars) and the extracted text is appended to the prompt. Images are read in-browser as base64 data URLs (≤4 MB) and sent inline to the vision model. Files go transiently through `/api/ai/chat` to the teacher's chosen provider — **nothing is uploaded to Firebase, B2/R2, or any storage**; they live only in browser memory for the session. Scanned PDFs without a text layer warn the user to attach a photo + use a vision model instead.
- **Media storage (v1.4.0)**: Audio/video in questions via **S3-compatible buckets (Backblaze B2 / Cloudflare R2)**, admin-managed in Admin → Storage (multiple providers, enable/disable). SigV4 signing implemented in-house (`api/_lib/s3.ts`, verified against AWS official test vectors); presigned browser-direct PUT uploads with progress; inline playback in runner/review; CSP allows B2/R2 hosts. *gofile was tested and rejected: free tier has no auth-free playback URL.* Answer/avatar **images** still use the `freeimage.host` proxy (unchanged).
- **Guest exams & surveys (v1.4.0)**: Teacher toggles "open to guests" (+ optional password, configurable guest fields). Firebase **anonymous auth** (enabled in production) + server-side access grant; guests enter name + optional class/ID, take the exam/survey, see result + guest leaderboard. Surveys (`kind: 'survey'`) skip answer keys, grade as completion (no pass/fail), and get response-analytics results view (`SurveyResults.tsx`).
- **Anti-cheat (v1.4.0)**: Per-exam settings — fullscreen lock (with re-entry warning), copy/paste/context-menu block, tab-switch counting, and **native screen-capture block** on Android (`CaptureBlockPlugin.java`, `FLAG_SECURE`; registered in MainActivity). Web capture prevention is best-effort only (no browser API exists for it).
- **Certificates & bulk import (v1.3.0)**: Canvas-generated branded PNG certificate on passed+fully-graded results (`src/lib/certificate.ts`, `CertificateModal.tsx`); roster bulk import via paste/CSV with match review (`src/data/rosterImport.ts`, `ImportStudentsModal.tsx`).
- **Security & Rules**: Deny-by-default; answer keys isolated in `exams/{id}/meta/answerKey`, released only by policy; server-owned identity & trusted writes; time-bound student answer updates; ban enforcement via custom claim; AI keys server-only. Rules suite: **118/118**.
- **Android (`android/`, `capacitor.config.ts`, `scripts/build-apk.ts`)**: Capacitor 9 app (`versionCode 18`, `versionName "1.4.0"`), native `AppUpdaterPlugin.java` (download progress + install intent), `CaptureBlockPlugin.java`, native Google auth (Credential Manager + classic-chooser fallback; `providers: ['google.com']`, `skipNativeAuth: true`), status-bar theme sync, signed APKs through `release/QnSolv-v1.4.0.apk`, all published on GitHub Releases (latest `v1.4.0`; update feed verified serving it).
- **SEO & Prerender**: Prerendered public HTML (`scripts/prerender.ts` + committed `prerendered/` snapshots with CI fallback + asset remap; localhost-origin leak fixed), full meta/OG/JSON-LD (brand-only site name candidates), FAQ content, `sitemap.xml`, `robots.txt`, `og-image.png`, PNG favicon (Google-compatible), IndexNow key + submissions.
- **Tests (`e2e/`)**: Playwright specs — landing, exam-flow, wizard, runner-views, attachments, admin, guards, pages, storage, ai-studio, v130-features (certificate + bulk import), v140-features (guest exam/survey, anti-cheat, QR), prod. **Local 30/30 + v140 6/6 + AI studio green; rules 118/118; production 3/3.**

## AI Studio follow-up fix (unreleased, on top of v1.4.0)
- **Problem**: "add 2 short questions" regenerated 10 fresh MCQs; long outputs showed raw truncated JSON in the chat bubble.
- **Fixes**: (1) client sends `existingQuestions` (type/prompt/marks summary of current drafts) with every chat request; system prompt now has strict follow-up rules (add-only new items, never regenerate; latest teacher message overrides option defaults) — `api/_routes/ai/chat.ts`, `shared/validation.ts`, `AiStudioPage.tsx`. (2) `max_tokens` 4000→8000 + `salvageModelJson()` in `api/_lib/ai.ts` recovers complete items from cut-off JSON (string-aware brace walker; 9/9 unit checks in temp test); raw JSON is never dumped into the bubble anymore. (3) Server skips duplicates of existing drafts. (4) UI: one-click "Quick add" follow-up chips, Retry button on failed requests (re-sends exact payload, no duplicate bubble), total-marks counter in the drafts bar.
- **Verified**: typecheck 0 errors, `npx vite build` clean, salvage unit checks 9/9. NOT runtime-tested against a live provider; full `npm run build` (prerender) + e2e + release pipeline not yet run.

## Current State (verified against repo)
- **Working**: `main` synced with `origin/main` (HEAD `d5a42db`), tree clean. `npm run typecheck` **0 errors**; build clean. Production live; GitHub Release `v1.4.0` live; update feed serves 1.4.0; APK asset SHA-256 matches local build.
- **Activation needed (user action, no code)**:
  - **Media storage**: add B2/R2 keys in Admin → Storage before teachers can attach audio/video (feature ships disabled until a bucket is connected).
  - **AI Studio**: each teacher adds their own provider key(s) in AI Studio → Providers.
  - Guest exams need no setup (anonymous auth already enabled).
- **Gaps / Watch-outs**:
  - `AndroidManifest.xml` still `android:autoVerify="false"`; no `public/.well-known/assetlinks.json` (HTTPS App Links won't auto-verify without it).
  - Local git tags end at `v1.2.4` (releases exist on GitHub through `v1.4.0`; `git fetch --tags` if needed).
  - No automated CI workflow; re-run `e2e/` + `npm run rules:test` after functional changes.
  - OAuth branding "Sign in to QnSolv" title was parked on Google's propagation window (domain line already shows `qnsolv.vercel.app` via `/__/auth/*` proxy).
  - Vercel cloud build uses stricter Node types than local tsconfig — `fetch` bodies/BlobParts need `Uint8Array<ArrayBuffer>` (fixed in `d5a42db`; keep in mind for new API code).

## Next Steps (in order)
1. **Verification baseline before changes**: `npm run typecheck`, `npm run build`, `npm run rules:test` (needs exclusive emulator ports — stop preview emulators first), `npm run test:e2e` (set `E2E_BASE_URL` if Vite isn't on 5173).
2. **User activation**: B2/R2 keys (Admin → Storage), teacher AI keys (AI Studio). Optionally verify a real end-to-end AI generation + a real media upload once keys exist.
3. **Optional polish**: Android App Links (`assetlinks.json` from release SHA-256 + `autoVerify="true"`), custom domain for full brand ownership in search, GitHub social preview image (manual upload of `docs/media/hero-banner.png`).
4. **Future feature candidates** (from competitive gap analysis, not started): live/game mode, paid exams, Google Classroom import, stronger proctoring (webcam), branching/adaptive exams, multi-language UI, iOS app, public exam library, item analysis, white-label.
5. **Release checklist**: bump `package.json` + `android/app/build.gradle` (`versionCode`/`versionName`) → `npm run typecheck` + `npm run build` → `npm run android:apk` → verify signature (`apksigner verify --print-certs`) + bundled features → `gh release create vX.Y.Z release/QnSolv-vX.Y.Z.apk` → `vercel build --prod` + `vercel deploy --prebuilt --prod` (prebuilt so prerendered HTML ships; cloud builder has no Chromium) → verify `/api/config`, `/api/releases/latest` (5-min cache), `/download` → run `npm run test:e2e:prod` + cleanup test data.

## Key Facts
- **Stack**: Vite 8.4, React 19.3, TS 5.9 (`strict`, `verbatimModuleSyntax`, `noUnusedLocals/Parameters`), Tailwind 4.3, `motion` 15, `firebase` 12.19, `firebase-admin` 14.6 (modular API), `capacitor` 9.2, `@capacitor-firebase/authentication` 8.7, `zod` 4, `zustand` 5, `pdfjs-dist` (client-side PDF text), Playwright.
- **Commands**: `npm run dev` (web + local API on `:8788`), `npm run emulators` (Firestore `:8210`, Auth `:9098`), `npm run typecheck`, `npm run build` (includes prerender), `npm run rules:test`, `npm run test:e2e`, `npm run test:e2e:prod`, `npm run android:sync`, `npm run android:apk`.
- **Storage map (what lives where)**:
  - Exam/question/answer/user data → **Firestore** (rules-gated).
  - Answer photos & avatars → **freeimage.host** via server proxy (`/api/upload`).
  - Question audio/video → **B2/R2** (admin-configured, presigned direct upload).
  - AI chat attachments (PDF/images) → **nowhere persistent** — in-browser extraction/base64, transient through `/api/ai/chat` to the provider.
  - AI provider keys → Firestore `users/{uid}/aiProviders/*` (server-only reads/writes).
- **Credentials & Config Locations (paths only — never commit secrets)**:
  - Local env files (gitignored): `.env` (dev/emulators), `.env.local` (Vercel pull), `.env.production` (public `VITE_*` prod values; `authDomain=qnsolv.vercel.app`).
  - Server secrets in Vercel Project Settings (`prj_DMBhgAFqhh9NZj4bTcmuvUwlutVh`): `FIREBASE_SERVICE_ACCOUNT_B64`, `FREEIMAGE_HOST_KEY`, `ADMIN_EMAIL` (`sishishir182@gmail.com`), `GITHUB_REPO`, `GITHUB_TOKEN`, `APP_URL`, `VITE_FIREBASE_*`.
  - Android signing keystore (outside repo): `~/.qnsolv/release.jks` + `~/.qnsolv/keystore.properties` (SHA fingerprints registered in Firebase).
  - Gitignored Firebase Android config: `android/app/google-services.json` (purged from git history; regenerate via Firebase if lost).
  - Firebase project: `studio-5268264207-b21c5` (CLI logged in as `sishishir182@gmail.com`).
- **Architecture Decisions**:
  - Identity (`users`/`profiles`/`usernames`/`ids`) server-created via `/api/account/onboard` & `/api/account/profile` (rules can't cross-check docs created in the same client batch).
  - Single Vercel function (`api/handler.ts`) avoids Hobby's 12-function limit; routes in `api/_routes/**` (underscore dirs ignored by Vercel).
  - Auth domain `qnsolv.vercel.app` via `/__/auth/*` proxy + scoped CSP (Firebase nonce) so Google consent shows our domain.
  - Guests = Firebase anonymous auth + server-granted access docs; all student pages reused via inbox entries.
  - Prerender snapshots committed with asset-hash remap fallback so GitHub-triggered cloud builds still ship indexable HTML.
- **Environment Gotchas**:
  - Windows Hyper-V reserved port ranges shift over time (5173 fell inside one recently) — if Vite gets `EACCES`, run `npx vite --port 5300 --strictPort` and set `E2E_BASE_URL=http://localhost:5300` for tests. Emulators stay on `8210`/`9098`, dev API `8788`.
  - Java/Android: JDK 21 at `D:\Android Studio\jbr`; SDK at `D:\Android\SDK` (`local.properties` uses forward slashes — Java properties mangle backslashes).
  - GitHub CLI: `C:\Users\SHISHIR\tools\gh\bin\gh.exe` (account `Shishir-ip`). Vercel CLI: `githubaccshishir`.
  - Firestore batched rule checks cap at 20 `get()` calls → client chunks writes at 10 (`RULES_BATCH = 10`).
  - Every student submission update must include `lastSavedAt` (number) to pass rules.
  - `lucide-react` 1.x has no brand icons → use `GithubIcon`/`InstagramIcon`/`FacebookIcon` in `src/components/brand/BrandIcons.tsx`.
  - PowerShell mangles inline `node -e` scripts with `$`/quotes — write temp `.cjs`/`.mjs` files instead. Temp scripts live in `C:\Users\SHISHIR\AppData\Local\Temp\qwenwork` (may be cleaned between sessions; `prod-cleanup.cjs` + service-account key can be re-minted via the Firebase CLI OAuth token).
  - Don't run `npm run android:apk` and `vercel build` concurrently (both write `dist/` → file locks).
