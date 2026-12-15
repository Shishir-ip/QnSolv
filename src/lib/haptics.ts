import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

const DISABLED_KEY = 'qnsolv.haptics.off';

export function setHapticsEnabled(enabled: boolean) {
  try {
    if (enabled) localStorage.removeItem(DISABLED_KEY);
    else localStorage.setItem(DISABLED_KEY, '1');
  } catch {
    // storage may be unavailable (private mode) — haptics simply stay on
  }
}

function enabled(): boolean {
  return Capacitor.isNativePlatform() && localStorage.getItem(DISABLED_KEY) !== '1';
}

/** Light tap for ordinary presses. */
export async function hapticTap() {
  if (!enabled()) return;
  try {
    await Haptics.impact({ style: ImpactStyle.Light });
  } catch {
    // device without a vibration motor
  }
}

export async function hapticSuccess() {
  if (!enabled()) return;
  try {
    await Haptics.notification({ type: NotificationType.Success });
  } catch {
    // ignore
  }
}

export async function hapticError() {
  if (!enabled()) return;
  try {
    await Haptics.notification({ type: NotificationType.Error });
  } catch {
    // ignore
  }
}

export async function hapticSelection() {
  if (!enabled()) return;
  try {
    await Haptics.impact({ style: ImpactStyle.Medium });
  } catch {
    // ignore
  }
}
