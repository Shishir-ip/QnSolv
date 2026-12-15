import { create } from 'zustand';

export type ToastType = 'success' | 'error' | 'info' | 'warning' | 'loading';

export interface ToastItem {
  id: string;
  type: ToastType;
  title: string;
  description?: string;
  /** Milliseconds before the toast disappears. 0 keeps it until dismissed. */
  duration: number;
  action?: { label: string; onClick: () => void };
}

interface ToastState {
  toasts: ToastItem[];
  push: (toast: ToastItem) => string;
  dismiss: (id: string) => void;
  clear: () => void;
}

let counter = 0;
const nextId = () => `t${++counter}`;

export const useToasts = create<ToastState>((set) => ({
  toasts: [],
  push: (toast) => {
    // Never more than three on screen — the oldest makes room.
    set((state) => ({ toasts: [...state.toasts.slice(-2), toast] }));
    return toast.id;
  },
  dismiss: (id) => set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),
  clear: () => set({ toasts: [] }),
}));

type Options = { description?: string; duration?: number; action?: ToastItem['action'] };

function show(type: ToastType, title: string, options: Options = {}): string {
  const duration = options.duration ?? (type === 'loading' ? 0 : type === 'error' ? 6000 : 3800);
  const id = nextId();
  useToasts.getState().push({ id, type, title, description: options.description, duration, action: options.action });
  return id;
}

/** Error → friendly sentence, so callers can pass `error` straight through. */
export function describeError(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string' && err) return err;
  return fallback;
}

export const toast = {
  show,
  success: (title: string, description?: string, duration?: number) => show('success', title, { description, duration }),
  error: (title: string, description?: string) => show('error', title, { description }),
  info: (title: string, description?: string) => show('info', title, { description }),
  warning: (title: string, description?: string) => show('warning', title, { description }),
  loading: (title: string, description?: string) => show('loading', title, { description }),
  dismiss: (id: string) => useToasts.getState().dismiss(id),
  /** Wraps a promise with loading / success / error toasts. Rejections are swallowed. */
  async promise<T>(
    promise: Promise<T>,
    messages: {
      loading: string;
      success: string | ((result: T) => string);
      error?: string | ((err: unknown) => string);
    },
  ): Promise<{ ok: true; value: T } | { ok: false; error: unknown }> {
    const id = show('loading', messages.loading);
    try {
      const value = await promise;
      useToasts.getState().dismiss(id);
      show('success', typeof messages.success === 'function' ? messages.success(value) : messages.success);
      return { ok: true, value };
    } catch (err) {
      useToasts.getState().dismiss(id);
      show('error', 'Something went wrong', {
        description: messages.error
          ? typeof messages.error === 'function'
            ? messages.error(err)
            : messages.error
          : describeError(err),
      });
      return { ok: false, error: err };
    }
  },
};
