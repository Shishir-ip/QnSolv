import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Check, CircleAlert, Info, LoaderCircle, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { cn } from '@/lib/cn';
import { useToasts, type ToastItem } from '@/stores/toastStore';
import { useConfirm } from '@/stores/confirmStore';
import { Modal } from './Overlay';
import { Button } from './Button';
import { Input } from './Field';

/* ───────────── Toasts ───────────── */

const icons: Record<ToastItem['type'], typeof Check> = {
  success: Check,
  error: CircleAlert,
  info: Info,
  warning: AlertTriangle,
  loading: LoaderCircle,
};

const toneClass: Record<ToastItem['type'], string> = {
  success: 'bg-success text-white',
  error: 'bg-danger text-white',
  info: 'bg-info text-white',
  warning: 'bg-warning text-white',
  loading: 'bg-foreground text-background',
};

function ToastView({ toast }: { toast: ToastItem }) {
  const dismiss = useToasts((s) => s.dismiss);

  useEffect(() => {
    if (!toast.duration) return;
    const timer = window.setTimeout(() => dismiss(toast.id), toast.duration);
    return () => window.clearTimeout(timer);
  }, [toast.id, toast.duration, dismiss]);

  const Icon = icons[toast.type];

  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 16, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, x: 24, transition: { duration: 0.18 } }}
      transition={{ type: 'spring', stiffness: 480, damping: 36 }}
      role={toast.type === 'error' ? 'alert' : 'status'}
      className="pointer-events-auto flex w-full items-start gap-3 overflow-hidden rounded-xl border border-line bg-surface p-3 pr-2 shadow-float"
    >
      <span className={cn('mt-0.5 grid size-6 shrink-0 place-items-center rounded-full [&_svg]:size-3.5', toneClass[toast.type])}>
        <Icon aria-hidden className={cn(toast.type === 'loading' && 'animate-spin')} />
      </span>
      <div className="min-w-0 flex-1 pt-0.5">
        <p className="text-sm leading-5 font-semibold text-foreground">{toast.title}</p>
        {toast.description && <p className="mt-0.5 line-clamp-3 text-[13px] leading-5 text-muted">{toast.description}</p>}
        {toast.action && (
          <button
            type="button"
            onClick={() => {
              toast.action?.onClick();
              dismiss(toast.id);
            }}
            className="mt-1.5 text-[13px] font-semibold text-info underline-offset-4 hover:underline"
          >
            {toast.action.label}
          </button>
        )}
      </div>
      <button
        type="button"
        aria-label="Dismiss"
        onClick={() => dismiss(toast.id)}
        className="grid size-7 shrink-0 place-items-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-foreground [&_svg]:size-4"
      >
        <X aria-hidden />
      </button>
    </motion.li>
  );
}

/** Renders the toast stack. Mount once, near the app root. */
export function Toaster() {
  const toasts = useToasts((s) => s.toasts);
  return createPortal(
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-3 z-[90] flex justify-center px-3 sm:top-auto sm:right-4 sm:bottom-4 sm:left-auto sm:justify-end sm:w-[380px]">
      <ul className="flex w-full flex-col gap-2 sm:w-auto">
        <AnimatePresence mode="popLayout">
          {toasts.map((t) => (
            <ToastView key={t.id} toast={t} />
          ))}
        </AnimatePresence>
      </ul>
    </div>,
    document.body,
  );
}

/* ───────────── Confirm dialog ───────────── */

type Current = NonNullable<ReturnType<typeof useConfirm.getState>['current']>;

function ConfirmFooter({ current, onConfirm }: { current: Current; onConfirm: () => void }) {
  const [typed, setTyped] = useState('');
  const needed = current.typedConfirmation;
  const locked = !!needed && typed !== needed;

  return (
    <>
      {needed && (
        <div className="mr-auto w-full min-w-0 pb-1">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-muted">
              Type <span className="rounded-xs bg-surface-3 px-1.5 py-0.5 font-mono text-foreground">{needed}</span> to confirm
            </span>
            <Input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              placeholder={needed}
              className="h-9 font-mono text-sm"
            />
          </label>
        </div>
      )}
      <Button variant="secondary" onClick={() => useConfirm.getState().settle(false)}>
        {current.cancelLabel ?? 'Cancel'}
      </Button>
      <Button
        variant={current.destructive ? 'danger' : 'primary'}
        disabled={locked}
        autoFocus={!locked}
        data-autofocus={!locked ? true : undefined}
        onClick={onConfirm}
      >
        {current.confirmLabel ?? 'Confirm'}
      </Button>
    </>
  );
}

/** Renders the pending confirm dialog. Mount once, near the app root. */
export function ConfirmHost() {
  const current = useConfirm((s) => s.current);
  const settle = useConfirm((s) => s.settle);

  return (
    <Modal
      open={!!current}
      onClose={() => settle(false)}
      size="sm"
      title={
        current ? (
          <span className="flex items-center gap-2.5">
            {current.icon && (
              <span
                className={cn(
                  'grid size-8 shrink-0 place-items-center rounded-full [&_svg]:size-4',
                  current.destructive ? 'bg-danger-soft text-danger' : 'bg-surface-3 text-foreground',
                )}
              >
                <current.icon aria-hidden />
              </span>
            )}
            {current.title}
          </span>
        ) : undefined
      }
      description={current?.description}
      footer={current ? <ConfirmFooter key={current.id} current={current} onConfirm={() => settle(true)} /> : undefined}
    />
  );
}
