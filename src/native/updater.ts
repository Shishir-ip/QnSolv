import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export interface DownloadProgress {
  /** 0–100, emitted while the APK bytes stream in. */
  percent: number;
}

/**
 * Native side lives in android/app/src/main/java/com/qnsolv/app/AppUpdaterPlugin.java.
 * `download` streams the APK into the app cache; `install` hands it to the Android
 * package installer through a FileProvider URI.
 */
export interface AppUpdaterPlugin {
  download(options: { url: string }): Promise<{ path: string }>;
  install(options: { path: string }): Promise<void>;
  addListener(eventName: 'downloadProgress', listenerFunc: (progress: DownloadProgress) => void): Promise<PluginListenerHandle>;
  removeAllListeners(): Promise<void>;
}

export const AppUpdater = registerPlugin<AppUpdaterPlugin>('AppUpdater');
