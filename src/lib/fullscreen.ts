/**
 * Document fullscreen with the legacy WebKit fallback (older Android WebViews / iOS Safari).
 * Browsers may deny the request (no user gesture, permissions policy, unsupported) — callers
 * must catch and degrade gracefully.
 */

type WebkitDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};

type WebkitElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

export function fullscreenElement(): Element | null {
  return document.fullscreenElement ?? (document as WebkitDocument).webkitFullscreenElement ?? null;
}

export async function requestFullscreen(el: HTMLElement = document.documentElement): Promise<void> {
  const target = el as WebkitElement;
  if (target.requestFullscreen) return target.requestFullscreen();
  if (target.webkitRequestFullscreen) {
    await target.webkitRequestFullscreen();
    return;
  }
  throw new Error('Fullscreen is not supported in this browser.');
}

export async function exitFullscreen(): Promise<void> {
  const doc = document as WebkitDocument;
  if (doc.exitFullscreen) return doc.exitFullscreen();
  if (doc.webkitExitFullscreen) {
    await doc.webkitExitFullscreen();
    return;
  }
}

/** Both event names must be listened to: WebKit-prefixed engines only fire the prefixed one. */
export const FULLSCREEN_CHANGE_EVENTS = ['fullscreenchange', 'webkitfullscreenchange'] as const;
