import { useId, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Bell, ChevronDown, ChevronRight, Clock, ClipboardCheck, EyeOff, Flag, Users } from 'lucide-react';
import type { Exam, ExamAccess, Submission } from '@shared/types';
import type { RemindResponse } from '@shared/api-contract';
import { apiPost } from '@/api/client';
import { Avatar } from '@/components/ui/Avatar';
import { Button, buttonLinkClass } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState, Progress } from '@/components/ui/Navigation';
import { confirm } from '@/stores/confirmStore';
import { describeError, toast } from '@/stores/toastStore';
import { formatDateTime, formatDuration, formatMarks, formatNumber, formatPercent, formatRelative, pluralize } from '@/lib/format';
import { cn } from '@/lib/cn';
import { links } from '../lib/links';
import { byStudent, compareNumbers, compareText, matchesQuery, percentOf, timeUsedSec, type SortState } from '../lib/stats';
import { ResponsiveTable, SearchInput, SortSelect, StudentCell, SubmissionBadge, Tooltip, type Column } from '../lib/ui';

interface Row {
  sub: Submission;
  percent: number | null;
  usedSec: number | null;
}

type SortKey = 'name' | 'score' | 'date';

/** Marks, percent and a thin bar in one cell — they only make sense together. */
function ScoreCell({ row }: { row: Row }) {
  const grading = row.sub.grading;
  const tone = row.percent === null ? 'neutral' : row.percent >= 80 ? 'success' : row.percent >= 50 ? 'warning' : 'danger';
  return (
    <div className="min-w-32">
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-medium text-foreground tabular">
          {grading ? (
            <>
              {formatMarks(grading.obtained)} <span className="text-muted">/ {formatMarks(grading.total)}</span>
            </>
          ) : (
            '—'
          )}
        </span>
        <span className="text-sm text-foreground tabular">{row.percent === null ? '—' : formatPercent(row.percent)}</span>
      </div>
      <Progress value={row.percent ?? 0} size="sm" tone={tone} className="mt-1.5" label="Percent" />
    </div>
  );
}

/** Small signals a teacher should know before trusting an attempt. */
function AttemptFlags({ sub, className }: { sub: Submission; className?: string }) {
  if (sub.visibilityChanges === 0 && sub.flagged.length === 0 && !sub.autoSubmitted) return null;
  return (
    <span className={cn('flex items-center gap-2.5', className)}>
      {sub.visibilityChanges > 0 && (
        <Tooltip label={`Left the screen ${pluralize(sub.visibilityChanges, 'time')}`}>
          <EyeOff className="size-4 text-warning" aria-hidden />
        </Tooltip>
      )}
      {sub.flagged.length > 0 && (
        <Tooltip label={`Flagged ${pluralize(sub.flagged.length, 'question')} to review`}>
          <Flag className="size-4 text-muted" aria-hidden />
        </Tooltip>
      )}
      {sub.autoSubmitted && (
        <Tooltip label="Submitted automatically when time ran out">
          <Clock className="size-4 text-muted" aria-hidden />
        </Tooltip>
      )}
    </span>
  );
}

function metaLine(row: Row): string {
  const { sub, usedSec } = row;
  const parts = [usedSec === null ? null : `Time used ${formatDuration(usedSec)}`, sub.submittedAt ? `Submitted ${formatDateTime(sub.submittedAt)}` : `Started ${formatRelative(sub.startedAt)}`];
  return parts.filter(Boolean).join(' · ');
}

export function StudentsPanel({
  exam,
  subs,
  access,
  accessError,
  onRetryAccess,
  now,
}: {
  exam: Exam;
  subs: Submission[];
  access: ExamAccess[] | null;
  accessError: string | null;
  onRetryAccess: () => void;
  now: number;
}) {
  const navigate = useNavigate();
  const panelId = useId();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortState>({ id: 'date', dir: 'desc' });
  const [showNotStarted, setShowNotStarted] = useState(false);
  const [reminding, setReminding] = useState(false);

  const rows = useMemo<Row[]>(() => subs.map((sub) => ({ sub, percent: percentOf(sub), usedSec: timeUsedSec(sub, now) })), [subs, now]);

  const visible = useMemo(() => {
    const list = query ? rows.filter((row) => matchesQuery([row.sub.student.name, row.sub.student.username, row.sub.student.publicId, row.sub.student.email], query)) : rows;
    return [...list].sort((a, b) => {
      switch (sort.id as SortKey) {
        case 'name':
          return compareText(a.sub.student.name, b.sub.student.name, sort.dir) || a.sub.attempt - b.sub.attempt;
        case 'score':
          return compareNumbers(a.percent, b.percent, sort.dir);
        default:
          return compareNumbers(a.sub.submittedAt ?? null, b.sub.submittedAt ?? null, sort.dir) || byStudent(a.sub, b.sub);
      }
    });
  }, [rows, query, sort]);

  const started = useMemo(() => new Set(subs.map((sub) => sub.studentUid)), [subs]);
  const notStartedTotal = useMemo(() => (access ?? []).filter((entry) => entry.role === 'student' && !started.has(entry.uid)).length, [access, started]);
  const notStarted = useMemo(
    () => (access ?? []).filter((entry) => entry.role === 'student' && !started.has(entry.uid) && matchesQuery([entry.name, entry.username, entry.publicId], query)),
    [access, started, query],
  );

  const reviewPath = (sub: Submission) => links.review(exam.id, sub.id);

  const remind = async () => {
    const ok = await confirm({
      title: `Remind ${pluralize(notStartedTotal, 'student')}?`,
      description: "Everyone with access who hasn't started will get a reminder notification.",
      confirmLabel: 'Send reminder',
      icon: Bell,
    });
    if (!ok) return;
    setReminding(true);
    try {
      const result = await apiPost<RemindResponse>('/api/exams/remind', { examId: exam.id });
      toast.success(`${formatNumber(result.reminded)} reminded`, result.reminded === 1 ? 'One student got a nudge to start the exam.' : 'They got a nudge to start the exam.');
    } catch (err) {
      toast.error('Could not send reminders', describeError(err));
    } finally {
      setReminding(false);
    }
  };

  const columns: Array<Column<Row>> = [
    {
      id: 'student',
      label: 'Student',
      sortable: true,
      render: ({ sub }) => (
        <StudentCell
          name={sub.student.name}
          username={sub.student.username}
          publicId={sub.student.publicId}
          photoURL={sub.student.photoURL}
          sub={sub.student.email ?? undefined}
          to={reviewPath(sub)}
          ariaLabel={`Open ${sub.status === 'inProgress' ? 'the live attempt' : 'results'} for ${sub.student.name}`}
        />
      ),
    },
    {
      id: 'status',
      label: 'Status',
      render: (row) =>
        row.sub.status === 'inProgress' ? (
          <div className="flex flex-col items-start gap-1">
            <SubmissionBadge status="inProgress" />
            {row.usedSec !== null && <span className="text-xs text-muted tabular">{formatDuration(row.usedSec)} elapsed</span>}
          </div>
        ) : (
          <SubmissionBadge status={row.sub.status} />
        ),
    },
    { id: 'score', label: 'Score', numeric: true, sortable: true, render: (row) => <ScoreCell row={row} /> },
    { id: 'time', label: 'Time used', numeric: true, from: 'xl', render: ({ usedSec }) => <span className="text-muted">{usedSec === null ? '—' : formatDuration(usedSec)}</span> },
    {
      id: 'date',
      label: 'Submitted',
      sortable: true,
      from: 'lg',
      render: ({ sub }) => (
        <span className="text-muted tabular whitespace-nowrap">{sub.submittedAt ? formatDateTime(sub.submittedAt) : sub.status === 'inProgress' ? 'In progress' : '—'}</span>
      ),
    },
    {
      id: 'flags',
      label: <span className="sr-only">Notes</span>,
      className: 'w-10',
      render: ({ sub }) => <AttemptFlags sub={sub} className="justify-end" />,
    },
  ];

  const renderCard = (row: Row) => {
    const { sub } = row;
    return (
      <Link
        to={reviewPath(sub)}
        aria-label={`Open ${sub.status === 'inProgress' ? 'the live attempt' : 'results'} for ${sub.student.name}`}
        className="block rounded-xl border border-line bg-surface p-4 shadow-card outline-none transition-[border-color,transform] duration-200 hover:border-line-strong active:scale-[0.995] focus-visible:ring-2 focus-visible:ring-foreground"
      >
        <div className="flex items-start justify-between gap-3">
          <StudentCell
            className="max-w-none flex-1"
            name={sub.student.name}
            username={sub.student.username}
            publicId={sub.student.publicId}
            photoURL={sub.student.photoURL}
            sub={sub.student.email ?? undefined}
          />
          <SubmissionBadge status={sub.status} />
        </div>
        <div className="mt-3">
          <ScoreCell row={row} />
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-t border-line pt-3 text-xs text-muted">
          <span>{metaLine(row)}</span>
          <AttemptFlags sub={sub} />
        </div>
        {sub.status === 'inProgress' && (
          <span className="mt-2 inline-flex items-center gap-1 text-[13px] font-medium text-info">
            Open attempt <ChevronRight className="size-3.5" aria-hidden />
          </span>
        )}
      </Link>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <SearchInput value={query} onChange={setQuery} placeholder="Search name, username or ID" ariaLabel="Search students" className="no-print" />
        <SortSelect<SortKey>
          label="Sort attempts"
          className="no-print lg:hidden"
          value={sort.id as SortKey}
          onChange={(id) => setSort({ id, dir: id === 'name' ? 'asc' : 'desc' })}
          options={[
            { value: 'date', label: 'Newest first' },
            { value: 'score', label: 'Highest score' },
            { value: 'name', label: 'Name' },
          ]}
        />
        <p className="text-xs text-muted sm:ml-auto sm:shrink-0" aria-live="polite">
          {query ? `${formatNumber(visible.length)} of ${formatNumber(subs.length)} attempts` : pluralize(subs.length, 'attempt')}
        </p>
      </div>

      {subs.length === 0 ? (
        <Card className="print-full">
          <EmptyState
            icon={ClipboardCheck}
            title="No attempts yet"
            description="Once students start the exam, their attempts show up here."
            action={
              <Link to={links.shareExam(exam.id)} className={buttonLinkClass('secondary', 'md', 'no-print')}>
                Share the exam
              </Link>
            }
          />
        </Card>
      ) : visible.length === 0 ? (
        <Card className="print-full">
          <EmptyState
            compact
            title="No students match"
            description={`Nothing found for "${query}".`}
            action={
              <Button variant="secondary" onClick={() => setQuery('')} className="no-print">
                Clear search
              </Button>
            }
          />
        </Card>
      ) : (
        <ResponsiveTable
          caption={`Attempts on ${exam.title}`}
          columns={columns}
          rows={visible}
          rowKey={({ sub }) => sub.id}
          sort={sort}
          onSort={setSort}
          onRowClick={(row) => navigate(reviewPath(row.sub))}
          renderCard={renderCard}
        />
      )}

      {accessError && (
        <p role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
          Could not load who hasn't started yet.
          <Button variant="link" onClick={onRetryAccess}>
            Try again
          </Button>
        </p>
      )}

      {access !== null && notStartedTotal > 0 && (
        <section className="overflow-hidden rounded-xl border border-line bg-surface no-print" aria-label="Students who haven't started">
          <div className="flex flex-wrap items-center gap-3 px-4 py-3">
            <button
              type="button"
              aria-expanded={showNotStarted}
              aria-controls={panelId}
              onClick={() => setShowNotStarted((open) => !open)}
              className="flex min-h-10 min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-xs text-left outline-none focus-visible:ring-2 focus-visible:ring-foreground"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface-3 text-foreground [&_svg]:size-[18px]">
                <Users aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-foreground">
                  Not started <span className="font-normal text-muted">({formatNumber(notStartedTotal)})</span>
                </span>
                <span className="block truncate text-xs text-muted">Have access but haven't opened the exam</span>
              </span>
              <ChevronDown className={cn('size-4 shrink-0 text-muted transition-transform duration-200', showNotStarted && 'rotate-180')} aria-hidden />
            </button>
            <Button variant="secondary" onClick={() => void remind()} loading={reminding} disabled={exam.status !== 'published'}>
              <Bell aria-hidden /> Remind all
            </Button>
          </div>
          <AnimatePresence initial={false}>
            {showNotStarted && (
              <motion.div
                id={panelId}
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.22, ease: 'easeOut' }}
                className="overflow-hidden"
              >
                <ul className="divide-y divide-line border-t border-line">
                  {notStarted.map((entry) => (
                    <li key={entry.uid} className="flex items-center gap-3 px-4 py-2.5">
                      <Avatar name={entry.name} src={entry.photoURL} size="sm" />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-foreground">{entry.name}</span>
                        <span className="block truncate text-xs text-muted">
                          @{entry.username} · #{entry.publicId}
                          {entry.via === 'link' ? ' · joined by link' : ''}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
                {notStarted.length === 0 && <p className="border-t border-line px-4 py-6 text-center text-sm text-muted">No one matches "{query}".</p>}
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      )}
    </div>
  );
}
