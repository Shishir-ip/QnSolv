import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { isNative } from '@/platform';

/** Extracts an in-app route from a QnSolv universal link or `qnsolv://` deep link. */
export function parseDeepLink(rawUrl: string): string | null {
  try {
    const url = new URL(rawUrl);
    if (url.protocol === 'qnsolv:') {
      const host = url.hostname ? `/${url.hostname}` : '';
      const path = `${host}${url.pathname}${url.search}`.replace(/\/{2,}/g, '/');
      return path.startsWith('/') ? path : null;
    }
    if (url.protocol === 'https:' || url.protocol === 'http:') {
      const path = `${url.pathname}${url.search}`;
      if (path.startsWith('/e/') || path.startsWith('/student/') || path.startsWith('/teacher/') || path === '/download') {
        return path;
      }
    }
  } catch {
    return null;
  }
  return null;
}

/** Listens for Android App Links / custom-scheme opens and navigates inside React Router. */
export function watchDeepLinks(navigate: (path: string) => void): () => void {
  if (!isNative || !Capacitor.isPluginAvailable('App')) return () => {};
  const handle = App.addListener('appUrlOpen', ({ url }) => {
    const path = parseDeepLink(url);
    if (path) navigate(path);
  });
  return () => {
    void handle.then((h) => h.remove());
  };
}
