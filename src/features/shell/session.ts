import { createContext, useContext, useEffect } from 'react';
import { create } from 'zustand';
import type { MeResponse } from '@shared/api-contract';
import { apiGet, ApiError } from '@/api/client';
import { useAuth } from '@/stores/authStore';
import { toast } from '@/stores/toastStore';

interface SessionState {
  me: MeResponse | null;
  isAdmin: boolean;
  load: () => Promise<void>;
}

export const useSession = create<SessionState>((set) => ({
  me: null,
  isAdmin: false,
  load: async () => {
    try {
      const me = await apiGet<MeResponse>('/api/me');
      set({ me, isAdmin: me.isAdmin });
    } catch (err) {
      // A suspended account is signed out immediately with a clear explanation.
      if (err instanceof ApiError && err.code === 'banned') {
        set({ me: null, isAdmin: false });
        toast.error('Account suspended', err.message);
        void useAuth.getState().signOut();
        return;
      }
      if (!(err instanceof ApiError && err.isNetwork)) set({ me: null, isAdmin: false });
    }
  },
}));

/** Fetches server-side account facts (admin flag, email verification) once per sign-in. */
export function useSessionBootstrap() {
  const uid = useAuth((s) => s.user?.uid);
  const status = useAuth((s) => s.status);
  useEffect(() => {
    if (uid && status === 'ready') void useSession.getState().load();
    else if (!uid) useSession.setState({ me: null, isAdmin: false });
  }, [uid, status]);
}

/** Sidebar collapse state for wide screens. */
export const useSidebar = create<{ collapsed: boolean; toggle: () => void }>((set) => ({
  collapsed: false,
  toggle: () => set((s) => ({ collapsed: !s.collapsed })),
}));

export const IsTeacherContext = createContext(false);
export const useIsTeacher = () => useContext(IsTeacherContext);
