import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Download, Medal, Printer, Trophy, WifiOff } from 'lucide-react';
import type { Submission } from '@shared/types';
import { APP_NAME } from '@shared/constants';
import { PageHeader } from '@/components/kit/PageHeader';
import { Button, buttonLinkClass } from '@/components/ui/Button';
import { Card, StatCard } from '@/components/ui/Card';
import { EmptyState, Skeleton } from '@/components/ui/Navigation';
import { useNetwork } from '@/stores/netStore';
import { formatDateTime, formatMarks, formatNumber, formatPercent, formatRelative, ordinal, pluralize } from '@/lib/format';
import { useDocumentTitle, useNow } from '@/lib/hooks';
import { downloadCsv, fileSlug, csvStamp, todayStamp } from '../lib/csv';
import { links } from '../lib/links';
import { printReport } from '../lib/print';
import { useExam, useExamSubmissions } from '../lib/hooks';
import { compareText, isScored, matchesQuery, ranksFor, type SortState } from '../lib/stats';
import { DataError, ExamBadge, Loading, PercentBar, ResponsiveTable, SearchInput, SortSelect, StudentCell, type Column } from '../lib/ui';

interface Row {
  sub: Submission;
  percent: number;
  rank: number;
}

type SortKey = 'rank' | 'name' | 'recent';

const SORT_OPTIONS: Array<{ value: SortKey; label: string }> = [
  { value: 'rank', label: 'Best score first' },
  { value: 'name', label: 'Student (A–Z)' },
  { value: 'recent', label: 'Recently submitted' },
];

/** Each student's best fully-marked attempt, ranked by percent (ties: earlier grading wins). */
function rankedRows(subs: Submission[]): Row[] {
  const best = new Map<string, Submission>();
  for (const sub of subs) {
    if (!isScored(sub) || !sub.grading) continue;
    const current = best.get(sub.studentUid);
    if (
      !current ||
      sub.grading.percent > (current.grading?.percent ?? -1) ||
      (sub.grading.percent === current.grading?.percent && (sub.gradedAt ?? 0) < (current.gradedAt ?? 0))
    ) {
      best.set(sub.studentUid, sub);
    }
  }
  const sorted = [...best.values()].sort(
    (a, b) => (b.grading?.percent ?? 0) - (a.grading?.percent ?? 0) || (a.gradedAt ?? 0) - (b.gradedAt ?? 0),
  );
  const ranks = ranksFor(sorted, (sub) => sub.grading?.percent ?? 0);
  return sorted.map((sub, index) => ({ sub, percent: sub.grading?.percent ?? 0, rank: ranks[index]! }));
}

function RankMark({ rank }: { rank: number }) {
  if (rank <= 3) {
    return (
      <span
        className={`grid size-9 shrink-0 place-items-center rounded-lg text-sm font-bold ${
          rank === 1 ? 'bg-ink text-ink-foreground' : 'border border-line-strong bg-surface-2 text-foreground'
        }`}
        aria-label={ordinal(rank)}
      >
        <Medal className="size-4" aria-hidden />
      </span>
    );
  }
  return <span className="grid size-9 shrink-0 place-items-center text-sm font-semibold text-muted tabular">{rank}</span>;
}

function LeaderboardSkeleton() {
  return (
    <Loading label="Loading leaderboard">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-28 rounded-xl" />
        ))}
      </div>
      <div className="mt-6 space-y-2.5">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-16 rounded-xl" />
        ))}
      </div>
    </Loading>
  );
}

export function ExamLeaderboardPage() {
  const { examId = '' } = useParams<{ examId: string }>();
  const live = useExam(examId);
  const subsLive = useExamSubmissions(examId);
  const online = useNetwork((s) => s.online);
  const now = useNow(30_000);

  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortKey>('rank');
  const [tableSort, setTableSort] = useState<SortState | null>(null);

  const exam = live.data;
  const subs = subsLive.data;
  const ready = exam !== null && subs !== null;
  const error = live.error ?? subsLive.error;

  useDocumentTitle(exam ? `Leaderboard · ${exam.title}` : 'Leaderboard');

  const rows = useMemo(() => rankedRows(subs ?? []), [subs]);

  const summary = useMemo(() => {
    const percents = rows.map((row) => row.percent);
    const passPercent = exam?.settings.passPercent ?? 0;
    return {
      ranked: rows.length,
      average: percents.length > 0 ? percents.reduce((sum, value) => sum + value, 0) / percents.length : null,
      highest: percents.length > 0 ? Math.max(...percents) : null,
      passRate:
        passPercent > 0 && rows.length > 0
          ? Math.round((rows.filter((row) => row.percent >= passPercent).length / rows.length) * 100)
          : null,
    };
  }, [rows, exam]);

  const visible = useMemo(() => {
    const filtered = rows.filter((row) =>
      matchesQuery([row.sub.student.name, row.sub.student.username, row.sub.student.publicId], query),
    );
    const dir = tableSort?.dir ?? 'asc';
    const key = tableSort?.id ?? sort;
    const sorted = [...filtered];
    if (key === 'name') sorted.sort((a, b) => compareText(a.sub.student.name, b.sub.student.name, dir === 'desc' ? 'desc' : 'asc'));
    else if (key === 'recent') sorted.sort((a, b) => (b.sub.submittedAt ?? 0) - (a.sub.submittedAt ?? 0));
    else if (key === 'score') sorted.sort((a, b) => (dir === 'asc' ? a.percent - b.percent : b.percent - a.percent));
    else sorted.sort((a, b) => a.rank - b.rank || compareText(a.sub.student.name, b.sub.student.name));
    return sorted;
  }, [rows, query, sort, tableSort]);

  const exportCsv = () => {
    if (!exam) return;
    const header = ['Rank', 'Student', 'Username', 'ID', 'Marks', 'Out of', 'Percent', 'Attempt', 'Submitted'];
    const body = rows.map((row) => [
      row.rank,
      row.sub.student.name,
      row.sub.student.username,
      row.sub.student.publicId,
      row.sub.grading?.obtained ?? '',
      row.sub.grading?.total ?? '',
      row.percent,
      row.sub.attempt,
      csvStamp(row.sub.submittedAt),
    ]);
    downloadCsv(`${fileSlug(exam.title)}-leaderboard-${todayStamp()}.csv`, [header, ...body]);
  };

  const retry = () => {
    live.retry();
    subsLive.retry();
  };

  const columns: Array<Column<Row>> = [
    {
      id: 'rank',
      label: 'Rank',
      render: (row) => <RankMark rank={row.rank} />,
      className: 'w-16',
    },
    {
      id: 'name',
      label: 'Student',
      sortable: true,
      render: (row) => (
        <StudentCell
          name={row.sub.student.name}
          username={row.sub.student.username}
          publicId={row.sub.student.publicId}
          photoURL={row.sub.student.photoURL}
          to={links.review(examId, row.sub.id)}
          ariaLabel={`Open the attempt by ${row.sub.student.name}`}
        />
      ),
    },
    {
      id: 'score',
      label: 'Score',
      numeric: true,
      sortable: true,
      render: (row) => <PercentBar percent={row.percent} className="ml-auto w-28" label={`${row.sub.student.name}'s score`} />,
    },
    {
      id: 'marks',
      label: 'Marks',
      numeric: true,
      from: 'lg',
      render: (row) => (
        <span className="text-sm text-foreground tabular">
          {formatMarks(row.sub.grading?.obtained)} / {formatMarks(row.sub.grading?.total)}
        </span>
      ),
    },
    {
      id: 'attempt',
      label: 'Attempt',
      numeric: true,
      from: 'lg',
      render: (row) => <span className="text-sm text-muted tabular">#{row.sub.attempt}</span>,
    },
    {
      id: 'submitted',
      label: 'Submitted',
      from: 'xl',
      render: (row) => <span className="text-[13px] text-muted">{formatRelative(row.sub.submittedAt, now)}</span>,
    },
    {
      id: 'open',
      label: <span className="sr-only">Open attempt</span>,
      render: (row) => (
        <Link to={links.review(examId, row.sub.id)} className={buttonLinkClass('secondary', 'sm')} aria-label={`Review ${row.sub.student.name}'s attempt`}>
          Review
        </Link>
      ),
      className: 'w-24 text-right',
    },
  ];

  const mode = exam?.settings.leaderboard ?? 'off';
  const deadline = exam?.settings.deadlineAt ?? null;

  return (
    <>
      <PageHeader
        className="no-print"
        back={links.results(examId)}
        title={
          exam ? (
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <span className="min-w-0">Leaderboard</span>
              <ExamBadge status={exam.status} />
            </span>
          ) : (
            <Skeleton className="h-7 w-56 max-w-full" />
          )
        }
        description={
          exam ? (
            `${exam.title}${exam.subject ? ` · ${exam.subject}` : ''} · Best marked attempt per student.`
          ) : (
            <Skeleton className="mt-2 h-5 w-72 max-w-full" />
          )
        }
        actions={
          exam && rows.length > 0 ? (
            <>
              <Button variant="secondary" onClick={exportCsv}>
                <Download aria-hidden /> CSV
              </Button>
              <Button variant="secondary" onClick={() => printReport()}>
                <Printer aria-hidden /> Print
              </Button>
            </>
          ) : undefined
        }
      />

      {!online && (
        <div role="status" className="flex items-center gap-3 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-foreground">
          <WifiOff className="size-4 shrink-0 text-warning" aria-hidden />
          You are offline. Rankings refresh when you reconnect.
        </div>
      )}

      {error && !ready && <DataError message={error} onRetry={retry} title="Could not load the leaderboard" />}
      {!ready && !error && <LeaderboardSkeleton />}

      {exam && subs && (
        <>
          <div className="hidden print:block">
            <p className="text-[11px] tracking-wide text-muted uppercase">
              {APP_NAME} · Leaderboard · {formatDateTime(now)}
            </p>
            <h2 className="mt-1 text-xl font-semibold text-foreground">{exam.title}</h2>
          </div>

          {mode === 'off' ? (
            <div role="status" className="rounded-xl border border-line bg-surface-2 px-4 py-3 text-sm leading-6 text-muted">
              Ranking is <span className="font-semibold text-foreground">hidden from students</span> for this exam. You can still see it here.
            </div>
          ) : mode === 'afterDeadline' && deadline !== null && now <= deadline ? (
            <div role="status" className="rounded-xl border border-line bg-surface-2 px-4 py-3 text-sm leading-6 text-muted">
              Students will see this board after the deadline — <span className="font-semibold text-foreground">{formatDateTime(deadline)}</span>.
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatCard label="Ranked students" value={formatNumber(summary.ranked)} hint={pluralize(subs.length, 'attempt') + ' in total'} icon={Trophy} />
            <StatCard label="Average" value={summary.average === null ? '—' : formatPercent(Math.round(summary.average * 10) / 10)} hint="Across best attempts" />
            <StatCard label="Top score" value={summary.highest === null ? '—' : formatPercent(summary.highest)} hint={rows[0] ? rows[0].sub.student.name : 'No scored attempts yet'} tone="success" />
            <StatCard
              label="Pass rate"
              value={summary.passRate === null ? '—' : `${summary.passRate}%`}
              hint={exam.settings.passPercent > 0 ? `${exam.settings.passPercent}% needed to pass` : 'No pass mark set'}
            />
          </div>

          {rows.length === 0 ? (
            <Card>
              <EmptyState
                icon={Trophy}
                title="No ranked attempts yet"
                description="Students appear here once their attempts are fully marked. Awaiting-marking attempts are not ranked."
                action={
                  <Link to={links.results(examId)} className={buttonLinkClass('secondary', 'md')}>
                    Go to results
                  </Link>
                }
              />
            </Card>
          ) : (
            <>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center no-print">
                <SearchInput value={query} onChange={setQuery} placeholder="Find a student…" ariaLabel="Search students on the leaderboard" className="sm:flex-1" />
                <SortSelect value={sort} onChange={(next) => { setSort(next); setTableSort(null); }} options={SORT_OPTIONS} />
              </div>

              {visible.length === 0 ? (
                <Card>
                  <EmptyState compact title="No students match" description={`Nothing found for “${query}”. Try a name, @username or #id.`} />
                </Card>
              ) : (
                <ResponsiveTable<Row>
                  columns={columns}
                  rows={visible}
                  rowKey={(row) => row.sub.id}
                  sort={tableSort ?? undefined}
                  onSort={(next) => setTableSort(next)}
                  caption={`Leaderboard for ${exam.title}`}
                  renderCard={(row) => (
                    <Card className="flex items-center gap-3 p-3.5">
                      <RankMark rank={row.rank} />
                      <div className="min-w-0 flex-1">
                        <StudentCell
                          name={row.sub.student.name}
                          username={row.sub.student.username}
                          publicId={row.sub.student.publicId}
                          photoURL={row.sub.student.photoURL}
                          to={links.review(examId, row.sub.id)}
                          ariaLabel={`Open the attempt by ${row.sub.student.name}`}
                        />
                        <p className="mt-1 pl-11 text-xs text-muted tabular">
                          {formatMarks(row.sub.grading?.obtained)} / {formatMarks(row.sub.grading?.total)} · attempt #{row.sub.attempt}
                        </p>
                      </div>
                      <span className="shrink-0 text-base font-semibold text-foreground tabular">{formatPercent(row.percent)}</span>
                    </Card>
                  )}
                />
              )}

              <p className="text-xs text-muted no-print">
                Ties share a rank; the earlier graded attempt keeps the higher place. Only fully marked attempts are ranked.
              </p>
            </>
          )}
        </>
      )}
    </>
  );
}

export default ExamLeaderboardPage;