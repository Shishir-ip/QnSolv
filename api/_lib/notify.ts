import { createHash } from 'node:crypto';
import { adminDb, adminMessaging } from './firebase.js';
import type { AppNotification } from '../../shared/types.js';

export interface NotificationSpec {
  type: AppNotification['type'];
  title: string;
  body: string;
  data?: AppNotification['data'];
  from?: AppNotification['from'] | null;
}

const BATCH = 400;

/** Document id of a device token inside `users/{uid}/tokens`. The client computes the same id. */
export function tokenDocId(token: string): string {
  return createHash('sha256').update(token).digest('hex').slice(0, 40);
}

/**
 * Stores one notification per user (the in-app inbox) and pushes it to their devices.
 * Best effort by design: a push failure must never fail the action that triggered it.
 */
export async function notifyMany(uids: string[], spec: NotificationSpec): Promise<number> {
  const unique = [...new Set(uids.filter((uid) => typeof uid === 'string' && uid.length > 0))];
  if (unique.length === 0) return 0;

  const createdAt = Date.now();
  let written = 0;
  for (let i = 0; i < unique.length; i += BATCH) {
    const slice = unique.slice(i, i + BATCH);
    const batch = adminDb.batch();
    for (const uid of slice) {
      batch.set(adminDb.collection(`notifications/${uid}/items`).doc(), {
        type: spec.type,
        title: spec.title,
        body: spec.body,
        createdAt,
        read: false,
        data: spec.data ?? {},
        from: spec.from ?? null,
      });
    }
    try {
      await batch.commit();
      written += slice.length;
    } catch (err) {
      console.error('[notify] could not write notifications', err);
    }
  }

  await pushToMany(unique, {
    title: spec.title,
    body: spec.body,
    path: spec.data?.path,
    examId: spec.data?.examId,
    submissionId: spec.data?.submissionId,
  }).catch(() => undefined);

  return written;
}

interface Device {
  uid: string;
  token: string;
}

/** Sends a Web/Android push to every registered device of the given users. Never throws. */
export async function pushToMany(uids: string[], payload: { title: string; body: string; path?: string; examId?: string; submissionId?: string }): Promise<{ sent: number; failed: number }> {
  const devices: Device[] = [];
  const reads = await Promise.allSettled([...new Set(uids)].map((uid) => adminDb.collection(`users/${uid}/tokens`).get()));
  for (const result of reads) {
    if (result.status !== 'fulfilled') continue;
    for (const doc of result.value.docs) {
      const token = doc.get('token');
      if (typeof token === 'string' && token.length > 10 && doc.get('muted') !== true) {
        devices.push({ uid: doc.ref.parent.parent!.id, token });
      }
    }
  }
  if (devices.length === 0) return { sent: 0, failed: 0 };

  const base = (process.env.APP_URL ?? '').replace(/\/$/, '');
  const data: Record<string, string> = {};
  if (payload.examId) data.examId = payload.examId;
  if (payload.submissionId) data.submissionId = payload.submissionId;
  if (payload.path) data.path = payload.path;

  let sent = 0;
  let failed = 0;
  const dead: Device[] = [];

  for (let i = 0; i < devices.length; i += 500) {
    const chunk = devices.slice(i, i + 500);
    try {
      const response = await adminMessaging.sendEachForMulticast({
        tokens: chunk.map((d) => d.token),
        notification: { title: payload.title, body: payload.body },
        data,
        android: { priority: 'high', notification: { sound: 'default', channelId: 'qnsolv' } },
        webpush: {
          notification: { icon: '/icons/icon-192.png', badge: '/icons/badge-96.png' },
          fcmOptions: base && payload.path ? { link: `${base}${payload.path}` } : undefined,
        },
      });
      sent += response.successCount;
      failed += response.failureCount;
      response.responses.forEach((result, index) => {
        if (!result.success && isTokenGone(result.error)) dead.push(chunk[index]!);
      });
    } catch (err) {
      console.error('[push] multicast failed', err);
    }
  }

  // Tokens FCM has forgotten are removed so every future send stays cheap.
  if (dead.length > 0) {
    const batch = adminDb.batch();
    for (const device of dead) {
      batch.delete(adminDb.doc(`users/${device.uid}/tokens/${tokenDocId(device.token)}`));
    }
    await batch.commit().catch(() => undefined);
  }
  return { sent, failed };
}

function isTokenGone(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code;
  return (
    code === 'messaging/registration-token-not-registered' ||
    code === 'messaging/invalid-registration-token' ||
    code === 'messaging/invalid-argument'
  );
}
