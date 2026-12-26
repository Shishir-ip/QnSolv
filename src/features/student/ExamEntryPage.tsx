import { useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  Award,
  CalendarDays,
  ChevronRight,
  Clock,
  Eye,
  FileText,
  KeyRound,
  LogIn,
  Play,
  RotateCcw,
  Timer,
  TrendingDown,
  Trophy,
  type LucideIcon,
} from 'lucide-react';
import type { Exam, ExamException, Submission } from '@shared/types';
import type { LinkJoinResponse, StartAttemptResponse } from '@shared/api-contract';
import { ApiError, apiPost } from '@/api/client';
import { getException, getInboxEntry, loadStudentExam } from '@/data/exams';
import { useAuth } from '@/stores/authStore';
import { useNetwork } from '@/stores/netStore';
import { confirm } from '@/stores/confirmStore';
import { describeError, toast } from '@/stores/toastStore';
import { Badge } from '@/components/ui/Badge';
import { Button, buttonLinkClass } from '@/components/ui/Button';
import { Card, type Tone } from '@/components/ui/Card';
import { Checkbox } from '@/components/ui/Controls';
import { RichText } from '@/components/exam';
import { PageHeader } from '@/components/kit/PageHeader';
import { EmptyState, PageLoader, Skeleton } from '@/components/ui/Navigation';
import { useAsync, useDocumentTitle, useNow } from '@/lib/hooks';
import { formatDate, formatDateTime, formatDuration, formatMarks, formatRelative, pluralize } from '@/lib/format';
import { cn } from '@/lib/cn';
import { isPermissionDenied, summarizeExam, type ExamSummary } from './examState';
import { useSlow, useStudentSubmissions } from './hooks';
import { cachedExamSettings, primeExamSettings } from './settingsCache';
import { cameFrom, examPath, isGuestSession, resultPath, studentHomePath, takeExamPath } from './paths';
import { showAnswersLabel, leaderboardLabel, visiblePercent } from './visibility';
import { LoadFailed, OfflineBanner } from './common';
import { ExamPasswordModal, type PasswordResult } from './PasswordModal';

interface Loaded {
  exam: Exam | null;
  exception: ExamException | null;
  /** The exam exists but this account may not read it right now (not published). */
  unreadable: boolean;
}

type Action =
  | { kind: 'resume'; label: string }
  | { kind: 'start'; label: string }
  | { kind: 'upcoming'; label: string }
  | { kind: 'closed'; resultId: string | null };

function actionFor(summary: ExamSummary): Action {
  if (summary.canResume) {
    return { kind: 'resume', label: summary.state === 'timeUp' ? "See your result" : 'Resume attempt' };
  }
  if (summary.canStart) {
    const retake = summary.state === 'retake';
    return { kind: 'start', label: retake ? `Try again (attempt ${summary.attemptsUsed + 1} of ${summary.attemptsAllowed})` : 'Start exam' };
  }
  if (summary.state === 'upcoming') return { kind: 'upcoming', label: `Opens ${formatDateTime(summary.startsAt)}` };
  return { kind: 'closed', resultId: summary.hasFinished ? (summary.latest?.id ?? null) : null };
}

interface Banner {
  tone: Tone;
  text: string;
}

function bannerFor(summary: ExamSummary, bestPercent: number | null, now: number): Banner {
  const latest = summary.latest;
  switch (summary.state) {
    case 'inProgress': {
      const ends = latest?.endsAt ? ` It ends ${formatRelative(latest.endsAt, now)}, even while you're away.` : '';
      return { tone: 'warning', text: `An attempt is open.${ends}` };
    }
    case 'timeUp':
      return { tone: 'danger', text: "Time ran out. Open your attempt to submit it and see your result." };
    case 'new': {
      const due =
        summary.deadlineAt === null
          ? ''
          : summary.deadlineAt - now < 86_400_000
            ? ` It closes ${formatRelative(summary.deadlineAt, now)}.`
            : ` It closes on ${formatDateTime(summary.deadlineAt)}.`;
      return { tone: 'info', text: `You haven't started yet.${due}` };
    }
    case 'retake': {
      const left = `${pluralize(summary.attemptsLeft, 'attempt')} left.`;
      const best = bestPercent !== null ? ` Best so far: ${formatPercent(bestPercent)}.` : '';
      return { tone: 'info', text: `${left}${best}` };
    }
    case 'upcoming':
      return { tone: 'neutral', text: `This exam opens on ${formatDateTime(summary.startsAt)}.` };
    case 'awaitingMarks':
      return {
        tone: 'neutral',
        text: latest?.grading?.pending ? 'Submitted. Your written answers are waiting for the marks.' : 'Submitted. Your teacher is reviewing the results.',
      };
    case 'marked': {
      const when = latest?.gradedAt ? ` on ${formatDate(latest.gradedAt)}` : '';
      const usedUp = summary.attemptsLeft === 0 ? ` All ${summary.attemptsAllowed} attempts are used.` : '';
      return { tone: 'success', text: `Marked${when}.${usedUp}` };
    }
    case 'expired':
      return { tone: 'danger', text: summary.deadlinePassed ? 'The deadline has passed. This exam is closed.' : 'This attempt ran out of time before any answer was saved.' };
    case 'closed':
      return { tone: 'neutral', text: 'This exam is no longer open.' };
  }
}

const bannerClass: Record<Tone, string> = {
  neutral: 'border-line bg-surface-2',
  info: 'border-info/25 bg-info-soft',
  success: 'border-success/25 bg-success-soft',
  warning: 'border-warning/30 bg-warning-soft',
  danger: 'border-danger/30 bg-danger-soft',
};

function formatPercent(percent: number): string {
  return `${Number.isInteger(percent) ? percent : percent.toFixed(1)}%`;
}

function Detail({ icon: Icon, label, value, hint }: { icon: LucideIcon; label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface-3 text-foreground [&_svg]:size-[18px]">
        <Icon aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="text-xs font-medium tracking-wide text-muted uppercase">{label}</p>
        <p className="text-sm leading-6 font-medium text-foreground">{value}</p>
        {hint && <p className="text-xs leading-5 text-muted">{hint}</p>}
      </div>
    </li>
  );
}

function statusBadge(submission: Submission): { label: string; tone: Tone } {
  switch (submission.status) {
    case 'inProgress':
      return { label: 'In progress', tone: 'warning' };
    case 'graded':
      return { label: 'Marked', tone: 'success' };
    case 'expired':
      return { label: 'Expired', tone: 'danger' };
    default:
      return submission.grading?.pending ? { label: 'Awaiting marks', tone: 'info' } : { label: 'Submitted', tone: 'info' };
  }
}

export function ExamEntryPage() {
  const { examId = '' } = useParams();
  const navigate = useNavigate();
  const uid = useAuth((s) => s.user?.uid);
  const online = useNetwork((s) => s.online);
  const now = useNow(30_000);

  const [reloadKey, setReloadKey] = useState(0);
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [gone, setGone] = useState<string | null>(null);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [pledged, setPledged] = useState(false);
  const [starting, setStarting] = useState(false);

  const entry = useAsync(async () => {
    if (!uid) throw new Error('You are signed out.');
    return getInboxEntry(uid, examId);
  }, [uid, examId, reloadKey]);
  const joined = !!entry.data;
  const entrySlow = useSlow(entry.loading && entry.data === null);

  const details = useAsync(
    async (): Promise<Loaded> => {
      if (!uid) throw new Error('You are signed out.');
      const exception = await getException(examId, uid).catch(() => null);
      try {
        const { exam } = await loadStudentExam(examId);
        primeExamSettings(exam);
        return { exam, exception, unreadable: false };
      } catch (err) {
        if (isPermissionDenied(err)) return { exam: null, exception, unreadable: true };
        throw err;
      }
    },
    [uid, examId, reloadKey],
    { enabled: joined },
  );
  const attempts = useStudentSubmissions(uid);

  const exam = details.data?.exam ?? null;
  const settings = exam?.settings ?? null;
  const loadingDetails = joined && details.loading && !details.data;

  const summary = useMemo(
    () => (entry.data ? summarizeExam(entry.data, attempts.data ?? [], details.data?.exception ?? null, now) : null),
    [entry.data, attempts.data, details.data, now],
  );

  useDocumentTitle(entry.data?.title ?? 'Exam');

  const percentOf = (submission: Submission): number | null => {
    if (!entry.data) return null;
    return visiblePercent(
      submission,
      {
        showAnswers: entry.data.showAnswers,
        deadlineAt: entry.data.deadlineAt,
        showScore: settings?.showScore ?? cachedExamSettings(examId)?.showScore ?? null,
      },
      now,
    );
  };
  const bestPercent = useMemo(() => {
    if (!summary) return null;
    const percents = summary.attempts.filter((s) => s.status !== 'inProgress').map(percentOf).filter((p): p is number => p !== null);
    return percents.length ? Math.max(...percents) : null;
    // `settings` is derived from the exam, which changes together with `details.data`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summary, entry.data, details.data, now]);

  const join = async (password?: string): Promise<PasswordResult> => {
    setJoining(true);
    setJoinError(null);
    try {
      await apiPost<LinkJoinResponse>('/api/link/join', { examId, password });
      toast.success("You're in", 'The exam has been added to your list.');
      setReloadKey((k) => k + 1);
      return { ok: true };
    } catch (err) {
      if (err instanceof ApiError && err.code === 'wrong_password') {
        setPasswordOpen(true);
        return { ok: false, message: err.message };
      }
      if (err instanceof ApiError && (err.code === 'not_found' || err.code === 'link_disabled')) {
        setGone(err.message);
        return { ok: true };
      }
      const message = describeError(err);
      if (password === undefined) setJoinError(message);
      return { ok: false, message };
    } finally {
      setJoining(false);
    }
  };

  const start = async () => {
    setStarting(true);
    try {
      // The pledge is only sent when the student actually ticked it; the server insists on it.
      const body = settings?.integrityPledge ? { examId, pledged: true } : { examId };
      const plan = await apiPost<StartAttemptResponse>('/api/attempts/start', body);
      navigate(takeExamPath(examId, plan.submissionId), { state: cameFrom(examPath(examId)) });
    } catch (err) {
      if (err instanceof ApiError && err.code === 'already_in_progress') {
        const open = (err.details as { submissionId?: string } | undefined)?.submissionId;
        if (open) {
          navigate(takeExamPath(examId, open), { state: cameFrom(examPath(examId)) });
          return;
        }
      }
      toast.error('Could not start the exam', describeError(err));
      setReloadKey((k) => k + 1);
    } finally {
      setStarting(false);
    }
  };

  // Starting burns an attempt and starts the clock, so it is never a single accidental tap.
  const requestStart = async () => {
    if (settings?.integrityPledge) {
      await start();
      return;
    }
    const timed = summary?.durationSec != null;
    const clock = timed
      ? `The ${formatDuration(summary?.durationSec ?? null)} timer starts right away.`
      : summary?.deadlineAt
        ? 'There is no time limit, but the exam closes at its deadline.'
        : 'There is no time limit.';
    const tries = summary && summary.attemptsAllowed > 1 ? ` This uses attempt ${summary.attemptsUsed + 1} of ${summary.attemptsAllowed}.` : '';
    const ok = await confirm({ title: 'Start the exam?', description: `${clock} You can leave and come back until it closes.${tries}`, confirmLabel: 'Start now', cancelLabel: 'Not yet', icon: Play });
    if (ok) await start();
  };

  const go = (path: string) => navigate(path, { state: cameFrom(examPath(examId)) });

  /* ───────────── loading / failure ───────────── */

  if (entry.error) {
    return (
      <>
        <PageHeader back={isGuestSession() ? '/' : studentHomePath} title="Exam" />
        <LoadFailed title="Couldn't open this exam" message={entry.error} onRetry={() => void entry.refresh()} />
      </>
    );
  }

  if (!joined) {
    return (
      <>
        <PageHeader back={isGuestSession() ? '/' : studentHomePath} title={gone ? 'Exam unavailable' : 'Join exam'} />
        <div className="mx-auto w-full max-w-xl">
          {entry.loading ? (
            <Skeleton className="h-64 w-full rounded-xl" />
          ) : gone ? (
            <Card>
              <EmptyState icon={KeyRound} title="This exam link is not active" description={gone} />
            </Card>
          ) : (
            <Card className="p-6 sm:p-8">
              <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease: 'easeOut' }}>
                <span className="grid size-12 place-items-center rounded-full bg-surface-2 text-foreground [&_svg]:size-6">
                  <KeyRound aria-hidden />
                </span>
                <h2 className="mt-4 text-xl font-semibold tracking-[-0.02em] text-foreground">Join this exam</h2>
                <p className="mt-1.5 text-sm leading-6 text-muted">Your teacher shared this exam with you. Join to see the details and start whenever you're ready.</p>
                {joinError && (
                  <p role="alert" className="mt-4 rounded-lg border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-sm leading-6 text-danger">
                    {joinError}
                  </p>
                )}
                {!online && <p className="mt-4 text-sm text-warning">You're offline. Reconnect to join the exam.</p>}
                <div className="mt-6 flex flex-wrap items-center gap-2">
                  <Button size="lg" loading={joining} disabled={!online} onClick={() => void join()}>
                    <LogIn aria-hidden /> Join exam
                  </Button>
                  <Link to={isGuestSession() ? '/' : studentHomePath} className={buttonLinkClass('secondary', 'lg')}>
                    Not now
                  </Link>
                </div>
              </motion.div>
            </Card>
          )}
        </div>
        <ExamPasswordModal
          open={passwordOpen}
          busy={joining}
          onClose={() => setPasswordOpen(false)}
          onSubmit={(password) => join(password)}
        />
      </>
    );
  }

  const data = entry.data;
  if (!data) return <PageLoader />;
  const action = summary ? actionFor(summary) : null;
  const banner = summary ? bannerFor(summary, bestPercent, now) : null;
  const pledgeRequired = !!settings?.integrityPledge;
  const previous = summary ? [...summary.attempts].reverse() : [];
  const exception = details.data?.exception ?? null;
  const extraTime = exception && exception.extraTimeSec > 0;
  const extraAttempts = exception && exception.extraAttempts > 0;
  const randomSubset = settings?.randomSubset ?? null;
  const questionCount = exam?.questionCount ?? data.questionCount;

  return (
    <>
      <PageHeader back={isGuestSession() ? '/' : studentHomePath} title={data.title} description={data.subject.trim() || undefined} />
      {!online && <OfflineBanner text="You're offline — showing saved data." />}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="min-w-0 space-y-6">
          {/* ───── hero ───── */}
          <Card className="overflow-hidden">
            {exam?.coverImage && <img src={exam.coverImage} alt="" className="aspect-[16/7] max-h-56 w-full border-b border-line object-cover" />}
            <div className="p-5 sm:p-6">
              <p className="text-[13px] text-muted">by {data.ownerName}</p>
              {data.description.trim() && <RichText text={data.description} className="mt-3 text-sm leading-6 text-muted" />}

              {summary && action && banner && (
                <div className={cn('mt-5 rounded-xl border p-4', bannerClass[banner.tone])} role="status">
                  <p className="text-sm leading-6 text-foreground">{banner.text}</p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {action.kind === 'resume' && summary.latest && (
                      <Button size="lg" onClick={() => go(takeExamPath(examId, summary.latest!.id))}>
                        {action.label}
                      </Button>
                    )}
                    {action.kind === 'start' && (
                      <>
                        {pledgeRequired && (
                          <Checkbox
                            checked={pledged}
                            onChange={setPledged}
                            disabled={starting}
                            label="I will work honestly on my own"
                            description="No notes, no help and no other apps unless the question allows it."
                            className="w-full py-1 sm:max-w-sm"
                          />
                        )}
                        <Button size="lg" loading={starting} disabled={!online || (pledgeRequired && !pledged)} onClick={() => void requestStart()}>
                          <Play aria-hidden /> {action.label}
                        </Button>
                      </>
                    )}
                    {action.kind === 'upcoming' && (
                      <Button size="lg" disabled>
                        <Clock aria-hidden /> {action.label}
                      </Button>
                    )}
                    {action.kind === 'closed' && action.resultId && (
                      <Button size="lg" variant="secondary" onClick={() => go(resultPath(examId, action.resultId!))}>
                        View result
                      </Button>
                    )}
                    {!online && action.kind !== 'closed' && <span className="text-xs text-muted">Reconnect to {action.kind === 'resume' ? 'continue' : 'start'}.</span>}
                  </div>
                </div>
              )}
            </div>
          </Card>

          {/* ───── details ───── */}
          <Card>
            <div className="p-5 sm:p-6">
              <h2 className="text-[15px] font-semibold text-foreground">Details</h2>
              {loadingDetails ? (
                <ul className="mt-4 grid gap-4 sm:grid-cols-2">
                  {[0, 1, 2, 3].map((i) => (
                    <li key={i} className="flex items-start gap-3">
                      <Skeleton className="size-9 rounded-lg" />
                      <div className="flex-1 space-y-2 pt-1">
                        <Skeleton className="h-3 w-20" />
                        <Skeleton className="h-4 w-32" />
                      </div>
                    </li>
                  ))}
                </ul>
              ) : details.error ? (
                <div className="mt-4">
                  <LoadFailed title="Some details didn't load" message={details.error} onRetry={() => void details.refresh()} />
                </div>
              ) : summary ? (
                <ul className="mt-4 grid gap-x-6 gap-y-5 sm:grid-cols-2">
                  <Detail
                    icon={Timer}
                    label="Time limit"
                    value={formatDuration(summary.durationSec)}
                    hint={extraTime && data.durationSec !== null ? `Includes ${formatDuration(exception.extraTimeSec)} extra time for you` : undefined}
                  />
                  <Detail
                    icon={CalendarDays}
                    label="Deadline"
                    value={summary.deadlineAt === null ? 'None' : formatDateTime(summary.deadlineAt)}
                    hint={exception?.extendedDeadlineAt ? 'Extended for you' : undefined}
                  />
                  <Detail
                    icon={RotateCcw}
                    label="Attempts"
                    value={pluralize(summary.attemptsAllowed, 'attempt')}
                    hint={[`${summary.attemptsUsed} used`, extraAttempts ? `+${exception.extraAttempts} extra for you` : null].filter(Boolean).join(' · ') || undefined}
                  />
                  <Detail
                    icon={FileText}
                    label="Questions"
                    value={randomSubset ? `${randomSubset} random questions` : pluralize(questionCount, 'question')}
                    hint={`${formatMarks(data.totalMarks)} ${data.totalMarks === 1 ? 'mark' : 'marks'} in total`}
                  />
                  {settings && settings.negativeMarks > 0 && (
                    <Detail icon={TrendingDown} label="Negative marking" value={`−${formatMarks(settings.negativeMarks)} for each wrong answer`} />
                  )}
                  <Detail icon={Eye} label="Answers" value={showAnswersLabel(data.showAnswers)} />
                  <Detail icon={Trophy} label="Leaderboard" value={leaderboardLabel(data.leaderboard)} />
                  {settings && settings.passPercent > 0 && <Detail icon={Award} label="Pass mark" value={`${settings.passPercent}%`} />}
                </ul>
              ) : null}
            </div>
          </Card>

          {exam?.settings.instructions.trim() && (
            <Card>
              <div className="p-5 sm:p-6">
                <h2 className="text-[15px] font-semibold text-foreground">Instructions</h2>
                <RichText text={exam.settings.instructions} className="mt-3 text-sm leading-7 text-foreground" />
              </div>
            </Card>
          )}
        </div>

        {/* ───── previous attempts ───── */}
        <Card className="lg:sticky lg:top-6">
          <div className="p-5">
            <h2 className="text-[15px] font-semibold text-foreground">Your attempts</h2>
            {attempts.data === undefined ? (
              <div className="mt-4 space-y-3">
                <Skeleton className="h-14 w-full rounded-lg" />
                <Skeleton className="h-14 w-full rounded-lg" />
              </div>
            ) : previous.length === 0 ? (
              <p className="mt-2 text-sm leading-6 text-muted">No attempts yet. {summary?.canStart ? 'Your first attempt starts when you do.' : ''}</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {previous.map((submission, index) => {
                  const badge = statusBadge(submission);
                  const percent = percentOf(submission);
                  const finished = submission.status !== 'inProgress';
                  const when = submission.submittedAt ?? submission.startedAt;
                  const content = (
                    <>
                      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-surface-2 text-xs font-semibold text-foreground tabular">{submission.attempt}</span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium text-foreground">Attempt {submission.attempt}</span>
                          <Badge tone={badge.tone} className="ml-auto max-sm:hidden">
                            {badge.label}
                          </Badge>
                        </span>
                        <span className="mt-0.5 flex items-center gap-2 text-xs text-muted">
                          <span>{formatDate(when)}</span>
                          {percent !== null && (
                            <>
                              <span aria-hidden>·</span>
                              <span className="font-medium text-foreground tabular">{formatPercent(percent)}</span>
                            </>
                          )}
                          <span className="sm:hidden">
                            <Badge tone={badge.tone}>{badge.label}</Badge>
                          </span>
                        </span>
                      </span>
                      {finished && <ChevronRight className="size-4 shrink-0 self-center text-muted-2" aria-hidden />}
                    </>
                  );
                  return (
                    <motion.li
                      key={submission.id}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.22, delay: Math.min(index, 8) * 0.03, ease: 'easeOut' }}
                    >
                      {finished ? (
                        <Link to={resultPath(examId, submission.id)} className="flex items-center gap-3 rounded-lg border border-line p-3 transition-colors duration-200 hover:border-line-strong hover:bg-surface-2">
                          {content}
                        </Link>
                      ) : (
                        <div className="flex items-center gap-3 rounded-lg border border-line p-3">{content}</div>
                      )}
                    </motion.li>
                  );
                })}
              </ul>
            )}
          </div>
        </Card>
      </div>

      {entrySlow && entry.loading && <p className="text-center text-xs text-muted">Taking longer than usual. Check your connection.</p>}

      <ExamPasswordModal open={passwordOpen} busy={joining} onClose={() => setPasswordOpen(false)} onSubmit={(password) => join(password)} />
    </>
  );
}
