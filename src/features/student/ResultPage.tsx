import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Award, CheckCircle2, Clock, EyeOff, RotateCcw, Trophy, XCircle } from 'lucide-react';
import type { AnswerKey, Exam, InboxEntry, Question } from '@shared/types';
import { getAnswerKeyIfAllowed, getInboxEntry, loadStudentExam } from '@/data/exams';
import { useAuth } from '@/stores/authStore';
import { Badge } from '@/components/ui/Badge';
import { Button, buttonLinkClass } from '@/components/ui/Button';
import { Card, StatCard } from '@/components/ui/Card';
import { PageLoader, Skeleton } from '@/components/ui/Navigation';
import { PageHeader } from '@/components/kit/PageHeader';
import { AnswerReview, VerdictBadge } from '@/components/exam';
import { formatDuration, formatMarks, formatPercent } from '@/lib/format';
import type { CertificateData } from '@/lib/certificate';
import { CertificateModal } from './CertificateModal';
import { CountUp, LoadFailed } from './common';
import { useSubmission } from './hooks';
import { examPath, guestLeaderboardPath, isGuestSession, leaderboardPath, studentHomePath } from './paths';
import { answersUnavailableText, answersVisible, leaderboardVisible, visiblePercent } from './visibility';

export function ResultPage() {
  const { examId = '', submissionId = '' } = useParams();
  const uid = useAuth((s) => s.user?.uid);
  const subLive = useSubmission(submissionId);
  const [exam, setExam] = useState<Exam | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [inbox, setInbox] = useState<InboxEntry | null>(null);
  const [keys, setKeys] = useState<Record<string, AnswerKey> | null>(null);
  const [examErr, setExamErr] = useState<string | null>(null);
  const [certOpen, setCertOpen] = useState(false);
  const [now] = useState(() => Date.now());

  const sub = subLive.data;

  const loadMeta = useCallback(async () => {
    // The inbox copy carries the teacher's name (for the certificate) even when
    // the exam itself loads fine, so fetch both in parallel.
    const inboxPromise = uid ? getInboxEntry(uid, examId).catch(() => null) : Promise.resolve(null);
    try {
      const loaded = await loadStudentExam(examId);
      setExam(loaded.exam);
      setQuestions(loaded.questions);
      setExamErr(null);
    } catch (err) {
      setExamErr(err instanceof Error ? err.message : 'Could not load exam details.');
    }
    setInbox(await inboxPromise);
  }, [examId, uid]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  const showAnswersRule = exam?.settings.showAnswers ?? inbox?.showAnswers ?? 'never';
  const deadlineAt = exam?.settings.deadlineAt ?? inbox?.deadlineAt ?? null;
  const canSeeAnswers = Boolean(sub && exam && answersVisible({ showAnswers: exam.settings.showAnswers, deadlineAt: exam.settings.deadlineAt }, sub, now));

  useEffect(() => {
    if (!examId || !canSeeAnswers) {
      setKeys(null);
      return;
    }
    void getAnswerKeyIfAllowed(examId).then(setKeys).catch(() => setKeys(null));
  }, [canSeeAnswers, examId, sub?.status, sub?.gradedAt]);

  const isSurvey = exam?.kind === 'survey';

  /** A certificate exists only for fully graded, passed attempts with visible scores. */
  const certData = useMemo<CertificateData | null>(() => {
    if (isSurvey) return null;
    if (!sub || sub.status !== 'graded' || !sub.grading || sub.grading.passed !== true) return null;
    if (!(exam?.settings.showScore ?? true)) return null;
    return {
      studentName: sub.student.name,
      examTitle: exam?.title ?? inbox?.title ?? 'Exam',
      subject: exam?.subject || inbox?.subject || null,
      teacherName: inbox?.ownerName ?? null,
      obtained: sub.grading.obtained,
      total: sub.grading.total,
      percent: sub.grading.percent,
      passPercent: exam?.settings.passPercent ?? 0,
      completedAt: sub.submittedAt ?? sub.gradedAt ?? Date.now(),
      certificateId: sub.id,
    };
  }, [sub, exam, inbox]);

  if (subLive.failed) {
    return <LoadFailed title="Could not load your result" message="Your attempt could not be loaded. Check your connection and try again." onRetry={subLive.retry} />;
  }

  if (!sub) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-60" />
        <Skeleton className="h-44 rounded-xl" />
      </div>
    );
  }

  const showScore = exam?.settings.showScore ?? true;
  const passPercent = exam?.settings.passPercent ?? 0;
  const grading = sub.grading;
  const pct = visiblePercent(
    sub,
    { showAnswers: showAnswersRule, deadlineAt, showScore },
    now,
  );
  const title = exam?.title ?? inbox?.title ?? 'Exam result';
  const durationSec = sub.submittedAt ? Math.max(1, Math.round((sub.submittedAt - sub.startedAt) / 1000)) : null;
  const canLeaderboard = !isSurvey && leaderboardVisible(exam?.settings.leaderboard ?? inbox?.leaderboard ?? 'off', deadlineAt, now);
  const attemptsAllowed = inbox?.attempts ?? exam?.settings.attempts ?? 1;

  return (
    <div className="space-y-6 pb-10">
      <PageHeader
        back={isGuestSession() ? examPath(examId) : studentHomePath}
        title={title}
        description={isSurvey ? 'Your response has been recorded' : `Attempt #${sub.attempt} · ${sub.autoSubmitted ? 'Auto-submitted when time ended' : 'Submitted'}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {certData && (
              <Button variant="secondary" size="sm" onClick={() => setCertOpen(true)}>
                <Award aria-hidden /> Certificate
              </Button>
            )}
            {canLeaderboard && (
              <Link to={isGuestSession() ? guestLeaderboardPath(examId) : `${leaderboardPath}?exam=${examId}`} className={buttonLinkClass('secondary', 'sm')}>
                <Trophy aria-hidden /> Leaderboard
              </Link>
            )}
            {sub.attempt < attemptsAllowed && (
              <Link to={examPath(examId)} className={buttonLinkClass('primary', 'sm')}>
                <RotateCcw aria-hidden /> {isSurvey ? 'Submit another response' : 'Retake exam'}
              </Link>
            )}
          </div>
        }
      />

      {isSurvey ? (
        <Card className="flex flex-wrap items-center justify-between gap-4 p-6">
          <div className="flex items-center gap-3">
            <span className="grid size-12 place-items-center rounded-2xl border border-line bg-success/10 text-success">
              <CheckCircle2 className="size-5" aria-hidden />
            </span>
            <div>
              <h2 className="text-lg font-semibold text-foreground">Thank you — response recorded</h2>
              <p className="text-sm text-muted">
                {grading ? `You answered ${grading.correct} of ${grading.total} questions.` : 'Your answers were saved.'} There is no score for a survey — your responses help the organiser.
              </p>
            </div>
          </div>
          {durationSec !== null && <Badge>Time taken: {formatDuration(durationSec)}</Badge>}
        </Card>
      ) : sub.status === 'submitted' ? (
        <Card className="flex flex-wrap items-center justify-between gap-4 p-6">
          <div className="flex items-center gap-3">
            <span className="grid size-12 place-items-center rounded-2xl border border-line bg-surface-2 text-muted">
              <Clock className="size-5" aria-hidden />
            </span>
            <div>
              <h2 className="text-lg font-semibold text-foreground">Submitted — waiting for teacher review</h2>
              <p className="text-sm text-muted">Your written responses are being marked. Your final score will appear here once graded.</p>
            </div>
          </div>
          {durationSec !== null && <Badge>Time taken: {formatDuration(durationSec)}</Badge>}
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Score"
            tone={grading?.passed === true ? 'success' : grading?.passed === false ? 'danger' : 'neutral'}
            value={
              pct !== null && grading ? (
                <CountUp to={pct} format={(v) => formatPercent(v)} />
              ) : showScore && grading ? (
                <span>{formatMarks(grading.obtained)} / {formatMarks(grading.total)}</span>
              ) : (
                'Hidden'
              )
            }
            hint={
              showScore && grading
                ? `${formatMarks(grading.obtained)} of ${formatMarks(grading.total)} marks${passPercent > 0 ? (grading.passed ? ' · Passed' : ' · Below pass mark') : ''}`
                : 'Your teacher has hidden scores for now'
            }
          />
          <StatCard label="Correct" tone="success" value={grading ? String(grading.correct) : '—'} icon={CheckCircle2} />
          <StatCard label="Wrong" tone="danger" value={grading ? String(grading.wrong) : '—'} icon={XCircle} />
          <StatCard
            label="Time & status"
            value={durationSec ? formatDuration(durationSec) : '—'}
            hint={grading && grading.pending > 0 ? `${grading.pending} pending review` : sub.autoSubmitted ? 'Auto-submitted' : 'Submitted on time'}
          />
        </div>
      )}

      {grading && grading.obtained > 0 && passPercent > 0 && showScore && (
        <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
          <Award className={grading.passed ? 'size-4 text-success' : 'size-4 text-danger'} aria-hidden />
          <span className={grading.passed ? 'text-success' : 'text-danger'}>
            {grading.passed ? `Passed (target ${passPercent}%)` : `Did not reach pass mark (${passPercent}%)`}
          </span>
          {certData && (
            <button type="button" onClick={() => setCertOpen(true)} className="text-xs font-semibold text-foreground underline underline-offset-4 hover:opacity-70">
              Get your certificate
            </button>
          )}
        </div>
      )}

      {/* ───── Per-question review ───── */}
      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-foreground">{isSurvey ? 'Your responses' : 'Question breakdown'}</h2>
          {!keys && !isSurvey && (
            <span className="inline-flex items-center gap-1.5 text-xs text-muted">
              <EyeOff className="size-3.5" aria-hidden />
              {exam ? answersUnavailableText({ showAnswers: exam.settings.showAnswers, deadlineAt: exam.settings.deadlineAt }, now) : 'Answers are not released yet.'}
            </span>
          )}
        </div>

        {sub.order.length === 0 || (exam && questions.length === 0) ? (
          <PageLoader label="Loading questions…" />
        ) : (
          <div className="space-y-4">
            {sub.order.map((qId, idx) => {
              const q = questions.find((x) => x.id === qId);
              if (!q) return null;
              return (
                <div key={q.id} className="rounded-xl border border-line bg-surface p-4 sm:p-5">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-muted">Question {idx + 1}</span>
                    {!isSurvey && sub.grading?.perQuestion[q.id] && <VerdictBadge verdict={sub.grading.perQuestion[q.id]!.verdict} />}
                  </div>
                  <AnswerReview
                    question={q}
                    answerKey={keys?.[q.id]}
                    answer={sub.answers[q.id]}
                    result={sub.grading?.perQuestion[q.id]}
                    comment={sub.review?.[q.id]?.comment}
                    disabled
                    survey={isSurvey}
                  />
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {examErr && !exam && (
        <p className="text-center text-xs text-muted">Question text could not be loaded right now.</p>
      )}

      <CertificateModal open={certOpen} onClose={() => setCertOpen(false)} data={certData} />
    </div>
  );
}
