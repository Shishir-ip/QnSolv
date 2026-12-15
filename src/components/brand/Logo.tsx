import { motion } from 'motion/react';
import { cn } from '@/lib/cn';

export const LOGO_VIEWBOX = '0 0 96 96';
/** Ring, tail, check — the three strokes the mark is drawn from. */
export const LOGO_PATHS = {
  ring: 'M48 11a37 37 0 1 0 0 74a37 37 0 1 0 0-74',
  tail: 'M74 74l15 15',
  check: 'M33 49l11 11 20-23',
} as const;

const ease = [0.65, 0, 0.35, 1] as const;

export interface LogoMarkProps {
  size?: number;
  className?: string;
  /** Draws the mark stroke by stroke when it mounts. */
  animate?: boolean;
}

/** The QnSolv mark: a Q whose inside is a check mark — a question, solved. */
export function LogoMark({ size = 40, className, animate = false }: LogoMarkProps) {
  if (!animate) {
    return (
      <svg width={size} height={size} viewBox={LOGO_VIEWBOX} fill="none" className={cn('shrink-0', className)} aria-hidden="true">
        <circle cx="48" cy="48" r="37" stroke="currentColor" strokeWidth="9" />
        <path d={LOGO_PATHS.tail} stroke="currentColor" strokeWidth="9" strokeLinecap="round" />
        <path d={LOGO_PATHS.check} stroke="currentColor" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }

  return (
    <motion.svg width={size} height={size} viewBox={LOGO_VIEWBOX} fill="none" className={cn('shrink-0', className)} aria-hidden="true">
      <motion.circle
        cx="48"
        cy="48"
        r="37"
        stroke="currentColor"
        strokeWidth="9"
        strokeLinecap="round"
        initial={{ pathLength: 0, opacity: 0 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ pathLength: { delay: 0.05, duration: 0.75, ease }, opacity: { delay: 0.05, duration: 0.1 } }}
      />
      <motion.path
        d={LOGO_PATHS.check}
        stroke="currentColor"
        strokeWidth="8"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={{ pathLength: 0, opacity: 0 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ pathLength: { delay: 0.6, duration: 0.45, ease }, opacity: { delay: 0.6, duration: 0.1 } }}
      />
      <motion.path
        d={LOGO_PATHS.tail}
        stroke="currentColor"
        strokeWidth="9"
        strokeLinecap="round"
        initial={{ pathLength: 0, opacity: 0 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ pathLength: { delay: 1.0, duration: 0.3, ease }, opacity: { delay: 1.0, duration: 0.1 } }}
      />
    </motion.svg>
  );
}

export interface LogoProps {
  size?: 'sm' | 'md' | 'lg';
  showText?: boolean;
  className?: string;
  animate?: boolean;
}

const dims = { sm: { mark: 24, text: 'text-[17px]' }, md: { mark: 32, text: 'text-[22px]' }, lg: { mark: 44, text: 'text-[32px]' } } as const;

/** Mark + wordmark. */
export function Logo({ size = 'md', showText = true, className, animate = false }: LogoProps) {
  const { mark, text } = dims[size];
  return (
    <span className={cn('inline-flex items-center gap-2 select-none', className)}>
      <LogoMark size={mark} animate={animate} />
      {showText && (
        <span className={cn('font-semibold tracking-[-0.035em] leading-none text-foreground', text)}>
          Qn<span className="text-muted">Solv</span>
        </span>
      )}
    </span>
  );
}
