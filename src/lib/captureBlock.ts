import { registerPlugin } from '@capacitor/core';
import { isNative } from '@/platform';

/**
 * Native side lives in android/app/src/main/java/com/qnsolv/app/CaptureBlockPlugin.java.
 * `setSecure` toggles FLAG_SECURE on the activity window, which blocks screenshots and
 * screen recording on Android. There is no web equivalent — true capture prevention is
 * impossible in a browser, so this is a no-op there.
 */
export interface CaptureBlockPlugin {
  setSecure(options: { enabled: boolean }): Promise<void>;
}

const CaptureBlock = registerPlugin<CaptureBlockPlugin>('CaptureBlock');

/** Best-effort: older app builds may not ship the plugin yet, so failures are swallowed. */
export async function setCaptureBlock(enabled: boolean): Promise<void> {
  if (!isNative) return;
  try {
    await CaptureBlock.setSecure({ enabled });
  } catch {
    // Plugin unavailable — the web deterrents still apply.
  }
}
