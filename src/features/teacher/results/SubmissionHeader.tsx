/* Summary card at the top of the review page: who, when, how, and the score. */
import { Clock, EyeOff, Flag, SlidersHorizontal } from 'lucide-react';
import type { Exam, ExamException, GradingSummary, Submission } from '@shared/types';
import { AnimatedMarks } from '@/components/exam';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { formatDateTime, formatDuration, formatMarks, formatPercent, pluralize } from '@/lib/format';
import { cn } from '@/lib/cn';
import { isScored, submissionStatusMeta, timeUsedSec } from '../lib/stats';
import { Metric, toneText } from '../lib/ui';
import { exceptionSummary, hasException } from './ExceptionModal';

/** The facts a teacher should notice before trusting a score. */
function Signals({ submission }: { submission: Submission }) {
  const chips: Array<{ tone: 'warning' | 'neutral'; icon: typeof Clock; text: string }> = [];
  if (submission.autoSubmitted) chips.push({ tone: 'warning', icon: Clock, text: 'Submitted automatically' });
  if (submission.visibilityChanges > 0) chips.push({ tone: 'warning', icon: EyeOff, text: `Left the screen ${pluralize(submission.visibilityChanges, 'time')}` });
  if (submission.flagged.length > 0) chips.push({ tone: 'neutral', icon: Flag, text: `Flagged ${pluralize(submission.flagged.length, 'question')}` });
  if (chips.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Things to note">
      {chips.map((chip) => (
        <li key={chip.text}>
          <Badge tone={chip.tone}>
            <chip.icon aria-hidden className="size-3" /> {chip.text}
          </Badge>
        </li>
      ))}
    </ul>
  );
}

export function SubmissionHeader({
  submission,
  exam,
  exception,
  preview,
  now,
  onException,
}: {
  submission: Submission;
  exam: Exam;
  exception: ExamException | null;
  /** Score once the unsaved marks are applied. */
  preview: GradingSummary | null;
  now: number;
  onException: () => void;
}) {
  const grading = submission.grading;
  const passPercent = exam.settings.passPercent;
  const scored = isScored(submission) && grading !== null;
  const passed = scored && grading.percent >= passPercent;
  const used = timeUsedSec(submission, now);
  const adjustments = exception ? exceptionSummary(exception) : [];

  return (
    <Card className="print-full p-5">
      <div className="flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-4">
            <Avatar name={submission.student.name} src={submission.student.photoURL} size="lg" />
            <div className="min-w-0">
              <h2 className="truncate text-xl leading-7 font-semibold tracking-[-0.02em] text-foreground">{submission.student.name}</h2>
              <p className="mt-0.5 truncate text-sm text-muted">
                @{submission.student.username} · #{submission.student.publicId}
              </p>
              {submission.student.email && <p className="truncate text-sm text-muted">{submission.student.email}</p>}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-1.5">
            <Badge>Attempt {submission.attempt}</Badge>
            <Badge tone={submissionStatusMeta[submission.status].tone} dot>
              {submissionStatusMeta[submission.status].label}
            </Badge>
            <Signals submission={submission} />
          </div>

          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
            <Metric label="Started">{formatDateTime(submission.startedAt)}</Metric>
            <Metric label="Submitted">{submission.submittedAt ? formatDateTime(submission.submittedAt) : '—'}</Metric>
            <Metric label="Time used">{used === null ? '—' : formatDuration(used)}</Metric>
            <Metric label="Answered on">
              {submission.client.platform}
              {submission.client.appVersion ? ` · v${submission.client.appVersion}` : ''}
            </Metric>
          </dl>

          {hasException(exception) && (
            <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] leading-5 text-muted">
              <Badge tone="info">Exception</Badge>
              <span>{adjustments.join(' · ')}</span>
              {exception?.note && <span className="text-muted-2">— {exception.note}</span>}
            </p>
          )}
        </div>

        <div className="shrink-0 rounded-xl border border-line bg-surface-2/60 p-4 xl:min-w-60">
          <p className="text-xs font-medium tracking-wide text-muted uppercase">Score</p>
          {grading ? (
            <>
              <AnimatedMarks awarded={grading.obtained} max={grading.total} className="mt-1 text-2xl" />
              <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
                <span>{formatPercent(grading.percent)}</span>
                {passPercent > 0 && (
                  <span className={cn('font-medium', scored ? toneText[passed ? 'success' : 'danger'] : 'text-muted')}>
                    {scored ? (passed ? 'Passed' : 'Below pass mark') : `${passPercent}% to pass`}
                  </span>
                )}
              </p>
              {preview && (preview.obtained !== grading.obtained || preview.percent !== grading.percent) && (
                <p className="mt-2 rounded-md bg-surface px-2.5 py-1.5 text-xs leading-5 text-foreground">
                  After saving:{' '}
                  <span className="font-semibold tabular">
                    {formatMarks(preview.obtained)} / {formatMarks(preview.total)} ({formatPercent(preview.percent)})
                  </span>
                </p>
              )}
              <p className="mt-2 text-xs leading-5 text-muted">
                {grading.correct} correct · {grading.wrong} incorrect · {grading.unanswered} not answered
                {grading.pending > 0 && <span className="text-warning"> · {grading.pending} to mark</span>}
              </p>
            </>
          ) : (
            <p className="mt-1 text-sm text-muted">Not scored yet</p>
          )}
        </div>
      </div>

      <div className="no-print mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
        <Button variant="secondary" onClick={onException}>
          <SlidersHorizontal aria-hidden /> {hasException(exception) ? 'Edit exception…' : 'Grant exception…'}
        </Button>
      </div>
    </Card>
  );
}
