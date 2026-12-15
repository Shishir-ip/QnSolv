import { useId, useRef, useState, useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { LoaderCircle, SearchX } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';
import type { Tone } from './Card';
import { useMediaQuery } from '@/lib/hooks';

/* ───────────── Tabs ───────────── */

export interface TabItem<T extends string> {
  value: T;
  label: ReactNode;
  count?: number;
  icon?: LucideIcon;
}

/** Underlined tabs with a sliding indicator. Scrollable when there are many. */
export function Tabs<T extends string>({
  items,
  value,
  onChange,
  className,
  ariaLabel,
}: {
  items: Array<TabItem<T>>;
  value: T;
  onChange: (value: T) => void;
  className?: string;
  ariaLabel?: string;
}) {
  const layoutId = useId();
  return (
    <div role="tablist" aria-label={ariaLabel} className={cn('no-scrollbar flex gap-1 overflow-x-auto border-b border-line', className)}>
      {items.map((item) => {
        const active = item.value === value;
        return (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.value)}
            className={cn(
              'relative shrink-0 px-3 py-2.5 text-sm font-medium whitespace-nowrap transition-colors duration-200 outline-none focus-visible:ring-2 focus-visible:ring-foreground rounded-t-sm',
              active ? 'text-foreground' : 'text-muted hover:text-foreground',
            )}
          >
            <span className="flex items-center gap-1.5 [&_svg]:size-4">
              {item.icon && <item.icon aria-hidden />}
              {item.label}
              {item.count !== undefined && (
                <span
                  className={cn(
                    'ml-0.5 grid min-w-5 place-items-center rounded-full px-1.5 text-[11px] leading-[18px] font-medium tabular',
                    active ? 'bg-ink text-ink-foreground' : 'bg-surface-3 text-muted',
                  )}
                >
                  {item.count}
                </span>
              )}
            </span>
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={{ type: 'spring', stiffness: 520, damping: 42 }}
                className="absolute inset-x-1 -bottom-px h-0.5 rounded-full bg-foreground"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

/* ───────────── Progress ───────────── */

export function Progress({
  value,
  tone = 'neutral',
  className,
  size = 'md',
  label,
}: {
  /** 0 – 100 */
  value: number;
  tone?: Tone;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  label?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  const tones: Record<Tone, string> = {
    neutral: 'bg-foreground',
    info: 'bg-info',
    success: 'bg-success',
    danger: 'bg-danger',
    warning: 'bg-warning',
  };
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cn('w-full overflow-hidden rounded-full bg-surface-3', size === 'sm' ? 'h-1' : size === 'lg' ? 'h-3' : 'h-2', className)}
    >
      <div className={cn('h-full rounded-full transition-[width] duration-500 ease-out', tones[tone])} style={{ width: `${clamped}%` }} />
    </div>
  );
}

/** Circular progress with an animated stroke. */
export function Ring({
  value,
  size = 72,
  stroke = 6,
  tone = 'neutral',
  children,
  className,
  label,
}: {
  value: number;
  size?: number;
  stroke?: number;
  tone?: Tone;
  children?: ReactNode;
  className?: string;
  label?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const tones: Record<Tone, string> = {
    neutral: 'stroke-foreground',
    info: 'stroke-info',
    success: 'stroke-success',
    danger: 'stroke-danger',
    warning: 'stroke-warning',
  };
  return (
    <div
      role="img"
      aria-label={label ?? `${Math.round(clamped)} percent`}
      className={cn('relative inline-grid shrink-0 place-items-center', className)}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={stroke} className="stroke-surface-3" />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          className={cn(tones[tone])}
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: circumference * (1 - clamped / 100) }}
          transition={{ type: 'spring', stiffness: 70, damping: 20, delay: 0.15 }}
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center">{children}</span>
    </div>
  );
}

/* ───────────── Loading + empty states ───────────── */

export function Spinner({ className, size = 20 }: { className?: string; size?: number }) {
  return <LoaderCircle aria-label="Loading" className={cn('animate-spin text-muted', className)} style={{ width: size, height: size }} />;
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn('skeleton', className)} />;
}

export function PageLoader({ label = 'Loading…' }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" className="flex min-h-40 flex-1 flex-col items-center justify-center gap-3 py-16">
      <Spinner size={24} />
      <span className="text-xs font-medium text-muted">{label}</span>
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
  compact,
}: {
  icon?: LucideIcon;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
  compact?: boolean;
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 text-center', compact ? 'py-10' : 'py-16', className)}>
      <span className="grid size-14 place-items-center rounded-2xl border border-line bg-surface-2 text-muted [&_svg]:size-6">
        {Icon ? <Icon aria-hidden strokeWidth={1.75} /> : <SearchX aria-hidden strokeWidth={1.75} />}
      </span>
      <h3 className="mt-4 text-[15px] font-semibold text-foreground">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm leading-6 text-muted">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/* ───────────── Dropdown menu ───────────── */

export interface MenuItem {
  label: ReactNode;
  icon?: LucideIcon;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
  /** Right aligned hint such as a keyboard shortcut. */
  hint?: ReactNode;
}

export function Menu({
  trigger,
  items,
  align = 'end',
  header,
  className,
}: {
  trigger: (props: { open: boolean; toggle: () => void }) => ReactNode;
  items: (MenuItem | 'separator')[];
  align?: 'start' | 'end';
  header?: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const isDesktop = useMediaQuery('(min-width: 640px)');
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    const place = () => {
      const rect = rootRef.current?.getBoundingClientRect();
      if (!rect) return;
      const width = 224;
      const margin = 8;
      const left = align === 'end' ? rect.right - width : rect.left;
      setPos({
        top: Math.min(rect.bottom + 6, window.innerHeight - 8),
        left: Math.max(margin, Math.min(left, window.innerWidth - width - margin)),
      });
    };
    place();
    const close = () => setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('resize', place);
    window.addEventListener('scroll', close, true);
    document.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', close, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, align]);

  return (
    <>
      <div ref={rootRef} className={cn('inline-flex', className)}>
        {trigger({ open, toggle: () => setOpen((o) => !o) })}
      </div>
      <AnimatePresence>
        {open && (
          <>
            {createPortal(
              <button
                type="button"
                aria-label="Close menu"
                tabIndex={-1}
                className="fixed inset-0 z-[60] cursor-default"
                onClick={() => setOpen(false)}
              />,
              document.body,
            )}
            {isDesktop &&
              createPortal(
                <motion.div
                  ref={panelRef}
                  role="menu"
                  initial={{ opacity: 0, scale: 0.96, y: -4 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96, y: -4 }}
                  transition={{ duration: 0.16, ease: 'easeOut' }}
                  style={{ top: pos?.top ?? 0, left: pos?.left ?? 0, width: 224 }}
                  className="fixed z-[61] rounded-lg border border-line bg-surface p-1 shadow-float"
                >
                  {header && <div className="px-2.5 pt-2 pb-1.5 text-xs font-medium text-muted">{header}</div>}
                  {items.map((item, i) =>
                    item === 'separator' ? (
                      <div key={`sep-${i}`} className="my-1 h-px bg-line" />
                    ) : (
                      <MenuRow key={i} item={item} onSelect={() => setOpen(false)} />
                    ),
                  )}
                </motion.div>,
                document.body,
              )}
            {!isDesktop &&
              createPortal(
                <>
                  <motion.button
                    type="button"
                    aria-label="Close menu"
                    tabIndex={-1}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="fixed inset-0 z-[60] bg-[var(--scrim)]"
                    onClick={() => setOpen(false)}
                  />
                  <motion.div
                    role="menu"
                    initial={{ y: '100%' }}
                    animate={{ y: 0 }}
                    exit={{ y: '100%' }}
                    transition={{ type: 'spring', stiffness: 420, damping: 36 }}
                    className="fixed inset-x-0 bottom-0 z-[61] rounded-t-2xl bg-surface p-2 pb-[max(env(safe-area-inset-bottom),12px)] shadow-float"
                  >
                    {header && <div className="px-3 pt-2 pb-1.5 text-center text-xs font-medium text-muted">{header}</div>}
                    {items.map((item, i) =>
                      item === 'separator' ? (
                        <div key={`sep-${i}`} className="my-1 h-px bg-line" />
                      ) : (
                        <MenuRow key={i} item={item} onSelect={() => setOpen(false)} />
                      ),
                    )}
                  </motion.div>
                </>,
                document.body,
              )}
          </>
        )}
      </AnimatePresence>
    </>
  );
}

function MenuRow({ item, onSelect }: { item: MenuItem; onSelect: () => void }) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={item.disabled}
      onClick={() => {
        onSelect();
        item.onSelect();
      }}
      className={cn(
        'flex w-full items-center gap-3 rounded-md px-2.5 py-2.5 text-left text-sm outline-none transition-colors duration-150 focus-visible:bg-surface-2 disabled:opacity-45 sm:py-2',
        item.danger ? 'text-danger hover:bg-danger-soft focus-visible:bg-danger-soft' : 'text-foreground hover:bg-surface-2',
      )}
    >
      {item.icon && <item.icon aria-hidden className="size-4 shrink-0" />}
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      {item.hint && <span className="shrink-0 text-xs text-muted">{item.hint}</span>}
    </button>
  );
}

