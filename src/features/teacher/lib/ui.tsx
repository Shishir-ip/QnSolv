/* Small building blocks shared by the teacher screens. Everything here is presentational. */
import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { ArrowDown, ArrowUp, ArrowUpDown, Check, ChevronDown, CircleAlert, Copy, Search, X } from 'lucide-react';
import type { ExamStatus, SubmissionStatus, Verdict } from '@shared/types';
import { cn } from '@/lib/cn';
import { copyText } from '@/lib/share';
import { formatPercent } from '@/lib/format';
import { useAuth } from '@/stores/authStore';
import { toast } from '@/stores/toastStore';
import { useMediaQuery } from '@/lib/hooks';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input, type InputProps } from '@/components/ui/Field';
import { Progress } from '@/components/ui/Navigation';
import { verdictMeta } from '@/components/exam';
import { Card, type Tone } from '@/components/ui/Card';
import { CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { bandOf, bandTone, examStatusMeta, submissionStatusMeta, type SortDir, type SortState } from './stats';

/* ───────────── motion ───────────── */

/** True when the user asked for less motion (system setting or in-app setting). */
export function useMotionOff(): boolean {
  const system = useMediaQuery('(prefers-reduced-motion: reduce)');
  const setting = useAuth((s) => s.record?.settings.reduceMotion ?? false);
  return system || setting;
}

interface FadeUpProps {
  children: ReactNode;
  /** Staggers entrance in a list; capped so long lists don't wait on the last row. */
  index?: number;
  className?: string;
  as?: 'div' | 'li';
}

/** Quiet entrance for list rows and cards. */
export function FadeUp({ children, index = 0, className, as = 'div' }: FadeUpProps) {
  const delay = Math.min(index, 8) * 0.035;
  if (useMotionOff()) return as === 'li' ? <li className={className}>{children}</li> : <div className={className}>{children}</div>;
  if (as === 'li') {
    return (
      <motion.li className={className} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.24, ease: 'easeOut', delay }}>
        {children}
      </motion.li>
    );
  }
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.24, ease: 'easeOut', delay }}>
      {children}
    </motion.div>
  );
}

/* ───────────── loading ───────────── */

/** Announces a loading region to screen readers and hides the decorative skeletons from them. */
export function Loading({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div role="status" aria-busy="true" aria-label={label} className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

export function DataError({ message, onRetry, title = 'Could not load this' }: { message: string; onRetry?: () => void; title?: string }) {
  return (
    <div role="alert" className="flex flex-col gap-3 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 sm:flex-row sm:items-center">
      <CircleAlert className="size-5 shrink-0 text-danger" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-danger">{title}</p>
        <p className="mt-0.5 text-[13px] leading-5 text-muted">{message}</p>
      </div>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry} className="bg-surface">
          Try again
        </Button>
      )}
    </div>
  );
}

/* ───────────── inputs ───────────── */

export function SearchInput({
  value,
  onChange,
  placeholder = 'Search',
  ariaLabel,
  className,
  autoFocus,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
  autoFocus?: boolean;
}) {
  return (
    <div className={cn('relative w-full sm:max-w-xs', className)}>
      <Input
        type="text"
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        aria-label={ariaLabel ?? placeholder}
        icon={<Search />}
        value={value}
        autoFocus={autoFocus}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="pr-11"
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => onChange('')}
          className="absolute top-0 right-0 grid h-10 w-10 place-items-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-foreground [&_svg]:size-4"
        >
          <X aria-hidden />
        </button>
      )}
    </div>
  );
}

export function SortSelect<T extends string>({
  value,
  onChange,
  options,
  label = 'Sort by',
  className,
}: {
  value: T;
  onChange: (next: T) => void;
  options: Array<{ value: T; label: string }>;
  label?: string;
  className?: string;
}) {
  return (
    <div className={cn('relative w-full sm:w-auto', className)}>
      <ArrowUpDown aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-2" />
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value as T)}
        className="h-10 w-full cursor-pointer appearance-none rounded-md border border-line bg-surface pr-9 pl-9 text-sm font-medium text-foreground outline-none transition-[border-color,box-shadow] duration-200 focus:border-foreground focus:ring-[3px] focus:ring-foreground/10 sm:w-auto"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted" />
    </div>
  );
}

/**
 * Numeric input that keeps what the user typed while they type. Controlled number inputs
 * otherwise force "0" into the box the moment it is cleared.
 */
export function NumberInput({
  value,
  onValue,
  integer = false,
  className,
  onFocus,
  onBlur,
  ...rest
}: Omit<InputProps, 'value' | 'onChange' | 'inputMode'> & { value: number; onValue: (next: number) => void; integer?: boolean }) {
  const [text, setText] = useState(String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setText(String(value));
  }, [value, focused]);

  return (
    <Input
      {...rest}
      inputMode={integer ? 'numeric' : 'decimal'}
      value={text}
      className={cn('tabular', className)}
      onFocus={(event) => {
        setFocused(true);
        onFocus?.(event);
      }}
      onBlur={(event) => {
        setFocused(false);
        onBlur?.(event);
      }}
      onChange={(event) => {
        setText(event.target.value);
        const next = Number(event.target.value);
        if (event.target.value.trim() && Number.isFinite(next)) onValue(integer ? Math.round(next) : next);
      }}
    />
  );
}

/* ───────────── small displays ───────────── */

/** Text and dot colours per tone; colour is only used where it carries meaning. */
export const toneText: Record<Tone, string> = {
  neutral: 'text-foreground',
  info: 'text-info',
  success: 'text-success',
  danger: 'text-danger',
  warning: 'text-warning',
};

export const toneBg: Record<Tone, string> = {
  neutral: 'bg-muted-2',
  info: 'bg-info',
  success: 'bg-success',
  danger: 'bg-danger',
  warning: 'bg-warning',
};

/* ───────────── verdicts ───────────── */

export const VERDICTS: Verdict[] = ['correct', 'partial', 'wrong', 'pending', 'unanswered'];

/** Dot colour per verdict. Partial and "to mark" share amber; the lighter dot is the one still waiting. */
export const verdictDot: Record<Verdict, string> = {
  correct: 'bg-success',
  partial: 'bg-warning',
  wrong: 'bg-danger',
  pending: 'bg-warning/50',
  unanswered: 'bg-muted-2',
};

export const emptyCounts = (): Record<Verdict, number> => ({ correct: 0, wrong: 0, partial: 0, pending: 0, unanswered: 0 });

/** "9 correct · 3 incorrect · …" — only the verdicts that actually occur. */
export function VerdictLegend({ counts, className }: { counts: Record<Verdict, number>; className?: string }) {
  const present = VERDICTS.filter((verdict) => counts[verdict] > 0);
  if (present.length === 0) return <p className={cn('text-xs text-muted', className)}>No attempts yet</p>;
  return (
    <ul className={cn('flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted', className)}>
      {present.map((verdict) => (
        <li key={verdict} className="flex items-center gap-1.5">
          <span className={cn('size-2 rounded-full', verdictDot[verdict])} aria-hidden />
          <span className="text-foreground tabular">
            {counts[verdict]} {verdictMeta[verdict].label.toLowerCase()}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Stacked bar of verdict shares. The caller supplies the total so zero-count verdicts never divide by it. */
export function VerdictBar({ counts, total, className }: { counts: Record<Verdict, number>; total: number; className?: string }) {
  return (
    <div aria-hidden className={cn('flex h-2 w-full overflow-hidden rounded-full bg-surface-3', className)}>
      {total > 0 &&
        VERDICTS.filter((verdict) => counts[verdict] > 0).map((verdict) => (
          <motion.span
            key={verdict}
            initial={{ width: 0 }}
            animate={{ width: `${(counts[verdict] / total) * 100}%` }}
            transition={{ duration: 0.3, ease: 'easeOut' }}
            className={cn('h-full', verdict === 'unanswered' ? 'bg-muted-2/60' : verdictDot[verdict])}
          />
        ))}
    </div>
  );
}

/** PageHeader modifier for pages with several actions: the title keeps its own row on phones. */
export const headerStacksOnPhones = 'max-sm:[&>div:first-child]:basis-full';

/** Icon with a text explanation on hover / focus, and the same text for screen readers. */
export function Tooltip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span tabIndex={0} className="group relative inline-flex cursor-help rounded-xs outline-none focus-visible:ring-2 focus-visible:ring-foreground">
      {children}
      <span className="sr-only">{label}</span>
      <span
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-2 w-max max-w-60 -translate-x-1/2 rounded-md bg-ink px-2.5 py-1.5 text-center text-xs leading-5 text-ink-foreground opacity-0 shadow-float transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
      >
        {label}
      </span>
    </span>
  );
}

export function CopyButton({ text, label, className }: { text: string; label: string; className?: string }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const id = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(id);
  }, [copied]);

  const run = async () => {
    if (await copyText(text)) setCopied(true);
    else toast.error('Could not copy', 'Your browser blocked clipboard access.');
  };

  return (
    <span className="relative inline-flex">
      <Button variant="ghost" size="icon" aria-label={copied ? 'Copied' : label} onClick={() => void run()} className={cn('text-muted hover:text-foreground', copied && 'text-success hover:text-success', className)}>
        {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
      </Button>
      <span className="sr-only" aria-live="polite">
        {copied ? 'Copied' : ''}
      </span>
    </span>
  );
}

export function SubmissionBadge({ status, className }: { status: SubmissionStatus; className?: string }) {
  const meta = submissionStatusMeta[status];
  return (
    <Badge tone={meta.tone} dot className={className}>
      {meta.label}
    </Badge>
  );
}

export function ExamBadge({ status, className }: { status: ExamStatus; className?: string }) {
  const meta = examStatusMeta[status];
  return (
    <Badge tone={meta.tone} dot className={className}>
      {meta.label}
    </Badge>
  );
}

/** Percent over a thin bar. The bar is coloured by score band so weak scores stand out at a glance. */
export function PercentBar({ percent, className, label = 'Score' }: { percent: number | null; className?: string; label?: string }) {
  const shown = percent === null ? null : Math.max(0, Math.min(100, percent));
  return (
    <div className={cn('min-w-20', className)}>
      <p className="text-sm font-medium text-foreground tabular">{shown === null ? '—' : formatPercent(shown)}</p>
      <Progress value={shown ?? 0} size="sm" tone={shown === null ? 'neutral' : bandTone[bandOf(shown)]} className="mt-1.5" label={label} />
    </div>
  );
}

export function StudentCell({
  name,
  username,
  publicId,
  photoURL,
  sub,
  to,
  ariaLabel,
  onClick,
  className,
}: {
  name: string;
  username: string;
  publicId: string;
  photoURL: string | null;
  /** Extra muted line under the handle, e.g. an email address. */
  sub?: ReactNode;
  /** Turns the identity into a link. */
  to?: string;
  /** Accessible name for the link, e.g. "Open results for Ana". */
  ariaLabel?: string;
  onClick?: () => void;
  className?: string;
}) {
  const body = (
    <>
      <Avatar name={name} src={photoURL} size="sm" />
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium text-foreground">{name}</span>
        <span className="block truncate text-xs text-muted">
          @{username} · #{publicId}
        </span>
        {sub && <span className="block truncate text-xs text-muted-2">{sub}</span>}
      </span>
    </>
  );
  const layout = 'flex min-w-0 max-w-64 items-center gap-3 text-left';
  if (!to) return <div className={cn(layout, className)}>{body}</div>;
  return (
    <Link to={to} aria-label={ariaLabel} onClick={onClick} className={cn(layout, 'group rounded-xs outline-none focus-visible:ring-2 focus-visible:ring-foreground', className)}>
      {body}
    </Link>
  );
}

/** Percent over time as a tiny line. Colour only says "getting better" or "getting worse". */
export function Sparkline({ values, tone = 'flat', label }: { values: number[]; tone?: 'flat' | 'up' | 'down'; label: string }) {
  const width = 96;
  const height = 28;
  const pad = 4;
  const count = values.length;
  if (count === 0) return <span className="text-xs text-muted-2">No scores yet</span>;

  const points = values.map((value, index) => {
    const x = count === 1 ? width / 2 : pad + (index / (count - 1)) * (width - pad * 2);
    const y = height - pad - (Math.max(0, Math.min(100, value)) / 100) * (height - pad * 2);
    return [x, y] as const;
  });
  const [lastX, lastY] = points[count - 1]!;
  const line = points.map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className={cn('h-7 w-24 shrink-0 overflow-visible', tone === 'up' ? 'text-success' : tone === 'down' ? 'text-danger' : 'text-muted-2')}
      role="img"
      aria-label={label}
    >
      <path
        d={count === 1 ? `M${width / 2 - 16} ${lastY} H${width / 2 + 16}` : line}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      <circle cx={lastX} cy={lastY} r="2.4" fill="currentColor" />
    </svg>
  );
}

export function SectionCard({
  title,
  description,
  action,
  children,
  className,
  bodyClassName,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <Card className={cn('flex min-w-0 flex-col', className)}>
      <CardHeader>
        <div className="min-w-0">
          <CardTitle>{title}</CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </div>
        {action}
      </CardHeader>
      <CardContent className={cn('flex-1', bodyClassName)}>{children}</CardContent>
    </Card>
  );
}

/** One label / value pair; render inside a `<dl>`. */
export function Metric({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium tracking-wide text-muted uppercase">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium text-foreground">{children}</dd>
    </div>
  );
}

/* ───────────── responsive table ───────────── */

export interface Column<T> {
  id: string;
  /** Visible text, or a visually hidden name for icon-only columns. */
  label: ReactNode;
  render: (row: T) => ReactNode;
  /** Right-aligned; the first click sorts from high to low. */
  numeric?: boolean;
  sortable?: boolean;
  /** Only shown from this breakpoint up, so the table still breathes on tablets. Always printed. */
  from?: 'lg' | 'xl';
  className?: string;
}

const fromClass: Record<'lg' | 'xl', string> = {
  lg: 'hidden lg:table-cell print:table-cell',
  xl: 'hidden xl:table-cell print:table-cell',
};

export interface ResponsiveTableProps<T> {
  columns: Array<Column<T>>;
  rows: T[];
  rowKey: (row: T) => string;
  sort?: SortState;
  onSort?: (next: SortState) => void;
  /** Convenience for pointer users; every row still carries a real link or button for keyboards. */
  onRowClick?: (row: T) => void;
  /** Phone layout: one card per row. */
  renderCard: (row: T) => ReactNode;
  caption: string;
  className?: string;
}

const INTERACTIVE = 'a, button, input, select, textarea, label, [role="button"], [role="menuitem"]';

/**
 * A real table from md up and a stack of cards on phones — the same rows either way.
 */
export function ResponsiveTable<T>({ columns, rows, rowKey, sort, onSort, onRowClick, renderCard, caption, className }: ResponsiveTableProps<T>) {
  const toggleSort = (column: Column<T>) => {
    if (!onSort) return;
    const first: SortDir = column.numeric ? 'desc' : 'asc';
    const flip: SortDir = column.numeric ? 'asc' : 'desc';
    const active = sort?.id === column.id;
    onSort({ id: column.id, dir: active && sort?.dir === first ? flip : first });
  };

  const rowClick = (event: MouseEvent<HTMLTableRowElement>, row: T) => {
    if (event.defaultPrevented) return;
    if ((event.target as HTMLElement).closest(INTERACTIVE)) return;
    onRowClick?.(row);
  };

  return (
    <>
      <div className={cn('hidden overflow-hidden rounded-xl border border-line bg-surface md:block print-full print:block', className)}>
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="border-b border-line bg-surface-2/60">
              {columns.map((column) => {
                const active = sort?.id === column.id;
                const ascending = active && sort?.dir === 'asc';
                return (
                  <th
                    key={column.id}
                    scope="col"
                    aria-sort={active ? (ascending ? 'ascending' : 'descending') : column.sortable ? 'none' : undefined}
                    className={cn(
                      'h-10 px-3 text-left text-xs font-semibold tracking-wide whitespace-nowrap text-muted uppercase',
                      column.numeric && 'text-right',
                      column.from && fromClass[column.from],
                    )}
                  >
                    {column.sortable && onSort ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(column)}
                        className={cn('inline-flex h-10 cursor-pointer items-center gap-1 rounded-xs uppercase transition-colors duration-150 hover:text-foreground [&_svg]:size-3.5', active && 'text-foreground')}
                      >
                        {column.label}
                        {active ? ascending ? <ArrowUp aria-hidden /> : <ArrowDown aria-hidden /> : <ArrowUpDown aria-hidden className="text-muted-2" />}
                      </button>
                    ) : (
                      column.label
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={rowKey(row)}
                onClick={onRowClick ? (event) => rowClick(event, row) : undefined}
                className={cn('border-b border-line transition-colors duration-150 last:border-b-0', onRowClick && 'cursor-pointer hover:bg-surface-2/60')}
              >
                {columns.map((column) => (
                  <td key={column.id} className={cn('px-3 py-3 align-middle', column.numeric && 'text-right tabular', column.from && fromClass[column.from], column.className)}>
                    {column.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="flex flex-col gap-2 md:hidden print:hidden" aria-label={caption}>
        {rows.map((row, index) => (
          <FadeUp key={rowKey(row)} index={index} as="li">
            {renderCard(row)}
          </FadeUp>
        ))}
      </ul>
    </>
  );
}
