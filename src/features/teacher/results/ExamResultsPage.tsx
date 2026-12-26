import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ChevronDown, ClipboardCheck, Download, Pencil, Printer, Share2, TriangleAlert, Trophy } from 'lucide-react';
import type { FinalizeResponse } from '@shared/api-contract';
import { APP_NAME } from '@shared/constants';
import type { Submission } from '@shared/types';
import { apiPost } from '@/api/client';
import { PageHeader } from '@/components/kit/PageHeader';
import { Button, buttonLinkClass } from '@/components/ui/Button';
import { Card, StatCard } from '@/components/ui/Card';
import { Menu, Ring, Skeleton, Tabs } from '@/components/ui/Navigation';
import { confirm } from '@/stores/confirmStore';
import { describeError, toast } from '@/stores/toastStore';
import { formatDateTime, formatDuration, formatMarks, formatNumber, formatPercent, pluralize } from '@/lib/format';
import { useDocumentTitle, useNow } from '@/lib/hooks';
import { links } from '../lib/links';
import { useExam, useExamAccess, useExamBundle, useExamSubmissions } from '../lib/hooks';
import { collectQuestionStats, didPass, isOverdue, needsMarking, scoreOf, showAnswersLabel } from '../lib/stats';
import { DataError, ExamBadge, Loading } from '../lib/ui';
import { printReport } from '../lib/print';
import { StudentsPanel } from './StudentsPanel';
import { QuestionStats } from './QuestionStats';
import { SurveyResults } from './SurveyResults';
import { downloadResultsCsv } from './export';

type Tab = 'students' | 'questions';

function settingsLine(exam: NonNullable<ReturnType<typeof useExam>['data']>): string {
  const { settings } = exam;
  const parts = [
    settings.durationSec ? formatDuration(settings.durationSec) : 'No time limit',
    settings.deadlineAt ? `Due ${formatDateTime(settings.deadlineAt)}` : 'No deadline',
    pluralize(settings.attempts, exam.kind === 'survey' ? 'response' : 'attempt'),
  ];
  if (exam.kind !== 'survey') parts.push(`Answers: ${showAnswersLabel[settings.showAnswers]}`);
  return parts.join(' · ');
}

function ResultsSkeleton() {
  return (
    <Loading label="Loading results">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} className="h-28 rounded-xl" />
        ))}
      </div>
      <Skeleton className="mt-6 h-96 rounded-xl" />
    </Loading>
  );
}

function QuestionsTab({ state, subs, survey }: { state: ReturnType<typeof useExamBundle>; subs: Submission[]; survey: boolean }) {
  const bundle = state.bundle;
  if (!bundle && state.error) return <DataError message={state.error} onRetry={() => void state.refresh()} title="Could not load the questions" />;
  if (!bundle) {
    return (
      <Loading label={survey ? 'Loading responses' : 'Loading question statistics'}>
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-32 rounded-xl" />
          ))}
        </div>
      </Loading>
    );
  }
  if (survey) return <SurveyResults questions={bundle.questions} subs={subs} />;
  return <QuestionStats questions={bundle.questions} stats={collectQuestionStats(subs)} attempts={subs.filter((sub) => sub.grading !== null).length} />;
}

export function ExamResultsPage() {
  const { examId = '' } = useParams<{ examId: string }>();
  const [tab, setTab] = useState<Tab>('students');
  const [finalizing, setFinalizing] = useState(false);

  const live = useExam(examId);
  // Questions and answer keys are only needed by the Questions tab, so they load on demand.
  const bundleState = useExamBundle(examId, tab === 'questions');
  const subsLive = useExamSubmissions(examId);
  const accessLive = useExamAccess(examId);
  const now = useNow(30_000);

  const exam = live.data;
  const subs = subsLive.data;
  const ready = exam !== null && subs !== null;
  const error = live.error ?? subsLive.error;
  const isSurvey = exam?.kind === 'survey';

  useDocumentTitle(exam ? `Results · ${exam.title}` : 'Results');

  const summary = useMemo(() => {
    const list = subs ?? [];
    const scored = list
      .map((sub) => ({ sub, percent: scoreOf(sub) }))
      .filter((row): row is { sub: Submission; percent: number } => row.percent !== null);
    const percents = scored.map((row) => row.percent);
    const passPercent = exam?.settings.passPercent ?? 0;
    return {
      attempts: list.length,
      inProgress: list.filter((sub) => sub.status === 'inProgress').length,
      graded: list.filter((sub) => sub.status === 'graded').length,
      awaiting: list.filter(needsMarking).length,
      scored: scored.length,
      average: percents.length > 0 ? percents.reduce((sum, value) => sum + value, 0) / percents.length : null,
      highest: percents.length > 0 ? Math.max(...percents) : null,
      passRate: passPercent > 0 && scored.length > 0 ? Math.round((scored.filter((row) => didPass(row.percent, passPercent)).length / scored.length) * 100) : null,
      overdue: exam ? list.filter((sub) => isOverdue(sub, exam.settings.deadlineAt, now)).length : 0,
    };
  }, [subs, exam, now]);

  const finalize = async () => {
    const count = summary.overdue;
    const ok = await confirm({
      title: `Finalize ${pluralize(count, 'expired attempt')}?`,
      description: 'Each one will be submitted with the answers saved so far and move to your marking queue.',
      confirmLabel: 'Finalize',
      icon: ClipboardCheck,
    });
    if (!ok) return;
    setFinalizing(true);
    try {
      const result = await apiPost<FinalizeResponse>('/api/exams/finalize', { examId });
      if (result.finalized > 0) toast.success(`${pluralize(result.finalized, 'attempt')} finalized`, 'They were submitted and are ready for your marks.');
      else toast.info('Nothing to finalize', 'Every open attempt is still within its time.');
    } catch (err) {
      toast.error('Could not finalize attempts', describeError(err));
    } finally {
      setFinalizing(false);
    }
  };

  const retry = () => {
    live.retry();
    subsLive.retry();
  };

  const passPercent = exam?.settings.passPercent ?? 0;

  return (
    <>
      <PageHeader
        className="no-print"
        back={links.exams}
        title={
          exam ? (
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <span className="min-w-0">{exam.title}</span>
              <ExamBadge status={exam.status} />
            </span>
          ) : (
            <Skeleton className="h-7 w-64 max-w-full" />
          )
        }
        description={
          exam ? (
            <>
              <span className="block">{[exam.subject, pluralize(exam.questionCount, 'question'), isSurvey ? 'Survey · no marks' : `${formatMarks(exam.totalMarks)} marks`].filter(Boolean).join(' · ')}</span>
              <span className="block">{settingsLine(exam)}</span>
            </>
          ) : (
            <Skeleton className="mt-2 h-9 w-80 max-w-full" />
          )
        }
        actions={
          exam ? (
            <>
              <Link to={links.shareExam(exam.id)} className={buttonLinkClass('secondary', 'md')}>
                <Share2 aria-hidden /> Share
              </Link>
              <Link to={links.editExam(exam.id)} className={buttonLinkClass('secondary', 'md')}>
                <Pencil aria-hidden /> Edit
              </Link>
              {!isSurvey && (
                <Link to={links.leaderboard(exam.id)} className={buttonLinkClass('secondary', 'md')}>
                  <Trophy aria-hidden /> Leaderboard
                </Link>
              )}
              <Menu
                trigger={({ toggle }) => (
                  <Button variant="secondary" onClick={toggle}>
                    Export <ChevronDown aria-hidden />
                  </Button>
                )}
                items={[
                  { label: 'Download CSV', icon: Download, onSelect: () => downloadResultsCsv(exam, subs ?? []) },
                  { label: 'Print report', icon: Printer, onSelect: () => printReport() },
                ]}
              />
            </>
          ) : undefined
        }
      />

      {error && !ready && <DataError message={error} onRetry={retry} title="Could not load this exam" />}
      {!ready && !error && <ResultsSkeleton />}

      {exam && subs && (
        <>
          {/* Report heading for the printed page only. */}
          <div className="hidden print:block">
            <p className="text-[11px] tracking-wide text-muted uppercase">
              {APP_NAME} · Results report · {formatDateTime(now)}
            </p>
            <h2 className="mt-1 text-xl font-semibold text-foreground">{exam.title}</h2>
            <p className="text-xs text-muted">
              {exam.subject ? `${exam.subject} · ` : ''}
              {settingsLine(exam)}
            </p>
          </div>

          {summary.overdue > 0 && (
            <div role="alert" className="flex flex-col gap-3 rounded-xl border border-warning/40 bg-warning-soft px-4 py-3 sm:flex-row sm:items-center">
              <TriangleAlert className="size-5 shrink-0 text-warning" aria-hidden />
              <p className="min-w-0 flex-1 text-sm leading-6 text-foreground">
                <span className="font-semibold">
                  {pluralize(summary.overdue, 'attempt')} past {summary.overdue === 1 ? 'its' : 'their'} deadline.
                </span>{' '}
                Finalize {summary.overdue === 1 ? 'it' : 'them'} to submit with the answers saved so far.
              </p>
              <Button onClick={() => void finalize()} loading={finalizing}>
                Finalize expired attempts
              </Button>
            </div>
          )}

          {!isSurvey && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <StatCard label="Attempts" value={formatNumber(summary.attempts)} hint={summary.inProgress > 0 ? `${formatNumber(summary.inProgress)} in progress` : 'Every attempt on this exam'} />
              <StatCard
                label="Graded"
                value={formatNumber(summary.graded)}
                hint={summary.awaiting > 0 ? `${formatNumber(summary.awaiting)} awaiting marking` : 'All attempts are marked'}
                tone={summary.awaiting > 0 ? 'warning' : 'neutral'}
              />
              <Card className="flex items-center gap-4 p-4">
                <Ring value={summary.average ?? 0} size={64} stroke={6} label={summary.average === null ? 'No average yet' : `Average ${Math.round(summary.average)} percent`}>
                  <span className="text-[13px] leading-none font-semibold text-foreground tabular">{summary.average === null ? '—' : `${Math.round(summary.average)}%`}</span>
                </Ring>
                <div className="min-w-0">
                  <p className="text-xs font-medium tracking-wide text-muted uppercase">Average score</p>
                  <p className="mt-1 text-xs text-muted">{summary.scored > 0 ? `Across ${pluralize(summary.scored, 'scored attempt')}` : 'No scored attempts yet'}</p>
                </div>
              </Card>
              <StatCard label="Highest score" value={summary.highest === null ? '—' : formatPercent(summary.highest)} hint={summary.highest === null ? 'Nothing scored yet' : 'Best marked attempt'} />
              {passPercent > 0 && <StatCard label="Pass rate" value={summary.passRate === null ? '—' : `${summary.passRate}%`} hint={`${passPercent}% needed to pass`} tone="success" />}
              <StatCard label="Needs marking" value={formatNumber(summary.awaiting)} hint={summary.awaiting > 0 ? 'Open an attempt to mark it' : 'Nothing waiting'} tone={summary.awaiting > 0 ? 'warning' : 'neutral'} />
            </div>
          )}

          <Tabs<Tab>
            className="no-print"
            ariaLabel="Results view"
            value={tab}
            onChange={setTab}
            items={[
              { value: 'students', label: isSurvey ? 'Respondents' : 'Students', count: subs.length },
              { value: 'questions', label: isSurvey ? 'Responses' : 'Questions', count: exam.questionCount },
            ]}
          />

          {tab === 'students' ? (
            <StudentsPanel exam={exam} subs={subs} access={accessLive.data} accessError={accessLive.error} onRetryAccess={accessLive.retry} now={now} />
          ) : (
            <QuestionsTab state={bundleState} subs={subs} survey={isSurvey} />
          )}
        </>
      )}
    </>
  );
}

