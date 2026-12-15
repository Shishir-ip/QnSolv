import { useEffect, useState } from 'react';
import {
  deleteDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { AppNotification } from '@shared/types';
import { col, ref } from './paths';
import { db } from '../firebase';
import { useAuth } from '../stores/authStore';

/** Live list of a user's notifications, newest first. Returns an unsubscribe function. */
export function subscribeNotifications(uid: string, onChange: (items: AppNotification[]) => void, max = 50): Unsubscribe {
  return onSnapshot(query(col.notifications(uid), orderBy('createdAt', 'desc'), limit(max)), (snap) => {
    onChange(snap.docs.map((doc) => ({ id: doc.id, ...(doc.data() as Omit<AppNotification, 'id'>) })));
  });
}

/** Newest notifications for the signed-in user. `items` is null until the first snapshot. */
export function useNotifications(max = 50): { items: AppNotification[] | null; unread: number } {
  const uid = useAuth((s) => s.user?.uid);
  const [items, setItems] = useState<AppNotification[] | null>(null);

  useEffect(() => {
    if (!uid) {
      setItems(null);
      return;
    }
    return subscribeNotifications(uid, setItems, max);
  }, [uid, max]);

  return { items, unread: items ? items.filter((n) => !n.read).length : 0 };
}

/** Cheap unread counter for the navigation badge. */
export function useUnreadCount(): number {
  const uid = useAuth((s) => s.user?.uid);
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!uid) {
      setCount(0);
      return;
    }
    return onSnapshot(query(col.notifications(uid), where('read', '==', false), limit(99)), (snap) => setCount(snap.size));
  }, [uid]);

  return count;
}

export async function markAllRead(uid: string, items: AppNotification[]): Promise<void> {
  const unread = items.filter((n) => !n.read).slice(0, 400);
  if (unread.length === 0) return;
  const batch = writeBatch(db);
  for (const n of unread) batch.update(ref.notification(uid, n.id), { read: true });
  await batch.commit();
}

export async function markRead(uid: string, id: string): Promise<void> {
  await updateDoc(ref.notification(uid, id), { read: true });
}

export async function removeNotification(uid: string, id: string): Promise<void> {
  await deleteDoc(ref.notification(uid, id));
}

export async function clearNotifications(uid: string, items: AppNotification[]): Promise<void> {
  const batch = writeBatch(db);
  for (const n of items.slice(0, 400)) batch.delete(ref.notification(uid, n.id));
  await batch.commit();
}
