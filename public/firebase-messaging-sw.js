/* QnSolv web push service worker. Loads public Firebase identifiers from /api/config so nothing is duplicated. */
importScripts('https://www.gstatic.com/firebasejs/12.19.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/12.19.0/firebase-messaging-compat.js');

async function initMessaging() {
  try {
    const res = await fetch('/api/config', { cache: 'no-store' });
    if (!res.ok) return;
    const cfg = await res.json();
    if (!cfg?.firebase?.apiKey || firebase.apps.length > 0) return;
    firebase.initializeApp(cfg.firebase);
    const messaging = firebase.messaging();
    messaging.onBackgroundMessage((payload) => {
      const title = payload.notification?.title || payload.data?.title || 'QnSolv';
      const body = payload.notification?.body || payload.data?.body || 'You have a new update.';
      const path = payload.data?.path || '/notifications';
      self.registration.showNotification(title, {
        body,
        icon: '/icon-192.png',
        badge: '/icon-192.png',
        data: { path },
      });
    });
  } catch {
    // Offline or unconfigured environment; ignore silently.
  }
}

initMessaging();

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = event.notification.data?.path || '/notifications';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if ('focus' in client) {
          client.navigate(target);
          return client.focus();
        }
      }
      return clients.openWindow(target);
    }),
  );
});
