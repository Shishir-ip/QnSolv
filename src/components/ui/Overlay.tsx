import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { cn } from '@/lib/cn';
import { useMediaQuery } from '@/lib/hooks';
import { IconButton } from './Button';

/* ───────────── shared dialog behaviour ───────────── */

let openDialogs = 0;
let savedOverflow = '';

const FOCUSABLE =
  '[data-autofocus],[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/** Scroll lock, focus trap, Escape handling and focus restoration. */
function useDialogBehaviour(open: boolean, onClose: () => void, panelRef: RefObject<HTMLElement | null>) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    if (openDialogs === 0) {
      savedOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    openDialogs++;

    const timer = window.requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (!panel) return;
      const first = panel.querySelector<HTMLElement>(FOCUSABLE);
      (first ?? panel).focus({ preventScroll: true });
    });

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const panel = panelRef.current;
      if (!panel) return;
      const items = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (items.length === 0) {
        event.preventDefault();
        return;
      }
      const first = items[0]!;
      const last = items[items.length - 1]!;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey, true);

    return () => {
      window.cancelAnimationFrame(timer);
      document.removeEventListener('keydown', onKey, true);
      openDialogs = Math.max(0, openDialogs - 1);
      if (openDialogs === 0) document.body.style.overflow = savedOverflow;
      previouslyFocused?.focus?.({ preventScroll: true });
    };
  }, [open, panelRef]);
}

function Overlay({ onClose }: { onClose: () => void }) {
  return (
    <motion.button
      type="button"
      aria-label="Close"
      tabIndex={-1}
      onClick={onClose}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      className="fixed inset-0 cursor-default bg-[var(--scrim)] backdrop-blur-[2px]"
    />
  );
}

function CloseButton({ onClose, className }: { onClose: () => void; className?: string }) {
  return (
    <IconButton
      variant="ghost"
      size="icon-sm"
      aria-label="Close"
      onClick={onClose}
      className={cn('shrink-0 text-muted hover:text-foreground', className)}
    >
      <X />
    </IconButton>
  );
}

/* ───────────── Modal (bottom sheet on phones) ───────────── */

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  /** Right-aligned content in the header, next to the close button. */
  headerExtra?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  hideClose?: boolean;
  className?: string;
  bodyClassName?: string;
}

const widths = { sm: 'sm:max-w-sm', md: 'sm:max-w-md', lg: 'sm:max-w-2xl', xl: 'sm:max-w-4xl' } as const;

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  headerExtra,
  size = 'md',
  hideClose,
  className,
  bodyClassName,
}: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const isDesktop = useMediaQuery('(min-width: 640px)');
  useDialogBehaviour(open, onClose, panelRef);

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center sm:p-4">
          <Overlay onClose={onClose} />
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label={typeof title === 'string' ? title : undefined}
            tabIndex={-1}
            initial={isDesktop ? { opacity: 0, scale: 0.97, y: 8 } : { y: '100%' }}
            animate={isDesktop ? { opacity: 1, scale: 1, y: 0 } : { y: 0 }}
            exit={isDesktop ? { opacity: 0, scale: 0.97, y: 8 } : { y: '100%' }}
            transition={{ type: 'spring', stiffness: 420, damping: 36, mass: 0.9 }}
            className={cn(
              'relative flex max-h-[92dvh] w-full flex-col bg-surface outline-none sm:rounded-2xl sm:border sm:border-line sm:shadow-float',
              'rounded-t-2xl',
              widths[size],
              className,
            )}
          >
            <div aria-hidden className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-line-strong sm:hidden" />
            {(title || !hideClose || headerExtra) && (
              <div className="flex shrink-0 items-start justify-between gap-3 px-5 pt-4 pb-2 sm:pt-5">
                <div className="min-w-0">
                  {title && <h2 className="text-lg leading-6 font-semibold tracking-[-0.02em] text-foreground">{title}</h2>}
                  {description && <p className="mt-1 text-[13px] leading-5 text-muted">{description}</p>}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {headerExtra}
                  {!hideClose && <CloseButton onClose={onClose} />}
                </div>
              </div>
            )}
            <div className={cn('min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4', bodyClassName)}>{children}</div>
            {footer && <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-line px-5 py-3 safe-bottom">{footer}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/* ───────────── Drawer (side panel on desktop, full screen on phones) ───────────── */

export function Drawer({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  width = 'md',
}: Omit<ModalProps, 'size' | 'headerExtra' | 'hideClose'> & { width?: 'sm' | 'md' | 'lg' | 'xl' }) {
  const panelRef = useRef<HTMLDivElement>(null);
  const isDesktop = useMediaQuery('(min-width: 640px)');
  useDialogBehaviour(open, onClose, panelRef);

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[70] flex justify-end">
          <Overlay onClose={onClose} />
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label={typeof title === 'string' ? title : undefined}
            tabIndex={-1}
            initial={{ x: isDesktop ? '100%' : '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 420, damping: 38 }}
            className={cn('relative flex h-full w-full flex-col bg-surface outline-none sm:border-l sm:border-line sm:shadow-float', widths[width])}
          >
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line px-5 py-4 safe-top">
              <div className="min-w-0">
                <h2 className="text-lg leading-6 font-semibold tracking-[-0.02em] text-foreground">{title}</h2>
                {description && <p className="mt-1 text-[13px] leading-5 text-muted">{description}</p>}
              </div>
              <CloseButton onClose={onClose} />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">{children}</div>
            {footer && <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-line px-5 py-3 safe-bottom">{footer}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
