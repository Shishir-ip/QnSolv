import type { ComponentPropsWithRef, ReactNode } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/cn';
import type { Tone } from './Card';

const badgeTones: Record<Tone, string> = {
  neutral: 'border border-line bg-surface-2 text-foreground',
  info: 'bg-info-soft text-info',
  success: 'bg-success-soft text-success',
  danger: 'bg-danger-soft text-danger',
  warning: 'bg-warning-soft text-warning',
};

/** Small status label. Colour is only used to carry meaning. */
export function Badge({
  tone = 'neutral',
  className,
  children,
  dot,
  ...rest
}: ComponentPropsWithRef<'span'> & { tone?: Tone; dot?: boolean }) {
  return (
    <span
      className={cn(
        'inline-flex h-[22px] shrink-0 items-center gap-1.5 rounded-full px-2 text-xs leading-none font-medium whitespace-nowrap',
        badgeTones[tone],
        className,
      )}
      {...rest}
    >
      {dot && <span className="size-1.5 rounded-full bg-current" aria-hidden />}
      {children}
    </span>
  );
}

/** Larger pill used for filters and selections. */
export function Chip({
  active,
  icon,
  onRemove,
  className,
  children,
  ...rest
}: ComponentPropsWithRef<'button'> & { active?: boolean; icon?: ReactNode; onRemove?: () => void }) {
  const removable = typeof onRemove === 'function';
  return (
    <span className={cn('inline-flex', className)}>
      <button
        type="button"
        aria-pressed={active}
        className={cn(
          'inline-flex h-8 max-w-full items-center gap-1.5 rounded-full border pr-3 pl-3 text-[13px] font-medium whitespace-nowrap transition-colors duration-200 outline-none focus-visible:ring-2 focus-visible:ring-foreground active:scale-[0.97]',
          active ? 'border-foreground bg-ink text-ink-foreground' : 'border-line bg-surface text-foreground hover:border-line-strong hover:bg-surface-2',
          removable && 'rounded-r-none',
        )}
        {...rest}
      >
        {icon && <span className="shrink-0 [&_svg]:size-3.5">{icon}</span>}
        <span className="truncate">{children}</span>
      </button>
      {removable && (
        <button
          type="button"
          aria-label={`Remove ${typeof children === 'string' ? children : 'item'}`}
          onClick={onRemove}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-r-full border border-l-0 border-line bg-surface text-muted transition-colors hover:border-line-strong hover:text-danger [&_svg]:size-3.5"
        >
          <X aria-hidden />
        </button>
      )}
    </span>
  );
}

export function Kbd({ className, ...rest }: ComponentPropsWithRef<'kbd'>) {
  return (
    <kbd
      className={cn(
        'inline-flex h-5 min-w-5 items-center justify-center rounded-[5px] border border-line bg-surface-2 px-1 font-sans text-[11px] font-medium text-muted',
        className,
      )}
      {...rest}
    />
  );
}
