import { Capacitor } from '@capacitor/core';
import { useTheme } from '@/stores/themeStore';

/**
 * Keeps the Android status bar in step with the app theme: icon style AND
 * background colour (a fixed dark strip otherwise shows above light pages).
 * The WebView overlays the status bar so the page paints behind it. No-op on
 * the web.
 */
export function watchNativeChrome(): () => void {
  if (!Capacitor.isNativePlatform()) return () => {};

  let disposed = false;
  let unsubscribe: (() => void) | null = null;

  void import('@capacitor/status-bar').then(({ StatusBar, Style }) => {
    if (disposed) return;
    const apply = (isDark: boolean) => {
      void StatusBar.setOverlaysWebView({ overlay: true }).catch(() => {});
      void StatusBar.setStyle({ style: isDark ? Style.Dark : Style.Light }).catch(() => {});
      void StatusBar.setBackgroundColor({ color: isDark ? '#0a0a0a' : '#ffffff' }).catch(() => {});
    };
    apply(useTheme.getState().isDark);
    unsubscribe = useTheme.subscribe((state, prev) => {
      if (state.isDark !== prev.isDark) apply(state.isDark);
    });
  });

  return () => {
    disposed = true;
    unsubscribe?.();
  };
}