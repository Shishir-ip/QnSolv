import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Compass } from 'lucide-react';
import { useAuth } from '@/stores/authStore';
import { homeFor } from '@/features/shell/nav';
import { LogoMark } from '@/components/brand/Logo';
import { Button, buttonLinkClass } from '@/components/ui/Button';
import { useDocumentTitle } from '@/lib/hooks';

export function NotFoundPage() {
  useDocumentTitle('Page not found');
  const navigate = useNavigate();
  const role = useAuth((s) => s.record?.role);

  return (
    <div className="flex flex-col items-center justify-center px-6 py-20 text-center">
      <span className="relative grid size-20 place-items-center rounded-3xl border border-line bg-surface-2 text-foreground">
        <LogoMark size={40} />
        <span className="absolute -right-2 -bottom-2 grid size-8 place-items-center rounded-full bg-ink text-ink-foreground">
          <Compass className="size-4" aria-hidden />
        </span>
      </span>
      <p className="mt-6 text-xs font-semibold tracking-[0.2em] text-muted uppercase">Error 404</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-[-0.02em] text-foreground">This page wandered off</h1>
      <p className="mt-2 max-w-sm text-sm leading-6 text-muted">
        The link may be old, or the page may have moved. Everything you need is still a click away.
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
        <Link to={homeFor(role)} className={buttonLinkClass('primary', 'md')}>
          Back to my dashboard
        </Link>
        <Button variant="secondary" onClick={() => navigate(-1)}>
          <ArrowLeft aria-hidden /> Go back
        </Button>
      </div>
    </div>
  );
}

export default NotFoundPage;