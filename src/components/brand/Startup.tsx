import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { LogoMark } from './Logo';

const WORD = 'QnSolv'.split('');
const TOTAL_MS = 2500;

export interface StartupProps {
  /** Called once the intro has finished (or been skipped). */
  onDone: () => void;
}

/**
 * The QnSolv start animation: the mark draws itself, the wordmark rises letter by
 * letter, then everything hands over to the app. A tap or key skips ahead.
 */
export function Startup({ onDone }: StartupProps) {
  const [leaving, setLeaving] = useState(false);
  const [gone, setGone] = useState(false);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(finish, reduce ? 500 : TOTAL_MS);

    function finish() {
      setLeaving(true);
      window.setTimeout(() => {
        setGone(true);
        doneRef.current();
      }, 420);
    }

    const onSkip = (event: Event) => {
      if (event.type === 'keydown' && (event as KeyboardEvent).key !== 'Enter' && (event as KeyboardEvent).key !== ' ') return;
      window.clearTimeout(timer);
      finish();
      window.removeEventListener('pointerdown', onSkip);
      window.removeEventListener('keydown', onSkip);
    };
    window.addEventListener('pointerdown', onSkip);
    window.addEventListener('keydown', onSkip);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerdown', onSkip);
      window.removeEventListener('keydown', onSkip);
    };
  }, []);

  return (
    <AnimatePresence>
      {!gone && (
        <motion.div
          aria-hidden={leaving}
          className="fixed inset-0 z-[100] grid place-items-center bg-background text-foreground"
          initial={false}
          animate={leaving ? { opacity: 0, scale: 1.03 } : { opacity: 1, scale: 1 }}
          transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
        >
          {/* soft monochrome halo behind the mark */}
          <motion.div
            className="pointer-events-none absolute size-[520px] max-w-[140vw] rounded-full opacity-70"
            style={{ background: 'radial-gradient(circle, var(--surface-2) 0%, transparent 62%)' }}
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: leaving ? 1.15 : 1, opacity: leaving ? 0 : 0.7 }}
            transition={{ duration: 1.2, ease: 'easeOut' }}
          />
          <div className="relative flex flex-col items-center">
            <LogoMark size={104} animate />
            <div className="mt-7 flex overflow-hidden" aria-label="QnSolv" role="img">
              {WORD.map((letter, i) => (
                <motion.span
                  key={`${letter}-${i}`}
                  initial={{ y: '110%', opacity: 0 }}
                  animate={leaving ? { y: '-30%', opacity: 0 } : { y: '0%', opacity: 1 }}
                  transition={{ y: { delay: leaving ? 0.02 * i : 1.05 + i * 0.045, duration: 0.5, ease: [0.22, 1, 0.36, 1] }, opacity: { delay: leaving ? 0.02 * i : 1.05 + i * 0.045, duration: 0.3 } }}
                  className={i >= 2 ? 'pr-px text-[44px] leading-[1.1] font-semibold tracking-[-0.04em] text-muted' : 'pr-px text-[44px] leading-[1.1] font-semibold tracking-[-0.04em] text-foreground'}
                >
                  {letter}
                </motion.span>
              ))}
            </div>
            <motion.p
              initial={{ opacity: 0, y: 6 }}
              animate={leaving ? { opacity: 0, y: -6 } : { opacity: 1, y: 0 }}
              transition={{ delay: leaving ? 0.05 : 1.55, duration: 0.5 }}
              className="mt-2.5 text-sm font-medium tracking-wide text-muted"
            >
              Questions, solved.
            </motion.p>
            <motion.span
              className="mt-10 block text-xs text-muted-2"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 2.1, duration: 0.4 }}
            >
              Tap to continue
            </motion.span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
