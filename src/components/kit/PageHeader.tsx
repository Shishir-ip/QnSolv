import type { ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { cn } from '@/lib/cn';

export interface PageHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  /** Back arrow on phones (and optionally on desktop). */
  back?: boolean | string;
  /** Right-aligned actions. */
  actions?: ReactNode;
  className?: string;
  /** Smaller, tighter variant for sub-pages. */
  compact?: boolean;
}

/** Title row used at the top of every page. */
export function PageHeader({ title, description, back, actions, className, compact }: PageHeaderProps) {
  const navigate = useNavigate();
  const backTo = typeof back === 'string' ? back : -1;

  return (
    <header className={cn('flex flex-wrap items-start justify-between gap-x-4 gap-y-3', className)}>
      <div className="flex min-w-0 items-start gap-3">
        {back && (
          <button
            type="button"
            aria-label="Back"
            onClick={() => (typeof backTo === 'string' ? navigate(backTo) : navigate(backTo))}
            className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-full border border-line bg-surface text-foreground transition-colors hover:bg-surface-2 lg:hidden [&_svg]:size-4"
          >
            <ChevronLeft />
          </button>
        )}
        <div className="min-w-0">
          <h1 className={cn('font-semibold tracking-[-0.025em] text-balance text-foreground', compact ? 'text-xl leading-7' : 'text-2xl leading-8 md:text-[28px] md:leading-9')}>
            {title}
          </h1>
          {description && <div className="mt-1 max-w-2xl text-sm leading-6 text-muted">{description}</div>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
