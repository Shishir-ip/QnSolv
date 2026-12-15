import { Share } from '@capacitor/share';
import { isNative } from '../platform';

export type ShareOutcome = 'shared' | 'copied' | 'cancelled' | 'failed';

/** Native share sheet when available, otherwise the clipboard. */
export async function sharePayload(payload: { title: string; text: string; url?: string }): Promise<ShareOutcome> {
  if (isNative) {
    try {
      const result = await Share.share({ title: payload.title, text: payload.text, url: payload.url });
      return result.activityType ? 'shared' : 'cancelled';
    } catch {
      return 'cancelled';
    }
  }
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: payload.title, text: payload.text, url: payload.url });
      return 'shared';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return 'cancelled';
    }
  }
  return (await copyText([payload.text, payload.url].filter(Boolean).join('\n'))) ? 'copied' : 'failed';
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

export function openExternal(url: string) {
  if (!/^https:\/\//.test(url)) return;
  window.open(url, '_blank', 'noopener,noreferrer');
}
