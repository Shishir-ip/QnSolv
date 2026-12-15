import type { ComponentPropsWithRef, ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';

/* ───────────── Card ───────────── */

export function Card({ className, interactive, ...rest }: ComponentPropsWithRef<'div'> & { interactive?: boolean }) {
  return (
    <div
      className={cn(
        'rounded-xl border border-line bg-surface shadow-card',
        interactive && 'transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-px hover:border-line-strong active:translate-y-0',
        className,
      )}
      {...rest}
    />
  );
}

export function CardHeader({ className, ...rest }: ComponentPropsWithRef<'div'>) {
  return <div className={cn('flex flex-wrap items-start justify-between gap-3 p-5 pb-3', className)} {...rest} />;
}

export function CardTitle({ className, ...rest }: ComponentPropsWithRef<'h3'>) {
  return <h3 className={cn('text-[15px] leading-6 font-semibold tracking-[-0.01em] text-foreground', className)} {...rest} />;
}

export function CardDescription({ className, ...rest }: ComponentPropsWithRef<'p'>) {
  return <p className={cn('mt-0.5 text-[13px] leading-5 text-muted', className)} {...rest} />;
}

export function CardContent({ className, ...rest }: ComponentPropsWithRef<'div'>) {
  return <div className={cn('p-5 pt-3', className)} {...rest} />;
}

export function CardFooter({ className, ...rest }: ComponentPropsWithRef<'div'>) {
  return <div className={cn('flex flex-wrap items-center gap-2 border-t border-line p-4', className)} {...rest} />;
}

/* ───────────── Stat card ───────────── */

export type Tone = 'neutral' | 'info' | 'success' | 'danger' | 'warning';

export interface StatCardProps {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: LucideIcon;
  tone?: Tone;
  className?: string;
  onClick?: () => void;
}

const toneStyles: Record<Tone, string> = {
  neutral: 'bg-surface-3 text-foreground',
  info: 'bg-info-soft text-info',
  success: 'bg-success-soft text-success',
  danger: 'bg-danger-soft text-danger',
  warning: 'bg-warning-soft text-warning',
};

export function StatCard({ label, value, hint, icon: Icon, tone = 'neutral', className, onClick }: StatCardProps) {
  const Comp = onClick ? 'button' : 'div';
  return (
    <Comp
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cn(
        'relative overflow-hidden rounded-xl border border-line bg-surface p-4 text-left shadow-card',
        onClick && 'transition-[transform,border-color] duration-200 hover:-translate-y-px hover:border-line-strong active:translate-y-0',
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium tracking-wide text-muted uppercase">{label}</p>
          <p className="mt-1.5 text-2xl font-semibold tracking-[-0.02em] text-foreground tabular">{value}</p>
        </div>
        {Icon && (
          <span className={cn('grid size-9 shrink-0 place-items-center rounded-lg [&_svg]:size-[18px]', toneStyles[tone])}>
            <Icon aria-hidden />
          </span>
        )}
      </div>
      {hint && <p className="mt-2 text-xs text-muted">{hint}</p>}
    </Comp>
  );
}

/* ───────────── Section header ───────────── */

export function SectionHeading({
  title,
  description,
  action,
  className,
  as: Tag = 'h2',
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
  as?: 'h1' | 'h2' | 'h3';
}) {
  return (
    <div className={cn('flex flex-wrap items-end justify-between gap-3', className)}>
      <div className="min-w-0">
        <Tag className="text-xl leading-7 font-semibold tracking-[-0.02em] text-foreground md:text-2xl md:leading-8">{title}</Tag>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function Divider({ className, label }: { className?: string; label?: ReactNode }) {
  if (!label) return <hr className={cn('border-t border-line', className)} />;
  return (
    <div className={cn('flex items-center gap-3 text-xs text-muted', className)}>
      <hr className="flex-1 border-t border-line" />
      {label}
      <hr className="flex-1 border-t border-line" />
    </div>
  );
}
