import { AlertOctagon, Construction } from 'lucide-react';
import { PageHeader } from './PageHeader';

/** Temporary stand-in used while a screen is being built. */
export function PlaceholderPage({ title }: { title: string }) {
  return (
    <>
      <PageHeader title={title} />
      <div className="grid min-h-64 place-items-center rounded-xl border border-dashed border-line bg-surface-2/50 p-8 text-center">
        <div>
          <Construction className="mx-auto size-8 text-muted" aria-hidden />
          <p className="mt-3 text-sm font-medium text-foreground">{title}</p>
          <p className="mt-1 text-xs text-muted">This screen is being built.</p>
        </div>
      </div>
      <AlertOctagon className="sr-only" aria-hidden />
    </>
  );
}
