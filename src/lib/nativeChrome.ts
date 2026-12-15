import { Capacitor } from '@capacitor/core';
import { useTheme } from '@/stores/themeStore';

/**
 * Keeps the Android status bar in step with the app theme (light icons on dark,
 * dark icons on light). No-op on the web. The WebView overlays the status bar,
 * so only the icon style matters — the page paints the background itself.
 */
export function watchNativeChrome(): () => void {
  if (!Capacitor.isNativePlatform()) return () => {};

  let disposed = false;
  let unsubscribe: (() => void) | null = null;

  void import('@capacitor/status-bar').then(({ StatusBar, Style }) => {
    if (disposed) return;
    const apply = (isDark: boolean) => {
      void StatusBar.setStyle({ style: isDark ? Style.Dark : Style.Light }).catch(() => {});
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