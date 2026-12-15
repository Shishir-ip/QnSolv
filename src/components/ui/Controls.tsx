import { useId, type ComponentPropsWithRef, type ReactNode } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { motion } from 'motion/react';
import { cn } from '@/lib/cn';
import { hapticSelection } from '@/lib/haptics';

const boxBase =
  'grid size-5 shrink-0 place-items-center rounded-[5px] border transition-[background-color,border-color,color] duration-150';

/* ───────────── Checkbox ───────────── */

export interface CheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  invalid?: boolean;
  className?: string;
  name?: string;
}

export function Checkbox({ checked, onChange, label, description, disabled, invalid, className, name }: CheckboxProps) {
  const id = useId();
  const control = (
    <>
      <input
        id={id}
        type="checkbox"
        name={name}
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden
        className={cn(
          boxBase,
          'text-ink-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-foreground peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background',
          checked ? 'border-ink bg-ink' : 'border-line-strong bg-surface',
          invalid && !checked && 'border-danger',
          disabled && 'opacity-50',
        )}
      >
        {checked && (
          <Check strokeWidth={3} className="size-3.5" />
        )}
      </span>
    </>
  );

  if (!label) return <label className={cn('inline-flex cursor-pointer items-center', disabled && 'cursor-not-allowed', className)}>{control}</label>;

  return (
    <label className={cn('flex cursor-pointer items-start gap-3', disabled && 'cursor-not-allowed opacity-60', className)}>
      {control}
      <span className="min-w-0 space-y-0.5 pt-px">
        <span className="block text-sm leading-5 text-foreground">{label}</span>
        {description && <span className="block text-xs leading-5 text-muted">{description}</span>}
      </span>
    </label>
  );
}

/* ───────────── Radio card ───────────── */

export interface RadioCardProps {
  checked: boolean;
  onSelect: () => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  icon?: ReactNode;
  className?: string;
  name?: string;
  value?: string;
}

/** A large tappable choice with a radio indicator — used for role selection and exam options. */
export function RadioCard({ checked, onSelect, label, description, disabled, icon, className, name, value }: RadioCardProps) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      name={name}
      value={value}
      disabled={disabled}
      onClick={() => {
        void hapticSelection();
        onSelect();
      }}
      className={cn(
        'group relative flex w-full cursor-pointer items-center gap-3 rounded-lg border p-3.5 text-left outline-none transition-[border-color,background-color,box-shadow] duration-200',
        'focus-visible:ring-2 focus-visible:ring-foreground focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        'active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-55',
        checked ? 'border-foreground bg-surface-2 shadow-[inset_0_0_0_1px_var(--foreground)]' : 'border-line bg-surface hover:border-line-strong hover:bg-surface-2/60',
        className,
      )}
    >
      {icon && (
        <span className={cn('grid size-9 shrink-0 place-items-center rounded-md [&_svg]:size-[18px]', checked ? 'bg-ink text-ink-foreground' : 'bg-surface-3 text-foreground')}>
          {icon}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-foreground">{label}</span>
        {description && <span className="mt-0.5 block text-xs leading-5 text-muted">{description}</span>}
      </span>
      <span
        aria-hidden
        className={cn('grid size-5 shrink-0 place-items-center rounded-full border transition-colors duration-200', checked ? 'border-foreground' : 'border-line-strong group-hover:border-muted-2')}
      >
        {checked && <motion.span layoutId={undefined} className="size-2.5 rounded-full bg-foreground" />}
      </span>
    </button>
  );
}

/* ───────────── Switch ───────────── */

export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  className?: string;
}

export function Switch({ checked, onChange, label, description, disabled, className }: SwitchProps) {
  const id = useId();
  const track = (
    <span
      aria-hidden
      className={cn(
        'relative inline-flex h-6 w-10.5 shrink-0 items-center rounded-full border transition-colors duration-200 ease-out',
        checked ? 'border-ink bg-ink' : 'border-line-strong bg-surface-3',
        disabled && 'opacity-50',
      )}
    >
      <motion.span
        transition={{ type: 'spring', stiffness: 520, damping: 34 }}
        animate={{ x: checked ? 17 : 2 }}
        className={cn('absolute top-[3px] left-0 size-[18px] rounded-full shadow-sm', checked ? 'bg-ink-foreground' : 'bg-white')}
      />
    </span>
  );

  if (!label) {
    return (
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => {
          void hapticSelection();
          onChange(!checked);
        }}
        className={cn('rounded-full outline-none focus-visible:ring-2 focus-visible:ring-foreground focus-visible:ring-offset-2 focus-visible:ring-offset-background', className)}
      >
        {track}
      </button>
    );
  }

  return (
    <div className={cn('flex items-center justify-between gap-4', className)}>
      <label htmlFor={id} className={cn('min-w-0', disabled && 'opacity-60')}>
        <span className="block text-sm font-medium text-foreground">{label}</span>
        {description && <span className="mt-0.5 block text-xs leading-5 text-muted">{description}</span>}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => {
          void hapticSelection();
          onChange(!checked);
        }}
        className="shrink-0 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-foreground focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed"
      >
        {track}
      </button>
    </div>
  );
}

/* ───────────── Segmented control ───────────── */

export interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
  icon?: ReactNode;
  disabled?: boolean;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  className,
  size = 'md',
  ariaLabel,
}: {
  options: Array<SegmentedOption<T>>;
  value: T;
  onChange: (value: T) => void;
  className?: string;
  size?: 'sm' | 'md';
  ariaLabel?: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn('inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-lg bg-surface-2 p-0.5 no-scrollbar', className)}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={option.disabled}
            onClick={() => {
              if (!active) {
                void hapticSelection();
                onChange(option.value);
              }
            }}
            className={cn(
              'relative shrink-0 rounded-[7px] font-medium transition-colors duration-200 outline-none focus-visible:ring-2 focus-visible:ring-foreground disabled:opacity-40 disabled:pointer-events-none',
              size === 'sm' ? 'h-7 px-2.5 text-xs' : 'h-8 px-3 text-[13px]',
              active ? 'text-ink-foreground' : 'text-muted hover:text-foreground',
              className,
            )}
          >
            {active && (
              <motion.span
                layoutId={`seg-${ariaLabel ?? 'group'}`}
                transition={{ type: 'spring', stiffness: 500, damping: 40 }}
                className="absolute inset-0 rounded-[7px] bg-ink shadow-sm"
              />
            )}
            <span className="relative z-10 flex items-center gap-1.5 [&_svg]:size-3.5">
              {option.icon}
              {option.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* ───────────── Native select trigger (for compact toolbars) ───────────── */

export function SelectButton({ className, children, ...rest }: ComponentPropsWithRef<'button'>) {
  return (
    <button
      type="button"
      className={cn(
        'inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 text-[13px] font-medium text-foreground outline-none transition-colors hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-foreground',
        className,
      )}
      {...rest}
    >
      {children}
      <ChevronDown className="size-3.5 text-muted" aria-hidden />
    </button>
  );
}
