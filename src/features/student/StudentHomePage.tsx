import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Link } from 'react-router-dom';
import { Check, CircleOff, ClipboardCheck, Hash, Hourglass, Inbox, Smartphone, type LucideIcon } from 'lucide-react';
import { isNative } from '@/platform';
import { buttonLinkClass } from '@/components/ui/Button';
import type { InboxEntry } from '@shared/types';
import { useAuth } from '@/stores/authStore';
import { useNetwork } from '@/stores/netStore';
import { toast } from '@/stores/toastStore';
import { Avatar } from '@/components/ui/Avatar';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/kit/PageHeader';
import { EmptyState, Skeleton } from '@/components/ui/Navigation';
import { copyText } from '@/lib/share';
import { useDocumentTitle, useNow } from '@/lib/hooks';
import { cn } from '@/lib/cn';
import { firstNameOf, greetingFor, summarizeExam, tabsFor, type ExamSummary, type HomeTab } from './examState';
import { useExceptions, useInbox, usePercentRule, useSlow, useStudentSubmissions } from './hooks';
import { ExamCard } from './ExamCard';
import { LoadFailed, OfflineBanner } from './common';

const TABS: ReadonlyArray<{ id: HomeTab; label: string }> = [
  { id: 'todo', label: 'To do' },
  { id: 'inProgress', label: 'In progress' },
  { id: 'completed', label: 'Completed' },
  { id: 'expired', label: 'Expired' },
];

interface EmptyCopy {
  icon: LucideIcon;
  title: string;
  text: string;
}

const EMPTY: Record<HomeTab, EmptyCopy> = {
  todo: { icon: Inbox, title: 'No exams yet', text: 'When a teacher assigns you an exam or you open a share link, it shows up here.' },
  inProgress: { icon: Hourglass, title: 'Nothing in progress', text: 'Exams you start stay here until you submit them.' },
  completed: { icon: ClipboardCheck, title: 'No completed exams yet', text: 'Once you submit an exam, your result appears here.' },
  expired: { icon: CircleOff, title: 'No expired exams', text: 'Exams that closed before you finished them, or ran out of attempts, show up here.' },
};

const CAUGHT_UP: EmptyCopy = { icon: Check, title: "You're all caught up", text: 'Nothing to do right now. New exams appear here as soon as a teacher shares them.' };

interface Row {
  entry: InboxEntry;
  summary: ExamSummary;
}

/** Nulls sort last; the subtraction never sees two of them. */
const ascending = (a: number | null, b: number | null) => (a ?? Number.MAX_SAFE_INTEGER) - (b ?? Number.MAX_SAFE_INTEGER);

function sortForTab(tab: HomeTab, rows: Row[]): Row[] {
  switch (tab) {
    case 'todo':
      // Nearest deadline first.
      return rows.sort((a, b) => ascending(a.summary.deadlineAt, b.summary.deadlineAt));
    case 'inProgress':
      // Least time left first.
      return rows.sort((a, b) => ascending(a.summary.latest?.endsAt ?? null, b.summary.latest?.endsAt ?? null));
    default:
      return rows.sort(
        (a, b) =>
          (b.summary.latest?.submittedAt ?? b.summary.latest?.startedAt ?? 0) - (a.summary.latest?.submittedAt ?? a.summary.latest?.startedAt ?? 0),
      );
  }
}

/** The student's public id, tap to copy. The hit area is padded past the visible chip. */
function IdChip({ id }: { id: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    if (!(await copyText(id))) {
      toast.error('Could not copy', `Your ID is ${id}.`);
      return;
    }
    setCopied(true);
    toast.success('ID copied', 'Teachers use this ID to find you.');
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <button
      type="button"
      onClick={copy}
      aria-label={`Copy your ID, ${id}`}
      className="relative inline-flex h-7 items-center gap-1 rounded-md border border-line bg-surface pr-2 pl-1.5 font-mono text-xs font-medium text-foreground transition-colors duration-200 outline-none hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-foreground after:absolute after:-inset-x-1.5 after:-inset-y-2 [&_svg]:size-3"
    >
      {copied ? <Check aria-hidden className="text-success" /> : <Hash aria-hidden className="text-muted" />}
      <span>{id}</span>
    </button>
  );
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0 px-3 py-4 text-center sm:px-6 sm:text-left">
      <p className="text-xs font-medium tracking-wide text-muted uppercase">{label}</p>
      <p className="mt-1.5 text-2xl font-semibold tracking-[-0.02em] text-foreground tabular">{value}</p>
    </div>
  );
}

function HomeTabs({ tab, counts, onChange }: { tab: HomeTab; counts: Record<HomeTab, number>; onChange: (tab: HomeTab) => void }) {
  return (
    <div role="tablist" aria-label="Your exams" className="grid grid-cols-4 border-b border-line sm:inline-grid">
      {TABS.map(({ id, label }) => {
        const active = id === tab;
        const count = counts[id];
        const pill = (corner: string) =>
          count > 0 ? (
            <span
              className={cn(
                corner,
                'grid place-items-center rounded-full font-semibold tabular',
                active ? 'bg-foreground text-background' : 'bg-surface-3 text-muted',
              )}
            >
              {count}
            </span>
          ) : null;

        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(id)}
            className={cn(
              'relative flex h-11 items-center justify-center gap-2 rounded-t-sm px-1.5 text-xs font-medium whitespace-nowrap transition-colors duration-200 outline-none sm:px-4 sm:text-sm',
              'focus-visible:ring-2 focus-visible:ring-foreground',
              active ? 'text-foreground' : 'text-muted hover:text-foreground',
            )}
          >
            {label}
            {/* Phones: the count sits in the corner so the label keeps the full width. */}
            {pill('absolute top-1 right-0.5 h-4 min-w-4 px-1 text-[10px] leading-none sm:hidden')}
            {pill('hidden h-5 min-w-5 px-1.5 text-xs leading-none sm:grid')}
            {active && (
              <motion.span
                layoutId="home-tab"
                transition={{ type: 'spring', stiffness: 500, damping: 42 }}
                className="absolute inset-x-1 -bottom-px h-0.5 rounded-full bg-foreground"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

function HomeSkeleton() {
  return (
    <>
      <div className="grid grid-cols-3 divide-x divide-line rounded-xl border border-line bg-surface shadow-card">
        {[0, 1, 2].map((i) => (
          <div key={i} className="px-3 py-4">
            <Skeleton className="mx-auto h-3 w-16 sm:mx-0" />
            <Skeleton className="mx-auto mt-3 h-7 w-14 sm:mx-0" />
          </div>
        ))}
      </div>
      <div>
        <Skeleton className="h-11 w-full sm:w-md" />
        <div className="mt-4 space-y-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-38 w-full rounded-xl" />
          ))}
        </div>
      </div>
    </>
  );
}

export function StudentHomePage() {
  useDocumentTitle('Home');
  const record = useAuth((s) => s.record);
  const uid = useAuth((s) => s.user?.uid);
  const online = useNetwork((s) => s.online);
  const now = useNow(30_000);
  const inbox = useInbox(uid);
  const submissions = useStudentSubmissions(uid);
  const [tab, setTab] = useState<HomeTab>('todo');
  const choseTab = useRef(false);

  const entries = inbox.data;
  const subs = submissions.data;
  const loading = entries === undefined || subs === undefined;
  const failed = loading && (inbox.failed || submissions.failed);
  const slow = useSlow(loading);

  // An accommodation only changes a card that already looks closed, so only those exams are looked up.
  const maybeExtended = useMemo(
    () =>
      (entries ?? [])
        .filter((entry) => {
          const base = summarizeExam(entry, subs ?? [], null, now);
          return base.state === 'expired' || base.state === 'closed' || base.state === 'timeUp' || base.attemptsLeft === 0;
        })
        .map((entry) => entry.examId),
    [entries, subs, now],
  );
  const exceptions = useExceptions(uid, maybeExtended);

  const rows = useMemo<Row[]>(
    () => (entries ?? []).map((entry) => ({ entry, summary: summarizeExam(entry, subs ?? [], exceptions[entry.examId] ?? null, now) })),
    [entries, subs, exceptions, now],
  );

  const counts = useMemo(() => {
    const next: Record<HomeTab, number> = { todo: 0, inProgress: 0, completed: 0, expired: 0 };
    for (const { summary } of rows) for (const id of tabsFor(summary)) next[id] += 1;
    return next;
  }, [rows]);

  // A running attempt is the most time-critical thing here, so open on it — once, not on every visit back.
  useEffect(() => {
    if (choseTab.current || loading) return;
    choseTab.current = true;
    if (counts.inProgress > 0) setTab('inProgress');
  }, [loading, counts.inProgress]);

  const visible = useMemo(() => sortForTab(tab, rows.filter(({ summary }) => tabsFor(summary).includes(tab))), [tab, rows]);

  const { percentOf } = usePercentRule(entries ?? [], subs ?? [], now);
  const stats = useMemo(() => {
    const finished = (subs ?? []).filter((s) => s.status !== 'inProgress');
    const percents = finished.map(percentOf).filter((p): p is number => p !== null);
    const average = percents.length ? Math.round(percents.reduce((sum, p) => sum + p, 0) / percents.length) : null;
    return { completed: finished.length, average, best: percents.length ? Math.max(...percents) : null };
  }, [subs, percentOf]);

  const empty = tab === 'todo' && rows.length > 0 ? CAUGHT_UP : EMPTY[tab];

  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-3">
            <Avatar name={record?.name} src={record?.photoURL} size="lg" className="hidden sm:inline-grid" />
            <span>
              {greetingFor()}, {firstNameOf(record?.name)}
            </span>
          </span>
        }
        description={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
            {record?.username && <span className="text-muted">@{record.username}</span>}
            {record?.publicId && <IdChip id={record.publicId} />}
          </span>
        }
        actions={
          !isNative ? (
            <Link to="/download" className={buttonLinkClass('secondary', 'md')}>
              <Smartphone aria-hidden /> Get the app
            </Link>
          ) : undefined
        }
      />

      {!online && <OfflineBanner text="You're offline — showing saved data." />}

      {failed ? (
        <LoadFailed
          title="Couldn't load your exams"
          message="Check your connection, then try again."
          onRetry={() => {
            inbox.retry();
            submissions.retry();
          }}
        />
      ) : loading ? (
        <>
          <HomeSkeleton />
          {slow && <p className="text-center text-xs text-muted">Taking longer than usual. Check your connection.</p>}
        </>
      ) : (
        <>
          <div className="grid grid-cols-3 divide-x divide-line rounded-xl border border-line bg-surface shadow-card">
            <Stat label="Completed" value={stats.completed} />
            <Stat label="Average" value={stats.average === null ? '—' : `${stats.average}%`} />
            <Stat label="Best" value={stats.best === null ? '—' : `${stats.best}%`} />
          </div>

          <div>
            <HomeTabs tab={tab} counts={counts} onChange={setTab} />
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={tab}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18, ease: 'easeOut' }}
                className="mt-4"
              >
                {visible.length > 0 ? (
                  <ul className="space-y-3">
                    {visible.map(({ entry, summary }, index) => (
                      <li key={entry.examId}>
                        <ExamCard entry={entry} summary={summary} index={index} now={now} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <Card>
                    <EmptyState icon={empty.icon} title={empty.title} description={empty.text} />
                  </Card>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </>
      )}
    </>
  );
}
