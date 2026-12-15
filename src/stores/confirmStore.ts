import { create } from 'zustand';
import { useCallback, useEffect, useRef } from 'react';
import type { LucideIcon } from 'lucide-react';

export interface ConfirmOptions {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Destructive actions render the confirm button in red. */
  destructive?: boolean;
  /** Users must type this exact text before the confirm button unlocks. */
  typedConfirmation?: string;
  icon?: LucideIcon;
}

interface ConfirmState {
  current: (ConfirmOptions & { id: number; resolve: (ok: boolean) => void }) | null;
  open: (options: ConfirmOptions) => Promise<boolean>;
  settle: (ok: boolean) => void;
}

let seq = 0;
export const useConfirm = create<ConfirmState>((set, get) => ({
  current: null,
  open: (options) =>
    new Promise<boolean>((resolve) => {
      get().settle(false);
      set({ current: { ...options, id: ++seq, resolve } });
    }),
  settle: (ok) => {
    const current = get().current;
    if (!current) return;
    current.resolve(ok);
    set({ current: null });
  },
}));

/** `const ok = await confirm({ title: 'Delete exam?' })`. */
export function confirm(options: ConfirmOptions): Promise<boolean> {
  return useConfirm.getState().open(options);
}

/** Blocks navigation away (browser back / reload / tab close) while `active`. */
export function useLeaveGuard(active: boolean, message = 'Leave this page? Changes you made may not be saved.') {
  const messageRef = useRef(message);
  messageRef.current = message;

  useEffect(() => {
    if (!active) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = messageRef.current;
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [active]);

  return useCallback(
    (next: () => void) => {
      if (!active) {
        next();
        return;
      }
      void confirm({ title: 'Leave this page?', description: messageRef.current, confirmLabel: 'Leave', destructive: true }).then(
        (ok) => {
          if (ok) next();
        },
      );
    },
    [active],
  );
}
