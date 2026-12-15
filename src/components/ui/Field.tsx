import { useId, useState, type ComponentPropsWithRef, type ReactNode } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { cn } from '@/lib/cn';

const fieldBase =
  'w-full rounded-md border bg-surface text-foreground outline-none transition-[border-color,box-shadow,background-color] duration-200 placeholder:text-muted-2 disabled:cursor-not-allowed disabled:opacity-55 read-only:opacity-55';

const fieldFocus = 'focus:border-foreground focus:ring-[3px] focus:ring-foreground/10';
const fieldInvalid = 'border-danger focus:border-danger focus:ring-danger/15';

export interface FieldProps {
  label?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  htmlFor?: string;
  className?: string;
  /** Extra content rendered on the label row (right aligned), e.g. "Forgot password?" */
  labelExtra?: ReactNode;
  children: ReactNode;
}

/** Label + control + hint/error, with a stable id wired through `htmlFor`. */
export function Field({ label, hint, error, required, htmlFor, className, labelExtra, children }: FieldProps) {
  return (
    <div className={cn('space-y-1.5', className)}>
      {(label || labelExtra) && (
        <div className="flex items-center justify-between gap-3">
          {label ? (
            <label htmlFor={htmlFor} className="text-[13px] font-medium text-foreground">
              {label}
              {required && <span className="ml-0.5 text-danger" aria-hidden>*</span>}
            </label>
          ) : (
            <span />
          )}
          {labelExtra}
        </div>
      )}
      {children}
      {error ? (
        <p role="alert" className="animate-slide-down text-xs font-medium text-danger">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

export interface InputProps extends ComponentPropsWithRef<'input'> {
  invalid?: boolean;
  /** Leading icon. */
  icon?: ReactNode;
}

export const Input = ({ invalid, icon, className, id, ...rest }: InputProps) => {
  const autoId = useId();
  const inputId = id ?? autoId;
  return (
    <div className="relative">
      {icon && (
        <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-2 [&_svg]:size-4">
          {icon}
        </span>
      )}
      <input
        id={inputId}
        aria-invalid={invalid || undefined}
        className={cn(
          fieldBase,
          'h-10 px-3 text-[15px]',
          icon && 'pl-9',
          fieldFocus,
          invalid && fieldInvalid,
          className,
        )}
        {...rest}
      />
    </div>
  );
};

export const Textarea = ({ invalid, className, ...rest }: ComponentPropsWithRef<'textarea'> & { invalid?: boolean }) => (
  <textarea
    aria-invalid={invalid || undefined}
    className={cn(fieldBase, 'min-h-24 resize-y px-3 py-2 text-[15px] leading-relaxed', fieldFocus, invalid && fieldInvalid, className)}
    {...rest}
  />
);

export interface PasswordInputProps extends Omit<InputProps, 'type'> {}

export const PasswordInput = ({ className, ...rest }: PasswordInputProps) => {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Input type={visible ? 'text' : 'password'} className={cn('pr-10', className)} autoComplete="new-password" {...rest} />
      <button
        type="button"
        tabIndex={-1}
        aria-label={visible ? 'Hide password' : 'Show password'}
        onClick={() => setVisible((v) => !v)}
        className="absolute top-1/2 right-2 -translate-y-1/2 rounded-xs p-1.5 text-muted transition-colors hover:text-foreground [&_svg]:size-4"
      >
        {visible ? <EyeOff /> : <Eye />}
      </button>
    </div>
  );
};

/** Selected native `<select>` — reliable on mobile keyboards and screen readers. */
export const Select = ({ className, invalid, children, ...rest }: ComponentPropsWithRef<'select'> & { invalid?: boolean }) => (
  <div className="relative">
    <select
      aria-invalid={invalid || undefined}
      className={cn(
        fieldBase,
        'h-10 appearance-none pr-9 pl-3 text-sm',
        'focus:border-foreground focus:ring-[3px] focus:ring-foreground/10',
        invalid && fieldInvalid,
        className,
      )}
      {...rest}
    >
      {children}
    </select>
    <svg className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="m6 9 6 6 6-6" />
    </svg>
  </div>
);
