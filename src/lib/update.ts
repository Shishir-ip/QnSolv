/**
 * In-app update flow, shared by the update badge, Settings and About.
 * Web: sends the user to /download (or straight to the APK).
 * Android: streams the APK through the native AppUpdater plugin and opens the installer.
 */
import { create } from 'zustand';
import type { LatestReleaseResponse } from '@shared/api-contract';
import { apiGet } from '@/api/client';
import { APP_VERSION, isNative } from '@/platform';
import { AppUpdater } from '@/native/updater';
import { describeError } from '@/stores/toastStore';

/** Compares dotted numeric versions: -1 when a < b, 0 when equal, 1 when a > b. */
export function compareVersions(a: string, b: string): number {
  const pa = a.replace(/^v/, '').split('.').map((part) => Number.parseInt(part, 10) || 0);
  const pb = b.replace(/^v/, '').split('.').map((part) => Number.parseInt(part, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff < 0 ? -1 : 1;
  }
  return 0;
}

export function isUpdateAvailable(latestVersion: string, currentVersion: string = APP_VERSION): boolean {
  return compareVersions(latestVersion, currentVersion) > 0;
}

export async function fetchLatestRelease(): Promise<LatestReleaseResponse> {
  return apiGet<LatestReleaseResponse>('/api/releases/latest', { timeoutMs: 12_000 });
}

export type UpdatePhase = 'idle' | 'downloading' | 'installing';

interface UpdateState {
  release: LatestReleaseResponse | null;
  /** True when the fetched release is newer than the running build. */
  available: boolean;
  checking: boolean;
  error: string | null;
  checkedAt: number | null;
  dismissed: boolean;
  phase: UpdatePhase;
  /** 0–100 while the APK downloads on Android. */
  progress: number;
  check: (options?: { force?: boolean }) => Promise<void>;
  dismiss: () => void;
  /** Native only: download the APK with progress, then hand it to the installer. */
  downloadAndInstall: () => Promise<void>;
}

/** Automatic checks run at most once per 30 minutes; manual checks pass force. */
const CHECK_INTERVAL_MS = 30 * 60_000;
let ownerClaimed = false;

/**
 * The badge is mounted both by App and by the shell; only the first instance owns the
 * banner so the user never sees two prompts.
 */
export function claimUpdateBadge(): boolean {
  if (ownerClaimed) return false;
  ownerClaimed = true;
  return true;
}

export function releaseUpdateBadge(): void {
  ownerClaimed = false;
}

export const useUpdate = create<UpdateState>((set, get) => ({
  release: null,
  available: false,
  checking: false,
  error: null,
  checkedAt: null,
  dismissed: false,
  phase: 'idle',
  progress: 0,

  check: async ({ force = false } = {}) => {
    const state = get();
    if (state.checking) return;
    if (!force && state.checkedAt !== null && Date.now() - state.checkedAt < CHECK_INTERVAL_MS) return;
    set({ checking: true, error: null });
    try {
      const release = await fetchLatestRelease();
      const available = isUpdateAvailable(release.version);
      set({ release, available, checking: false, checkedAt: Date.now(), dismissed: available ? get().dismissed : false });
    } catch (err) {
      set({ checking: false, error: describeError(err), checkedAt: Date.now() });
    }
  },

  dismiss: () => set({ dismissed: true }),

  downloadAndInstall: async () => {
    const { release, phase } = get();
    if (!isNative || !release?.apkUrl || phase !== 'idle') return;
    set({ phase: 'downloading', progress: 0, error: null });
    let handle: { remove: () => Promise<void> } | null = null;
    try {
      handle = await AppUpdater.addListener('downloadProgress', ({ percent }) => {
        set({ progress: Math.max(0, Math.min(100, Math.round(percent))) });
      });
      const { path } = await AppUpdater.download({ url: release.apkUrl });
      set({ phase: 'installing', progress: 100 });
      await AppUpdater.install({ path });
      // The system installer takes over; keep the banner quiet until the user returns.
      set({ phase: 'idle', dismissed: true });
    } catch (err) {
      set({ phase: 'idle', error: describeError(err) });
      throw err;
    } finally {
      await handle?.remove().catch(() => {});
    }
  },
}));
