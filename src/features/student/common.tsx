import { useEffect, useState, type ReactNode } from 'react';
import { animate, useReducedMotion } from 'motion/react';
import { CircleAlert, RefreshCw, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/Navigation';

const whole = (value: number) => String(Math.round(value));

/** A number that counts up to its target — used for scores and ranks. */
export function CountUp({ to, format = whole, className }: { to: number; format?: (value: number) => string; className?: string }) {
  const [value, setValue] = useState(0);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (reduceMotion) {
      setValue(to);
      return;
    }
    const controls = animate(0, to, {
      duration: 0.9,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (latest) => setValue(latest),
    });
    return () => controls.stop();
  }, [to, reduceMotion]);

  return <span className={className}>{format(value)}</span>;
}

/** Shown instead of a list when the data could not be read. */
export function LoadFailed({ title, message, onRetry, action }: { title: string; message: ReactNode; onRetry?: () => void; action?: ReactNode }) {
  return (
    <Card>
      <EmptyState
        icon={CircleAlert}
        title={title}
        description={message}
        action={
          onRetry ? (
            <Button variant="secondary" onClick={onRetry}>
              <RefreshCw aria-hidden /> Try again
            </Button>
          ) : (
            action
          )
        }
      />
    </Card>
  );
}

/** Connectivity notice for screens that keep working from cached data. */
export function OfflineBanner({ text }: { text: string }) {
  return (
    <div role="status" className="flex items-center gap-3 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-foreground">
      <WifiOff className="size-4 shrink-0 text-warning" aria-hidden />
      <span>{text}</span>
    </div>
  );
}
