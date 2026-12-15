import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Save } from 'lucide-react';
import type { ExamException, GradingSummary, ReviewEntry, Submission } from '@shared/types';
import type { ReviewResponse } from '@shared/api-contract';
import { applyReview } from '@shared/grading';
import { getException } from '@/data/exams';
import { getSubmission } from '@/data/submissions';
import { apiPost } from '@/api/client';
import { PageHeader } from '@/components/kit/PageHeader';
import { Button, IconButton } from '@/components/ui/Button';
import { Segmented } from '@/components/ui/Controls';
import { Skeleton } from '@/components/ui/Navigation';
import { confirm, useLeaveGuard } from '@/stores/confirmStore';
import { describeError, toast } from '@/stores/toastStore';
import { formatMarks, formatPercent, pluralize } from '@/lib/format';
import { useDocumentTitle, useEvent, useNow } from '@/lib/hooks';
import { links } from '../lib/links';
import { useExamBundle, useExamSubmissions } from '../lib/hooks';
import { byStudent, canReview } from '../lib/stats';
import { DataError, Loading, headerStacksOnPhones } from '../lib/ui';
import { attemptQuestions, changedEntries, type Drafts } from './reviewShared';
import { ReviewByStudent } from './ReviewByStudent';
import { ReviewByQuestion } from './ReviewByQuestion';
import { ExceptionModal } from './ExceptionModal';
import { SubmissionHeader } from './SubmissionHeader';

type Mode = 'student' | 'question';

interface Pending {
  id: string;
  name: string;
  review: Record<string, ReviewEntry>;
}

function ReviewSkeleton() {
  return (
    <Loading label="Loading the attempt">
      <Skeleton className="h-56 rounded-xl" />
      <Skeleton className="mt-6 h-96 rounded-xl" />
    </Loading>
  );
}

export function ReviewSubmissionPage() {
  const { examId = '', submissionId = '' } = useParams<{ examId: string; submissionId: string }>();
  const navigate = useNavigate();
  const bundleState = useExamBundle(examId, true);
  const siblings = useExamSubmissions(examId);
  const now = useNow(15_000);

  const [submission, setSubmission] = useState<Submission | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [exception, setException] = useState<ExamException | null>(null);
  const [exceptionOpen, setExceptionOpen] = useState(false);
  const [mode, setMode] = useState<Mode>('student');
  const [drafts, setDrafts] = useState<Drafts>({});
  const [saving, setSaving] = useState(false);

  // Load the attempt on its own first: it must open even when the exam has more attempts than the live list holds.
  useEffect(() => {
    let active = true;
    setSubmission(null);
    setLoadError(null);
    getSubmission(submissionId)
      .then((sub) => {
        if (active) setSubmission(sub);
      })
      .catch((err: unknown) => {
        if (active) setLoadError(describeError(err, 'This attempt could not be loaded.'));
      });
    return () => {
      active = false;
    };
  }, [submissionId, loadAttempt]);

  // Then stay live through the exam's attempts, so an in-progress attempt starts accepting marks the moment it is submitted.
  useEffect(() => {
    const match = siblings.data?.find((sub) => sub.id === submissionId);
    if (match) {
      setSubmission(match);
      setLoadError(null);
    }
  }, [siblings.data, submissionId]);

  const studentUid = submission?.studentUid;
  useEffect(() => {
    if (!examId || !studentUid) return;
    let active = true;
    setException(null);
    // Informational only: a failed read just means no exception is shown.
    getException(examId, studentUid).then(
      (value) => {
        if (active) setException(value);
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [examId, studentUid]);

  const bundle = bundleState.bundle;
  const ready = submission !== null && bundle !== null && submission.examId === examId;
  const wrongExam = submission !== null && submission.examId !== examId;
  const error = wrongExam
    ? 'This attempt belongs to a different exam.'
    : loadError ?? (bundleState.error && !bundle ? bundleState.error : null);

  useDocumentTitle(submission ? `Review · ${submission.student.name}` : 'Review attempt');

  /** Every attempt this page can mark: the live list, with the open one taking precedence. */
  const allSubs = useMemo(() => {
    const list = siblings.data ?? [];
    if (!submission) return list;
    const index = list.findIndex((sub) => sub.id === submission.id);
    return index === -1 ? [submission, ...list] : list.map((sub, i) => (i === index ? submission : sub));
  }, [siblings.data, submission]);

  const pending = useMemo<Pending[]>(() => {
    const out: Pending[] = [];
    for (const [id, draft] of Object.entries(drafts)) {
      const sub = allSubs.find((item) => item.id === id);
      if (!sub) continue;
      const review = changedEntries(sub, draft);
      if (Object.keys(review).length > 0) out.push({ id, name: sub.student.name, review });
    }
    return out;
  }, [drafts, allSubs]);

  const changeCount = pending.reduce((sum, item) => sum + Object.keys(item.review).length, 0);
  const guard = useLeaveGuard(pending.length > 0, 'You have marks that have not been saved yet.');

  // What the score will be once the open attempt's unsaved marks are saved.
  const projected = useMemo<GradingSummary | null>(() => {
    const mine = submission && canReview(submission) ? pending.find((item) => item.id === submission.id) : null;
    if (!submission || !mine || !submission.grading || !bundle) return null;
    const questions = attemptQuestions(submission, bundle.questions);
    if (questions.length === 0) return null;
    return applyReview(submission.grading, questions, mine.review, bundle.exam.settings.passPercent);
  }, [submission, pending, bundle]);

  const review = useEvent((subId: string, questionId: string, entry: ReviewEntry) => {
    setDrafts((current) => ({ ...current, [subId]: { ...(current[subId] ?? {}), [questionId]: entry } }));
  });

  /** Optimistically folds the server's new grading in; the next snapshot confirms it. */
  const applySaved = (id: string, saved: Record<string, ReviewEntry>, grading: GradingSummary) => {
    const patch = (sub: Submission): Submission => ({
      ...sub,
      grading,
      review: { ...(sub.review ?? {}), ...saved },
      status: 'graded',
      gradedAt: sub.gradedAt ?? Date.now(),
      reviewedAt: Date.now(),
    });
    setSubmission((sub) => (sub && sub.id === id ? patch(sub) : sub));
    siblings.setData((list) => (list ? list.map((sub) => (sub.id === id ? patch(sub) : sub)) : list));
    setDrafts((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
  };

  const save = async () => {
    const batch = pending;
    if (batch.length === 0) return;
    setSaving(true);
    let saved = 0;
    let failure: string | null = null;
    for (const item of batch) {
      try {
        const result = await apiPost<ReviewResponse>('/api/grading/review', { submissionId: item.id, review: item.review });
        applySaved(item.id, item.review, result.grading);
        saved++;
      } catch (err) {
        failure ??= describeError(err);
      }
    }
    setSaving(false);

    if (failure === null) {
      toast.success(
        saved === 1 ? 'Marks saved — student notified' : `Marks saved — ${saved} students notified`,
        saved === 1 ? `${batch[0]!.name} can now see the marks and your comments.` : 'They can now see the marks and your comments.',
      );
    } else if (saved === 0) {
      toast.error('Marks could not be saved', failure);
    } else {
      toast.warning('Some marks were not saved', `${saved} saved, ${batch.length - saved} still waiting. Try again.`);
    }
  };

  const discard = async () => {
    const ok = await confirm({
      title: `Discard ${pluralize(changeCount, 'unsaved change')}?`,
      description: 'The marks and comments you typed will be lost. Saved marks are not affected.',
      confirmLabel: 'Discard',
      destructive: true,
    });
    if (ok) setDrafts({});
  };

  // Previous / next follow the same order as the Students tab.
  const ordered = useMemo(() => [...(siblings.data ?? [])].sort(byStudent), [siblings.data]);
  const position = ordered.findIndex((sub) => sub.id === submissionId);
  const previous = position > 0 ? ordered[position - 1] : undefined;
  const next = position >= 0 && position < ordered.length - 1 ? ordered[position + 1] : undefined;
  const goTo = (sub: Submission | undefined) => {
    if (sub) guard(() => navigate(links.review(examId, sub.id)));
  };

  const retry = () => {
    setLoadAttempt((n) => n + 1);
    siblings.retry();
    if (!bundle) void bundleState.refresh();
  };

  const saveLabel = pending.length > 1 ? `Save ${pending.length} students` : 'Save marks';
  const who = pending.length === 1 ? `for ${pending[0]!.name}` : pending.length > 1 ? `for ${pending.length} students` : '';

  return (
    <>
      <PageHeader
        className={headerStacksOnPhones}
        title={submission ? submission.student.name : <Skeleton className="h-7 w-48 max-w-full" />}
        description={
          submission ? (
            <>
              Attempt {submission.attempt}
              {bundle ? ` · ${bundle.exam.title}` : ''}
            </>
          ) : (
            <Skeleton className="mt-2 h-4 w-72 max-w-full" />
          )
        }
        actions={
          <>
            <IconButton variant="secondary" aria-label="Back to results" onClick={() => guard(() => navigate(links.results(examId)))}>
              <ChevronLeft />
            </IconButton>
            <Button onClick={() => void save()} loading={saving} disabled={pending.length === 0}>
              <Save aria-hidden /> {saveLabel}
            </Button>
            <IconButton
              variant="secondary"
              aria-label={previous ? `Previous student: ${previous.student.name}` : 'No previous student'}
              title={previous?.student.name}
              disabled={!previous || saving}
              onClick={() => goTo(previous)}
            >
              <ChevronLeft />
            </IconButton>
            <IconButton
              variant="secondary"
              aria-label={next ? `Next student: ${next.student.name}` : 'No next student'}
              title={next?.student.name}
              disabled={!next || saving}
              onClick={() => goTo(next)}
            >
              <ChevronRight />
            </IconButton>
          </>
        }
      />

      {error && !ready && <DataError message={error} onRetry={wrongExam ? undefined : retry} title="Could not open this attempt" />}
      {!ready && !error && <ReviewSkeleton />}

      {submission && bundle && ready && (
        <>
          <SubmissionHeader
            submission={submission}
            exam={bundle.exam}
            exception={exception}
            preview={projected}
            now={now}
            onException={() => setExceptionOpen(true)}
          />

          {pending.length > 0 && (
            <div
              role="status"
              aria-live="polite"
              className="sticky z-30 -mx-1 rounded-xl border border-line bg-surface px-4 py-3 shadow-float bottom-[calc(env(safe-area-inset-bottom)_+_4.75rem)] sm:mx-0 lg:bottom-4"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <p className="min-w-0 flex-1 text-sm leading-6 text-foreground">
                  <span className="font-semibold">{pluralize(changeCount, 'unsaved change')}</span> {who}.
                  {projected && submission.grading && (
                    <>
                      {' '}
                      After saving:{' '}
                      <span className="font-semibold tabular">
                        {formatMarks(projected.obtained)} / {formatMarks(projected.total)} ({formatPercent(projected.percent)})
                      </span>
                    </>
                  )}
                </p>
                <div className="flex shrink-0 gap-2">
                  <Button variant="secondary" onClick={() => void discard()} disabled={saving}>
                    Discard
                  </Button>
                  <Button onClick={() => void save()} loading={saving}>
                    <Save aria-hidden /> Save marks
                  </Button>
                </div>
              </div>
            </div>
          )}

          <div className="no-print">
            <Segmented<Mode>
              ariaLabel="Marking mode"
              value={mode}
              onChange={setMode}
              options={[
                { value: 'student', label: 'By student' },
                { value: 'question', label: 'By question' },
              ]}
            />
          </div>

          {submission.status === 'inProgress' && (
            <p role="status" className="rounded-xl border border-info/30 bg-info-soft px-4 py-3 text-sm leading-6 text-foreground">
              <span className="font-semibold">Still in progress.</span> {submission.student.name} is working on this attempt right now — answers below update live.
              Marking opens as soon as it is submitted.
            </p>
          )}
          {submission.status === 'expired' && (
            <p role="status" className="rounded-xl border border-line bg-surface-2 px-4 py-3 text-sm leading-6 text-foreground">
              <span className="font-semibold">This attempt expired.</span> Time ran out before it was submitted, so there is nothing to mark.
            </p>
          )}

          {mode === 'student' ? (
            <ReviewByStudent
              key={submission.id}
              submission={submission}
              questions={bundle.questions}
              keys={bundle.keys}
              draft={drafts[submission.id] ?? {}}
              onReview={(questionId, entry) => review(submission.id, questionId, entry)}
              disabled={!canReview(submission) || saving}
            />
          ) : (
            <ReviewByQuestion questions={bundle.questions} subs={allSubs} drafts={drafts} onReview={review} />
          )}

          <ExceptionModal
            open={exceptionOpen}
            onClose={() => setExceptionOpen(false)}
            examId={examId}
            uid={submission.studentUid}
            exam={bundle.exam}
            existing={exception}
            onSaved={setException}
          />
        </>
      )}

      {siblings.error && (
        <p role="status" className="text-xs text-muted">
          Other students on this exam could not be loaded, so previous / next may be unavailable.
          <Button variant="link" onClick={siblings.retry} className="ml-2 h-10 px-2">
            Try again
          </Button>
        </p>
      )}
    </>
  );
}

