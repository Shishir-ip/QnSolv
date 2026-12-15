import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { CheckCheck, ChevronRight, ClipboardCheck, FileText, LibraryBig, Plus, Share2, Smartphone, Users, type LucideIcon } from 'lucide-react';
import { isNative } from '@/platform';
import type { Exam, Submission } from '@shared/types';
import { useAuth } from '@/stores/authStore';
import { useRoster } from '@/data/roster';
import { PageHeader } from '@/components/kit/PageHeader';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { buttonLinkClass } from '@/components/ui/Button';
import { StatCard } from '@/components/ui/Card';
import { EmptyState, Skeleton } from '@/components/ui/Navigation';
import { useDocumentTitle, useMediaQuery } from '@/lib/hooks';
import { formatNumber, formatPercent, formatRelative, pluralize } from '@/lib/format';
import { cn } from '@/lib/cn';
import { links } from './lib/links';
import { useTeacherExams, useTeacherSubmissions } from './lib/hooks';
import { bandOf, bandTone, byNewest, examStatusMeta, isFinished, needsMarking, percentOf, scoreOf, submissionStatusMeta } from './lib/stats';
import { DataError, FadeUp, Loading, SectionCard, toneBg } from './lib/ui';

const QUICK_ACTIONS: Array<{ to: string; label: string; text: string; icon: LucideIcon }> = [
  { to: links.newExam, label: 'New exam', text: 'Start from a blank exam', icon: Plus },
  { to: links.exams, label: 'Share an exam', text: 'Assign students or copy a link', icon: Share2 },
  { to: links.bank, label: 'Question bank', text: 'Reuse saved questions', icon: LibraryBig },
  { to: links.students, label: 'Students', text: 'Roster and results', icon: Users },
];

const rowLink = 'flex items-center gap-3 px-5 py-3 outline-none transition-colors duration-150 hover:bg-surface-2/60 focus-visible:bg-surface-2';

function DashboardSkeleton() {
  return (
    <Loading label="Loading your dashboard">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-28 rounded-xl" />
        ))}
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Skeleton className="h-80 rounded-xl" />
        <Skeleton className="h-80 rounded-xl" />
      </div>
    </Loading>
  );
}

function QuickActions() {
  return (
    <section aria-labelledby="quick-actions-title">
      <h2 id="quick-actions-title" className="sr-only">
        Quick actions
      </h2>
      <div className="grid grid-cols-2 gap-3">
        {QUICK_ACTIONS.map((action) => (
          <Link
            key={action.to}
            to={action.to}
            className="group flex flex-col gap-3 rounded-xl border border-line bg-surface p-4 outline-none shadow-card transition-[transform,border-color] duration-200 hover:-translate-y-px hover:border-line-strong focus-visible:ring-2 focus-visible:ring-foreground active:translate-y-0"
          >
            <span className="grid size-9 place-items-center rounded-lg bg-surface-3 text-foreground transition-colors duration-200 group-hover:bg-ink group-hover:text-ink-foreground [&_svg]:size-[18px]">
              <action.icon aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-foreground">{action.label}</span>
              <span className="mt-0.5 block text-xs leading-5 text-muted">{action.text}</span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}

function MarkingQueue({ items, total, exams }: { items: Submission[]; total: number; exams: Map<string, { title: string }> }) {
  return (
    <SectionCard
      title="Needs your marking"
      description="Written answers are waiting for your marks."
      action={<Badge tone={total > 0 ? 'warning' : 'neutral'}>{formatNumber(total)}</Badge>}
      bodyClassName="p-0"
    >
      {items.length === 0 ? (
        <div className="flex flex-col items-center px-6 py-10 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-success-soft text-success [&_svg]:size-6">
            <CheckCheck aria-hidden />
          </span>
          <p className="mt-3 text-[15px] font-semibold text-foreground">All caught up</p>
          <p className="mt-1 max-w-xs text-sm leading-6 text-muted">No attempts are waiting for your marks. New submissions show up here.</p>
        </div>
      ) : (
        <ul className="divide-y divide-line">
          {items.map((sub, index) => {
            const exam = exams.get(sub.examId);
            const body = (
              <>
                <Avatar name={sub.student.name} src={sub.student.photoURL} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-foreground">{sub.student.name}</span>
                  <span className="block truncate text-xs text-muted">
                    {exam?.title ?? 'Removed exam'} · {formatRelative(sub.submittedAt)}
                  </span>
                </span>
                {exam && (
                  <span className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-line px-3 text-xs font-medium text-foreground">
                    Review <ChevronRight className="size-3.5" aria-hidden />
                  </span>
                )}
              </>
            );
            return (
              <FadeUp key={sub.id} index={index} as="li">
                {exam ? (
                  <Link to={links.review(sub.examId, sub.id)} className={rowLink}>
                    {body}
                  </Link>
                ) : (
                  <div className={rowLink}>{body}</div>
                )}
              </FadeUp>
            );
          })}
        </ul>
      )}
      {total > items.length && (
        <p className="border-t border-line px-5 py-3 text-xs text-muted">
          and {formatNumber(total - items.length)} more. Open an exam's results to mark the rest.
        </p>
      )}
    </SectionCard>
  );
}

function RecentExams({ exams, perExam }: { exams: Exam[]; perExam: Map<string, { attempts: number; scored: number[] }> }) {
  if (exams.length === 0) {
    return (
      <SectionCard title="Recent exams" description="Your latest exams and how they're going.">
        <EmptyState
          icon={FileText}
          compact
          title="No exams yet"
          description="Create your first exam, add questions and share it with your students."
          action={
            <Link to={links.newExam} className={buttonLinkClass('primary', 'md')}>
              <Plus aria-hidden /> Create an exam
            </Link>
          }
        />
      </SectionCard>
    );
  }
  return (
    <SectionCard
      title="Recent exams"
      description="Your latest exams and how they're going."
      action={
        <Link to={links.exams} className={buttonLinkClass('ghost', 'md', 'text-muted hover:text-foreground')}>
          View all
        </Link>
      }
      bodyClassName="p-0"
    >
      <ul className="divide-y divide-line">
        {exams.map((exam, index) => {
          const stats = perExam.get(exam.id);
          const average = stats && stats.scored.length > 0 ? stats.scored.reduce((sum, value) => sum + value, 0) / stats.scored.length : null;
          const meta = examStatusMeta[exam.status];
          return (
            <FadeUp key={exam.id} index={index} as="li">
              <div className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <Link to={links.results(exam.id)} className="max-w-full truncate rounded-xs text-sm font-medium text-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-foreground">
                      {exam.title}
                    </Link>
                    <Badge tone={meta.tone} dot>
                      {meta.label}
                    </Badge>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-muted">
                    {[exam.subject, pluralize(stats?.attempts ?? 0, 'attempt'), average === null ? 'No marks yet' : `${formatPercent(average)} average`]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <Link to={links.results(exam.id)} className={buttonLinkClass('secondary', 'md')}>
                    Results
                  </Link>
                  <Link to={links.editExam(exam.id)} className={buttonLinkClass('secondary', 'md')}>
                    Edit
                  </Link>
                </div>
              </div>
            </FadeUp>
          );
        })}
      </ul>
    </SectionCard>
  );
}

function RecentActivity({ items, exams }: { items: Submission[]; exams: Map<string, { title: string }> }) {
  return (
    <SectionCard title="Recent activity" description="The latest finished attempts across your exams.">
      {items.length === 0 ? (
        <EmptyState icon={ClipboardCheck} compact title="No attempts yet" description="Once students submit an exam, their results appear here." />
      ) : (
        <ul className="-mx-2 divide-y divide-line">
          {items.map((sub, index) => {
            const percent = percentOf(sub);
            const tone = percent === null ? null : bandTone[bandOf(percent)];
            return (
              <FadeUp key={sub.id} index={index} as="li">
                <Link to={links.review(sub.examId, sub.id)} className="flex items-center gap-3 rounded-lg px-2 py-2.5 outline-none transition-colors duration-150 hover:bg-surface-2/60 focus-visible:ring-2 focus-visible:ring-foreground">
                  <Avatar name={sub.student.name} src={sub.student.photoURL} size="xs" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-foreground">{sub.student.name}</span>
                    <span className="block truncate text-xs text-muted">{exams.get(sub.examId)?.title ?? 'Removed exam'}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    {percent === null ? (
                      <span className="block text-sm font-medium text-muted">{submissionStatusMeta[sub.status].label}</span>
                    ) : (
                      <span className="flex items-center justify-end gap-1.5 text-sm font-medium text-foreground tabular">
                        <span className={cn('size-2 rounded-full', toneBg[tone ?? 'neutral'])} aria-hidden />
                        {formatPercent(percent)}
                      </span>
                    )}
                    <span className="block text-xs text-muted">{formatRelative(sub.submittedAt)}</span>
                  </span>
                </Link>
              </FadeUp>
            );
          })}
        </ul>
      )}
    </SectionCard>
  );
}

export function TeacherHomePage() {
  useDocumentTitle('Dashboard');
  const record = useAuth((s) => s.record);
  const examsLive = useTeacherExams();
  const submissionsLive = useTeacherSubmissions();
  const roster = useRoster();
  // Icons squeeze the label on very narrow phones; the tiles stay readable without them.
  const roomForIcons = useMediaQuery('(min-width: 480px)');

  const exams = examsLive.data;
  const subs = submissionsLive.data;
  const ready = exams !== null && subs !== null && roster !== null;
  const error = examsLive.error ?? submissionsLive.error;

  const summary = useMemo(() => {
    const list = subs ?? [];
    const scored = list.map(scoreOf).filter((value): value is number => value !== null);
    return {
      attempts: list.length,
      awaiting: list.filter(needsMarking).length,
      scored: scored.length,
      average: scored.length > 0 ? scored.reduce((sum, value) => sum + value, 0) / scored.length : null,
    };
  }, [subs]);

  const toMark = useMemo(() => (subs ?? []).filter(needsMarking).sort(byNewest), [subs]);
  const activity = useMemo(() => (subs ?? []).filter(isFinished).sort(byNewest).slice(0, 8), [subs]);
  const recentExams = useMemo(() => (exams ?? []).slice(0, 5), [exams]);

  const examTitles = useMemo(() => new Map((exams ?? []).map((exam) => [exam.id, { title: exam.title }])), [exams]);

  const perExam = useMemo(() => {
    const map = new Map<string, { attempts: number; scored: number[] }>();
    for (const sub of subs ?? []) {
      const entry = map.get(sub.examId) ?? { attempts: 0, scored: [] };
      entry.attempts++;
      const score = scoreOf(sub);
      if (score !== null) entry.scored.push(score);
      map.set(sub.examId, entry);
    }
    return map;
  }, [subs]);

  const retry = () => {
    examsLive.retry();
    submissionsLive.retry();
  };

  const firstName = record?.name.trim().split(/\s+/)[0];
  const published = (exams ?? []).filter((exam) => exam.status === 'published').length;
  const assignedStudents = (roster ?? []).filter((entry) => entry.examsAssigned > 0).length;

  return (
    <>
      <PageHeader
        title={
          <>
            Welcome back, <span className="text-muted">{firstName || 'teacher'}</span>
          </>
        }
        description="Here's how your exams are going."
        actions={
          <>
            {!isNative && (
              <Link to="/download" className={buttonLinkClass('secondary', 'md')}>
                <Smartphone aria-hidden /> Get the app
              </Link>
            )}
            <Link
              to={links.profile}
              aria-label="Your profile"
              className="inline-flex h-10 max-w-full items-center gap-2 rounded-full border border-line bg-surface pl-1 pr-3.5 text-sm font-medium text-foreground transition-colors duration-200 hover:border-line-strong hover:bg-surface-2"
            >
              <Avatar name={record?.name} src={record?.photoURL} size="sm" />
              <span className="max-w-36 truncate">{record ? `@${record.usernameDisplay ?? record.username ?? record.name}` : 'Your profile'}</span>
            </Link>
          </>
        }
      />

      {error && !ready && <DataError message={error} onRetry={retry} title="Could not load your dashboard" />}
      {!ready && !error && <DashboardSkeleton />}

      {ready && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Exams" value={formatNumber(exams.length)} hint={`${formatNumber(published)} published`} icon={roomForIcons ? FileText : undefined} />
            <StatCard label="Students" value={formatNumber(roster.length)} hint={`${formatNumber(assignedStudents)} assigned at least once`} icon={roomForIcons ? Users : undefined} />
            <StatCard
              label="Attempts"
              value={formatNumber(summary.attempts)}
              hint={summary.awaiting > 0 ? `${formatNumber(summary.awaiting)} awaiting marking` : 'Across all exams'}
              icon={roomForIcons ? ClipboardCheck : undefined}
              tone={summary.awaiting > 0 ? 'warning' : 'neutral'}
            />
            <StatCard
              label="Average score"
              value={summary.average === null ? '—' : formatPercent(summary.average)}
              hint={summary.scored > 0 ? `Across ${pluralize(summary.scored, 'marked attempt')}` : 'No marked attempts yet'}
              icon={roomForIcons ? FileText : undefined}
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <FadeUp className="min-w-0 lg:order-1">
              <MarkingQueue items={toMark.slice(0, 5)} total={toMark.length} exams={examTitles} />
            </FadeUp>
            <FadeUp index={1} className="min-w-0 lg:order-2">
              <RecentExams exams={recentExams} perExam={perExam} />
            </FadeUp>
            <FadeUp index={2} className="min-w-0 lg:order-4">
              <RecentActivity items={activity} exams={examTitles} />
            </FadeUp>
            <FadeUp index={3} className="lg:order-3">
              <QuickActions />
            </FadeUp>
          </div>
        </>
      )}
    </>
  );
}
