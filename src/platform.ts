import { Capacitor } from '@capacitor/core';

export const isNative = Capacitor.isNativePlatform();
export const platformName = (Capacitor.getPlatform() || 'web') as 'web' | 'android' | 'ios';
export const isAndroid = platformName === 'android';
export const isIOS = platformName === 'ios';

export const APP_VERSION: string = __APP_VERSION__;

function stripSlashes(value: string | undefined): string {
  return (value ?? '').trim().replace(/\/+$/, '');
}

/** Canonical production origin — the native app falls back to it so a missing
 *  VITE_API_BASE can never crash the bundle at load time (white screen / stuck splash). */
const PRODUCTION_ORIGIN = 'https://qnsolv.vercel.app';

/** Base URL of the serverless API. Empty string means "same origin" (the website). */
export const API_BASE = stripSlashes(import.meta.env.VITE_API_BASE) || (isNative ? PRODUCTION_ORIGIN : '');

/** Canonical website origin — share links always point here so they open on any device. */
export const SITE_URL = stripSlashes(
  import.meta.env.VITE_APP_URL || (isNative ? API_BASE : window.location.origin),
);

export const DOWNLOAD_PAGE_URL = `${SITE_URL}/download`;

export const GITHUB_URL = 'https://github.com/Shishir-ip/QnSolv';
export const GITHUB_ISSUES_URL = `${GITHUB_URL}/issues`;
export const GITHUB_RELEASES_API = 'https://api.github.com/repos/Shishir-ip/QnSolv/releases/latest';

export function apiUrl(path: string): string {
  return `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
}

export function examLink(examId: string): string {
  return `${SITE_URL}/e/${examId}`;
}

export function isStandalone(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches || isNative;
}
