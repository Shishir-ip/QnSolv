import { cn } from '@/lib/cn';

/** Brand marks that icon libraries no longer ship, drawn to match QnSolv's stroke style. */
export function GithubIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={cn('size-4', className)} aria-hidden="true">
      <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.55v-2.15c-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.19 1.76 1.19 1.03 1.76 2.69 1.25 3.35.96.1-.75.4-1.25.72-1.54-2.55-.29-5.23-1.28-5.23-5.68 0-1.25.45-2.28 1.19-3.08-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.8 1.19 1.83 1.19 3.08 0 4.41-2.69 5.38-5.25 5.67.41.36.77 1.05.77 2.13v3.16c0 .3.21.67.8.55A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
    </svg>
  );
}

export function InstagramIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={cn('size-4', className)} aria-hidden="true">
      <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
    </svg>
  );
}

export function FacebookIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={cn('size-4', className)} aria-hidden="true">
      <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
    </svg>
  );
}

export function AndroidIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={cn('size-5', className)} aria-hidden="true">
      <path d="M17.6 9.48H6.4c-.33 0-.6.27-.6.6v7.32c0 .33.27.6.6.6h1.6v2.4a1.2 1.2 0 0 0 2.4 0v-2.4h3.2v2.4a1.2 1.2 0 0 0 2.4 0v-2.4h1.6c.33 0 .6-.27.6-.6v-7.32a.6.6 0 0 0-.6-.6Zm-11.2.12a1.6 1.6 0 0 0-1.6 1.6v4.4a1.6 1.6 0 0 0 3.2 0v-4.4a1.6 1.6 0 0 0-1.6-1.6Zm12.8 0a1.6 1.6 0 0 0-1.6 1.6v4.4a1.6 1.6 0 0 0 3.2 0v-4.4a1.6 1.6 0 0 0-1.6-1.6ZM15.2 3.2l.9-1.5a.3.3 0 0 0-.52-.31l-.93 1.54a6.3 6.3 0 0 0-5.3 0L7.42 1.4a.3.3 0 1 0-.52.3l.9 1.5A5.4 5.4 0 0 0 5.2 8.28h13.6a5.4 5.4 0 0 0-3.6-5.08ZM8.8 6.38a.6.6 0 1 1 0-1.2.6.6 0 0 1 0 1.2Zm6.4 0a.6.6 0 1 1 0-1.2.6.6 0 0 1 0 1.2Z" />
    </svg>
  );
}
