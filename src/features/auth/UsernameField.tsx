import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, LoaderCircle, X } from 'lucide-react';
import { normalizeUsername, usernameSuggestions, validateUsername } from '@shared/account';
import { LIMITS } from '@shared/constants';
import { useDebouncedValue } from '@/lib/hooks';
import { cn } from '@/lib/cn';
import { isUsernameTaken } from '@/data/onboarding';
import { Field } from '@/components/ui/Field';

export type UsernameStatus = 'empty' | 'invalid' | 'checking' | 'available' | 'taken';

export interface UsernameFieldProps {
  value: string;
  onChange: (value: string) => void;
  /** Reports the current usability of the value whenever it changes. */
  onValidityChange?: (valid: boolean, normalized: string) => void;
  label?: string;
  hint?: string;
  disabled?: boolean;
  /** Force the "taken" state (after the server rejected a claim). */
  forcedTaken?: string | null;
  className?: string;
  autoFocus?: boolean;
}

/**
 * Username input with live availability checking.
 * A taken name shakes, turns red and slides in suggestions; a free name pops a green check.
 */
export function UsernameField({
  value,
  onChange,
  onValidityChange,
  label = 'Username',
  hint,
  disabled,
  forcedTaken,
  className,
  autoFocus,
}: UsernameFieldProps) {
  const [takenSuggestions, setTakenSuggestions] = useState<string[]>([]);
  const [shakeKey, setShakeKey] = useState(0);
  const lastReported = useRef('');
  const debounced = useDebouncedValue(value, 420);
  const normalized = normalizeUsername(debounced);

  const formatError = value.trim() ? validateUsername(value) : null;
  const normalizedLive = normalizeUsername(value);
  const [checked, setChecked] = useState<{ name: string; taken: boolean } | null>(null);

  useEffect(() => {
    let cancelled = false;
    // validateUsername returns an error string, or null when the name is well-formed.
    if (!normalized || validateUsername(normalized)) return;
    void isUsernameTaken(normalized).then((taken) => {
      if (!cancelled) setChecked({ name: normalized, taken });
    });
    return () => {
      cancelled = true;
    };
  }, [normalized]);

  // The server is the final authority: a rejected claim re-enters the taken state.
  useEffect(() => {
    if (forcedTaken) setShakeKey((k) => k + 1);
  }, [forcedTaken]);

  const formatInvalid = value.trim().length > 0 && !!formatError;
  const isReserved = formatError === 'This username is reserved';
  const taken = formatError ? false : forcedTaken === normalizedLive || (!!normalizedLive && checked?.name === normalizedLive && checked.taken);
  const available = !formatError && !taken && normalizedLive.length > 0 && checked?.name === normalizedLive && !checked.taken;
  // Anything well-formed that is not yet confirmed free is still checking — including
  // the debounce window before a lookup starts. Never fall through to "available".
  const checking = !formatError && !taken && !available && normalizedLive.length > 0;

  const status: UsernameStatus = !value.trim() ? 'empty' : formatError ? 'invalid' : checking ? 'checking' : taken ? 'taken' : 'available';

  useEffect(() => {
    const key = `${status}:${normalizedLive}`;
    if (key === lastReported.current) return;
    lastReported.current = key;
    onValidityChange?.(status === 'available', normalizedLive);
  }, [status, normalizedLive, onValidityChange]);

  useEffect(() => {
    if (taken && value) {
      setShakeKey((k) => k + 1);
      setTakenSuggestions(usernameSuggestions(value));
    }
  }, [taken, value]);

  const error = formatInvalid ? formatError : taken ? 'taken' : undefined;

  return (
    <Field
      label={label}
      htmlFor="username-input"
      className={className}
      error={
        taken ? (
          <span className="block">
            <motion.span key={shakeKey} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="flex items-center gap-1.5">
              <X className="size-3.5" strokeWidth={3} aria-hidden />
              <span>
                <span className="font-semibold">@{normalizedLive}</span> is already taken
              </span>
            </motion.span>
            {takenSuggestions.length > 0 && (
              <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.15 }} className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="mr-0.5 text-muted">Try:</span>
                {takenSuggestions.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    disabled={disabled}
                    onClick={() => onChange(suggestion)}
                    className="rounded-full border border-line bg-surface px-2.5 py-1 font-mono text-xs font-medium text-foreground transition-colors hover:border-foreground active:scale-95"
                  >
                    @{suggestion}
                  </button>
                ))}
              </motion.span>
            )}
          </span>
        ) : formatInvalid ? (
          formatError
        ) : undefined
      }
      hint={!error && hint ? hint : undefined}
    >
      <div key={`${shakeKey}`} className={cn('relative', taken && 'animate-shake')}>
        <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-base text-muted select-none">@</span>
        <input
          id="username-input"
          type="text"
          inputMode="text"
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="username"
          spellCheck={false}
          maxLength={LIMITS.usernameMaxLength + 2}
          value={value}
          disabled={disabled}
          autoFocus={autoFocus}
          onChange={(e) => onChange(e.target.value.replace(/\s+/g, '').slice(0, LIMITS.usernameMaxLength + 2))}
          placeholder="yourname"
          aria-invalid={!!error}
          aria-describedby="username-status"
          className={cn(
            'h-11 w-full rounded-lg border bg-surface pr-11 pl-8 text-[15px] font-medium outline-none transition-[border-color,box-shadow] duration-200 placeholder:font-normal placeholder:text-muted-2',
            'focus:ring-[3px]',
            error ? 'border-danger focus:border-danger focus:ring-danger/15' : 'border-line focus:border-foreground focus:ring-foreground/10',
          )}
        />
        <span id="username-status" className="absolute top-1/2 right-3 grid -translate-y-1/2 place-items-center" aria-live="polite">
          <AnimatePresence mode="wait" initial={false}>
            {checking && <motion.span key="spin" initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.6 }}><LoaderCircle className="size-4 animate-spin text-muted" /></motion.span>}
            {taken && (
              <motion.span key="x" initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: [0.4, 1.25, 1] }} exit={{ opacity: 0, scale: 0.6 }} transition={{ duration: 0.32 }} className="grid size-5 place-items-center rounded-full bg-danger text-white">
                <X className="size-3" strokeWidth={3.5} />
              </motion.span>
            )}
            {available && (
              <motion.span key="check" initial={{ opacity: 0, scale: 0.3 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.6 }} transition={{ type: 'spring', stiffness: 600, damping: 18, delay: 0.05 }} className="grid size-5 place-items-center rounded-full bg-success text-white">
                <Check className="size-3" strokeWidth={3.5} />
              </motion.span>
            )}
          </AnimatePresence>
        </span>
      </div>
      {status === 'available' && (
        <motion.p key="ok" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="flex items-center gap-1.5 text-xs font-medium text-success">
          <Check className="size-3.5" strokeWidth={3} aria-hidden /> @{normalizedLive} is available
        </motion.p>
      )}
      {isReserved && <p className="text-xs font-medium text-danger">{formatError}</p>}
    </Field>
  );
}
