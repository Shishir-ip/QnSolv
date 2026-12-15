import type { ComponentPropsWithRef, ReactNode } from 'react';
import { LoaderCircle } from 'lucide-react';
import { cn } from '@/lib/cn';
import { hapticTap } from '@/lib/haptics';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'danger-ghost' | 'link';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon' | 'icon-sm';

const base =
  'relative inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap rounded-md font-medium transition-[background-color,color,border-color,opacity,transform,filter] duration-200 ease-out outline-none focus-visible:ring-2 focus-visible:ring-foreground focus-visible:ring-offset-2 focus-visible:ring-offset-background active:scale-[0.975] disabled:pointer-events-none disabled:opacity-45 aria-busy:[&>svg]:hidden aria-busy:[&_img]:hidden';

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-ink text-ink-foreground hover:bg-ink-hover',
  secondary: 'border border-line bg-surface text-foreground hover:border-line-strong hover:bg-surface-2',
  ghost: 'text-foreground hover:bg-surface-2',
  danger: 'bg-danger text-white hover:brightness-110',
  'danger-ghost': 'text-danger hover:bg-danger-soft',
  link: 'text-info underline-offset-4 hover:underline active:scale-100',
};

const sizes: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-[13px] [&_svg]:size-4',
  md: 'h-10 px-4 text-sm [&_svg]:size-4',
  lg: 'h-12 px-6 text-base [&_svg]:size-5',
  icon: 'h-10 w-10 [&_svg]:size-5',
  'icon-sm': 'h-8 w-8 [&_svg]:size-4',
};

export interface ButtonProps extends ComponentPropsWithRef<'button'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Shows a spinner in place of the leading icon and blocks interaction. */
  loading?: boolean;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  className,
  children,
  disabled,
  type = 'button',
  onClick,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      onClick={(event) => {
        void hapticTap();
        onClick?.(event);
      }}
      className={cn(base, variants[variant], sizes[size], className)}
      {...rest}
    >
      {loading && <LoaderCircle className="animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

/** Class string for styling a router link (or anchor) exactly like a Button. */
export function buttonLinkClass(variant: ButtonVariant = 'primary', size: ButtonSize = 'md', className?: string): string {
  return cn(base, variants[variant], sizes[size], className);
}

/** Square button for a single icon. Always pass `aria-label`. */
export function IconButton({ variant = 'ghost', size = 'icon', className, ...rest }: ButtonProps) {
  return <Button variant={variant} size={size} className={className} {...rest} />;
}

/** Inline text with an action, used inside paragraphs and empty states. */
export function TextButton({ className, ...rest }: ComponentPropsWithRef<'button'>) {
  return (
    <button
      type="button"
      className={cn('rounded-xs font-medium text-info underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-foreground',
        className)}
      {...rest}
    />
  );
}

export function ButtonGroup({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('flex items-center gap-2', className)}>{children}</div>;
}
