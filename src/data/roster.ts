import { useEffect, useState } from 'react';
import { onSnapshot, orderBy, query, type QueryDocumentSnapshot, type Unsubscribe } from 'firebase/firestore';
import type { RosterEntry } from '@shared/types';
import { apiPost } from '@/api/client';
import { useAuth } from '@/stores/authStore';
import { col } from './paths';

/** The teacher's saved students, by name. Null until the first snapshot. */
export function useRoster(): RosterEntry[] | null {
  const uid = useAuth((s) => s.user?.uid);
  const [items, setItems] = useState<RosterEntry[] | null>(null);
  useEffect(() => {
    if (!uid) {
      setItems(null);
      return;
    }
    return onSnapshot(query(col.roster(uid), orderBy('nameLower')), (snap) =>
      setItems(snap.docs.map((d: QueryDocumentSnapshot) => d.data() as RosterEntry)),
    );
  }, [uid]);
  return items;
}

export function subscribeRoster(uid: string, onChange: (items: RosterEntry[]) => void): Unsubscribe {
  return onSnapshot(query(col.roster(uid), orderBy('nameLower')), (snap) =>
    onChange(snap.docs.map((d: QueryDocumentSnapshot) => d.data() as RosterEntry)),
  );
}

/** Adds students to the roster. The server copies their public details, so nothing is trusted from the client. */
export async function addStudents(uids: string[]): Promise<void> {
  if (uids.length === 0) return;
  for (let i = 0; i < uids.length; i += 200) {
    await apiPost('/api/students/add', { uids: uids.slice(i, i + 200) });
  }
}

export async function removeStudents(uids: string[]): Promise<void> {
  if (uids.length === 0) return;
  for (let i = 0; i < uids.length; i += 200) {
    await apiPost('/api/students/remove', { uids: uids.slice(i, i + 200) });
  }
}
