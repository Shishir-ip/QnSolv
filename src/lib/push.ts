import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { deleteDoc, doc, setDoc } from 'firebase/firestore';
import { getMessaging, getToken, isSupported, onMessage } from 'firebase/messaging';
import { getApp } from 'firebase/app';
import { apiGet } from '@/api/client';
import type { ConfigResponse } from '@shared/api-contract';
import { db } from '@/firebase';
import { isNative } from '@/platform';
import { toast } from '@/stores/toastStore';

async function tokenDocId(token: string): Promise<string> {
  const bytes = new TextEncoder().encode(token);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 40);
}

async function saveToken(uid: string, token: string, platform: 'web' | 'android' | 'ios'): Promise<void> {
  const id = await tokenDocId(token);
  await setDoc(doc(db, 'users', uid, 'tokens', id), {
    uid,
    token,
    platform,
    createdAt: Date.now(),
  });
}

/** Registers this browser or Android device for push notifications. Safe to call repeatedly. */
export async function registerPush(uid: string): Promise<boolean> {
  try {
    if (isNative && Capacitor.isPluginAvailable('PushNotifications')) {
      let perm = await PushNotifications.checkPermissions();
      if (perm.receive === 'prompt') perm = await PushNotifications.requestPermissions();
      if (perm.receive !== 'granted') return false;
      await PushNotifications.register();
      return true;
    }

    if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator)) return false;
    if (!(await isSupported())) return false;
    const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined;
    if (!vapidKey) return false;

    let permission = Notification.permission;
    if (permission === 'default') permission = await Notification.requestPermission();
    if (permission !== 'granted') return false;

    const reg = await navigator.serviceWorker.register('/firebase-messaging-sw.js');
    const messaging = getMessaging(getApp());
    const token = await getToken(messaging, { vapidKey, serviceWorkerRegistration: reg });
    if (!token) return false;
    await saveToken(uid, token, 'web');

    onMessage(messaging, (payload) => {
      const title = payload.notification?.title || 'QnSolv';
      const body = payload.notification?.body || 'You have a new notification.';
      toast.info(title, body);
    });
    return true;
  } catch {
    return false;
  }
}

/** Attaches native FCM registration listener once for Android/iOS. */
export function watchNativePush(uid: string): () => void {
  if (!isNative || !Capacitor.isPluginAvailable('PushNotifications')) return () => {};
  const handles: Array<{ remove: () => Promise<void> }> = [];
  void PushNotifications.addListener('registration', async ({ value }) => {
    const platform = Capacitor.getPlatform() === 'ios' ? 'ios' : 'android';
    await saveToken(uid, value, platform).catch(() => {});
  }).then((h) => handles.push(h));
  void PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
    const path = action.notification.data?.path;
    if (typeof path === 'string' && path.startsWith('/')) window.location.assign(path);
  }).then((h) => handles.push(h));
  return () => {
    for (const h of handles) void h.remove();
  };
}

export async function unregisterWebPush(uid: string): Promise<void> {
  try {
    if (isNative || !(await isSupported())) return;
    const reg = await navigator.serviceWorker.getRegistration('/firebase-messaging-sw.js');
    if (!reg) return;
    const cfg = await apiGet<ConfigResponse>('/api/config').catch(() => null);
    void cfg;
    const messaging = getMessaging(getApp());
    const token = await getToken(messaging, {
      vapidKey: import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined,
      serviceWorkerRegistration: reg,
    }).catch(() => null);
    if (token) {
      const id = await tokenDocId(token);
      await deleteDoc(doc(db, 'users', uid, 'tokens', id)).catch(() => {});
    }
  } catch {
    // Best effort on sign-out.
  }
}
