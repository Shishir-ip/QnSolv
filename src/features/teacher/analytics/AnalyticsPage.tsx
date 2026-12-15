import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChartColumn, Download, FilePlus2, FileText, Users, WifiOff } from 'lucide-react';
import type { Exam, Submission } from '@shared/types';
import { PageHeader } from '@/components/kit/PageHeader';
import { Button, buttonLinkClass } from '@/components/ui/Button';
import { Card, StatCard } from '@/components/ui/Card';
import { Segmented } from '@/components/ui/Controls';
import { EmptyState, Skeleton } from '@/components/ui/Navigation';
import { useNetwork } from '@/stores/netStore';
import { formatNumber, formatPercent, pluralize } from '@/lib/format';
import { useDocumentTitle, useNow } from '@/lib/hooks';
import { cn } from '@/lib/cn';
import { downloadCsv, todayStamp } from '../lib/csv';
import { links } from '../lib/links';
import { useTeacherExams, useTeacherSubmissions } from '../lib/hooks';
import {
  collectQuestionStats,
  DAY_MS,
  isScored,
  mean,
  needsMarking,
  scoreOf,
  share,
  type Band,
} from '../lib/stats';
import { DataError, ExamBadge, Loading, SearchInput, SectionCard, Sparkline, VerdictBar, VerdictLegend, emptyCounts } from '../lib/ui';

type Range = '7' | '30' | '90' | 'all';

const RANGE_OPTIONS: Array<{ value: Range; label: string }> = [
  { value: '7', label: '7 days' },
  { value: '30', label: '30 days' },
  { value: '90', label: '90 days' },
  { value: 'all', label: 'All time' },
];

const RANGE_DAYS: Record<Range, number | null> = { '7': 7, '30': 30, '90': 90, all: null };

interface ExamRow {
  exam: Exam;
  attempts: number;
  scored: number;
  average: number | null;
  highest: number | null;
  passRate: number | null;
  trend: number[];
}

function buildRows(exams: Exam[], subs: Submission[]): ExamRow[] {
  const byExam = new Map<string, Submission[]>();
  for (const sub of subs) {
    const list = byExam.get(sub.examId) ?? [];
    list.push(sub);
    byExam.set(sub.examId, list);
  }
  return exams.map((exam) => {
    const list = byExam.get(exam.id) ?? [];
    const scoredSubs = list.filter(isScored);
    const percents = scoredSubs.map((sub) => scoreOf(sub)).filter((value): value is number => value !== null);
    const passPercent = exam.settings.passPercent;
    const trend = [...scoredSubs]
      .sort((a, b) => (a.submittedAt ?? 0) - (b.submittedAt ?? 0))
      .slice(-12)
      .map((sub) => scoreOf(sub) ?? 0);
    return {
      exam,
      attempts: list.length,
      scored: scoredSubs.length,
      average: mean(percents),
      highest: percents.length > 0 ? Math.max(...percents) : null,
      passRate: passPercent > 0 && percents.length > 0 ? share(percents.filter((value) => value >= passPercent).length, percents.length) : null,
      trend,
    };
  });
}

/** Attempts per day as a quiet bar chart; the tallest bar sets the scale. */
function ActivityChart({ subs, days, now }: { subs: Submission[]; days: number; now: number }) {
  const buckets = useMemo(() => {
    const counts = new Array<number>(days).fill(0);
    const start = now - (days - 1) * DAY_MS;
    for (const sub of subs) {
      const at = sub.submittedAt ?? sub.startedAt;
      const index = Math.floor((at - start) / DAY_MS);
      if (index >= 0 && index < days) counts[index]!++;
    }
    return counts;
  }, [subs, days, now]);

  const peak = Math.max(1, ...buckets);
  const total = buckets.reduce((sum, value) => sum + value, 0);
  const labelEvery = days > 14 ? Math.ceil(days / 7) : 1;

  return (
    <div>
      <div className="flex h-32 items-end gap-[3px]" role="img" aria-label={`${pluralize(total, 'attempt')} in the last ${days} days`}>
        {buckets.map((count, index) => (
          <div key={index} className="group relative flex-1">
            <div
              className={cn('w-full rounded-t-xs transition-colors', count > 0 ? 'bg-ink group-hover:bg-ink-hover' : 'bg-surface-3')}
              style={{ height: `${Math.max(count > 0 ? 6 : 2, (count / peak) * 128)}px` }}
            />
            <span className="pointer-events-none absolute -top-7 left-1/2 z-10 -translate-x-1/2 rounded-md bg-ink px-1.5 py-0.5 text-[11px] whitespace-nowrap text-ink-foreground opacity-0 shadow-float transition-opacity group-hover:opacity-100">
              {count} · {new Date(now - (days - 1 - index) * DAY_MS).toLocaleDateString('en', { month: 'short', day: 'numeric' })}
            </span>
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-[11px] text-muted-2">
        {buckets.map((_, index) =>
          index % labelEvery === 0 || index === days - 1 ? (
            <span key={index}>{new Date(now - (days - 1 - index) * DAY_MS).toLocaleDateString('en', { month: 'short', day: 'numeric' })}</span>
          ) : null,
        )}
      </div>
    </div>
  );
}

const BANDS: Array<{ label: string; min: number; max: number; tone: Band }> = [
  { label: '0–20%', min: 0, max: 20, tone: 'low' },
  { label: '20–40%', min: 20, max: 40, tone: 'low' },
  { label: '40–60%', min: 40, max: 60, tone: 'mid' },
  { label: '60–80%', min: 60, max: 80, tone: 'mid' },
  { label: '80–100%', min: 80, max: 101, tone: 'high' },
];

const bandBar: Record<Band, string> = { high: 'bg-success', mid: 'bg-warning', low: 'bg-danger' };

function ScoreDistribution({ percents }: { percents: number[] }) {
  const counts = BANDS.map((band) => percents.filter((value) => value >= band.min && value < band.max).length);
  const peak = Math.max(1, ...counts);
  if (percents.length === 0) return <p className="py-6 text-center text-sm text-muted">No scored attempts in this period yet.</p>;
  return (
    <div className="space-y-2.5">
      {BANDS.map((band, index) => (
        <div key={band.label} className="flex items-center gap-3">
          <span className="w-16 shrink-0 text-xs text-muted tabular">{band.label}</span>
          <div className="h-4 flex-1 overflow-hidden rounded-xs bg-surface-3">
            <div className={cn('h-full rounded-xs transition-[width] duration-500', bandBar[band.tone])} style={{ width: `${(counts[index]! / peak) * 100}%` }} />
          </div>
          <span className="w-8 shrink-0 text-right text-xs font-medium text-foreground tabular">{counts[index]}</span>
        </div>
      ))}
    </div>
  );
}

function AnalyticsSkeleton() {
  return (
    <Loading label="Loading analytics">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-28 rounded-xl" />
        ))}
      </div>
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-64 rounded-xl" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
      <Skeleton className="mt-4 h-72 rounded-xl" />
    </Loading>
  );
}

export function AnalyticsPage() {
  useDocumentTitle('Analytics');
  const examsLive = useTeacherExams();
  const subsLive = useTeacherSubmissions();
  const online = useNetwork((s) => s.online);
  const now = useNow(60_000);

  const [range, setRange] = useState<Range>('30');
  const [query, setQuery] = useState('');

  const exams = examsLive.data;
  const allSubs = subsLive.data;
  const ready = exams !== null && allSubs !== null;
  const error = examsLive.error ?? subsLive.error;

  const days = RANGE_DAYS[range];
  const subs = useMemo(() => {
    const list = allSubs ?? [];
    if (days === null) return list;
    const cutoff = now - days * DAY_MS;
    return list.filter((sub) => (sub.submittedAt ?? sub.startedAt) >= cutoff);
  }, [allSubs, days, now]);

  const summary = useMemo(() => {
    const list = exams ?? [];
    const scored = subs.map((sub) => scoreOf(sub)).filter((value): value is number => value !== null);
    const students = new Set(subs.map((sub) => sub.studentUid));
    const passPercents = list.filter((exam) => exam.settings.passPercent > 0);
    const passChecks = subs
      .filter((sub) => isScored(sub) && sub.grading)
      .map((sub) => {
        const exam = list.find((item) => item.id === sub.examId);
        return exam && exam.settings.passPercent > 0 ? (sub.grading?.percent ?? 0) >= exam.settings.passPercent : null;
      })
      .filter((value): value is boolean => value !== null);
    return {
      exams: list.length,
      published: list.filter((exam) => exam.status === 'published').length,
      attempts: subs.length,
      students: students.size,
      average: mean(scored),
      awaiting: subs.filter(needsMarking).length,
      passRate: passChecks.length > 0 ? share(passChecks.filter(Boolean).length, passChecks.length) : null,
      hasPassMark: passPercents.length > 0,
      percents: scored,
    };
  }, [exams, subs]);

  const rows = useMemo(() => {
    const list = buildRows(exams ?? [], subs);
    const q = query.trim().toLowerCase();
    return list
      .filter((row) => !q || row.exam.title.toLowerCase().includes(q) || row.exam.subject.toLowerCase().includes(q))
      .sort((a, b) => b.attempts - a.attempts || b.exam.updatedAt - a.exam.updatedAt);
  }, [exams, subs, query]);

  const verdictCounts = useMemo(() => {
    const counts = emptyCounts();
    for (const stat of collectQuestionStats(subs).values()) {
      for (const verdict of Object.keys(counts) as Array<keyof typeof counts>) counts[verdict] += stat.counts[verdict];
    }
    return counts;
  }, [subs]);
  const verdictTotal = Object.values(verdictCounts).reduce((sum, value) => sum + value, 0);

  const exportCsv = () => {
    const header = ['Exam', 'Subject', 'Status', 'Attempts', 'Scored', 'Average %', 'Highest %', 'Pass rate %'];
    const body = rows.map((row) => [
      row.exam.title,
      row.exam.subject,
      row.exam.status,
      row.attempts,
      row.scored,
      row.average === null ? '' : Math.round(row.average * 10) / 10,
      row.highest ?? '',
      row.passRate ?? '',
    ]);
    downloadCsv(`qnsolv-analytics-${todayStamp()}.csv`, [header, ...body]);
  };

  const retry = () => {
    examsLive.retry();
    subsLive.retry();
  };

  const chartDays = days === null ? 30 : Math.min(days, 30);

  return (
    <>
      <PageHeader
        title="Analytics"
        description="How your exams are performing — attempts, scores and trends across every class."
        actions={
          ready && (exams?.length ?? 0) > 0 ? (
            <Button variant="secondary" onClick={exportCsv}>
              <Download aria-hidden /> Export CSV
            </Button>
          ) : undefined
        }
      />

      {!online && (
        <div role="status" className="flex items-center gap-3 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-foreground">
          <WifiOff className="size-4 shrink-0 text-warning" aria-hidden />
          You are offline. Analytics refresh when you reconnect.
        </div>
      )}

      {error && !ready && <DataError message={error} onRetry={retry} title="Could not load analytics" />}
      {!ready && !error && <AnalyticsSkeleton />}

      {ready && exams.length === 0 && (
        <Card>
          <EmptyState
            icon={ChartColumn}
            title="Nothing to analyse yet"
            description="Create your first exam and publish it — attempts and scores will show up here."
            action={
              <Link to={links.newExam} className={buttonLinkClass('primary', 'md')}>
                <FilePlus2 aria-hidden /> Create an exam
              </Link>
            }
          />
        </Card>
      )}

      {ready && exams.length > 0 && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Segmented<Range> options={RANGE_OPTIONS} value={range} onChange={setRange} ariaLabel="Time range" />
            <p className="text-xs text-muted">
              {days === null ? 'All recorded attempts' : `Attempts from the last ${days} days`}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatCard label="Attempts" value={formatNumber(summary.attempts)} hint={pluralize(summary.students, 'student')} icon={FileText} />
            <StatCard label="Average score" value={summary.average === null ? '—' : formatPercent(Math.round(summary.average * 10) / 10)} hint={`${formatNumber(summary.percents.length)} scored attempts`} />
            <StatCard
              label="Pass rate"
              value={summary.passRate === null ? '—' : `${summary.passRate}%`}
              hint={summary.hasPassMark ? 'Across exams with a pass mark' : 'No exam sets a pass mark'}
              tone="success"
            />
            <StatCard
              label="Awaiting marking"
              value={formatNumber(summary.awaiting)}
              hint={summary.awaiting > 0 ? 'Open results to mark them' : 'Nothing waiting'}
              tone={summary.awaiting > 0 ? 'warning' : 'neutral'}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <SectionCard title="Activity" description={`Attempts per day · last ${chartDays} days`}>
              <ActivityChart subs={subs} days={chartDays} now={now} />
            </SectionCard>
            <SectionCard title="Score distribution" description="Final scores of marked attempts in this period">
              <ScoreDistribution percents={summary.percents} />
            </SectionCard>
          </div>

          <SectionCard
            title="Answer outcomes"
            description="Every graded question across your exams in this period"
            action={<VerdictLegend counts={verdictCounts} />}
          >
            <VerdictBar counts={verdictCounts} total={verdictTotal} className="h-3" />
            <p className="mt-3 text-xs text-muted">
              {verdictTotal === 0
                ? 'No graded questions in this period yet.'
                : `${formatNumber(verdictTotal)} graded answers · ${formatPercent(share(verdictCounts.correct, verdictTotal) ?? 0)} fully correct.`}
            </p>
          </SectionCard>

          <SectionCard
            title="Per exam"
            description={`${pluralize(rows.length, 'exam')} · sorted by attempts`}
            action={<SearchInput value={query} onChange={setQuery} placeholder="Find an exam…" ariaLabel="Search exams" className="w-full sm:w-56" />}
            bodyClassName="p-0 pt-0"
          >
            {rows.length === 0 ? (
              <EmptyState compact title="No exams match" description={`Nothing found for “${query}”.`} />
            ) : (
              <ul className="divide-y divide-line">
                {rows.map((row) => (
                  <li key={row.exam.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5">
                    <div className="min-w-0 flex-1 basis-48">
                      <Link to={links.results(row.exam.id)} className="block truncate text-sm font-medium text-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-foreground">
                        {row.exam.title}
                      </Link>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <ExamBadge status={row.exam.status} />
                        {row.exam.subject && <span className="text-xs text-muted">{row.exam.subject}</span>}
                      </div>
                    </div>
                    <div className="w-20 text-right">
                      <p className="text-sm font-semibold text-foreground tabular">{formatNumber(row.attempts)}</p>
                      <p className="text-[11px] text-muted">attempts</p>
                    </div>
                    <div className="w-20 text-right">
                      <p className="text-sm font-semibold text-foreground tabular">{row.average === null ? '—' : formatPercent(Math.round(row.average * 10) / 10)}</p>
                      <p className="text-[11px] text-muted">average</p>
                    </div>
                    <div className="hidden w-20 text-right sm:block">
                      <p className="text-sm font-semibold text-foreground tabular">{row.highest === null ? '—' : formatPercent(row.highest)}</p>
                      <p className="text-[11px] text-muted">highest</p>
                    </div>
                    <div className="hidden w-20 text-right md:block">
                      <p className="text-sm font-semibold text-foreground tabular">{row.passRate === null ? '—' : `${row.passRate}%`}</p>
                      <p className="text-[11px] text-muted">pass rate</p>
                    </div>
                    <Sparkline
                      values={row.trend}
                      tone={row.trend.length > 1 ? (row.trend[row.trend.length - 1]! >= row.trend[0]! ? 'up' : 'down') : 'flat'}
                      label={`Recent scores for ${row.exam.title}`}
                    />
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>

          <p className="flex items-center gap-2 text-xs text-muted">
            <Users className="size-3.5" aria-hidden />
            {pluralize(summary.students, 'unique student')} attempted your exams in this period · {pluralize(summary.published, 'published exam')} of {summary.exams}.
          </p>
        </>
      )}
    </>
  );
}

export default AnalyticsPage;