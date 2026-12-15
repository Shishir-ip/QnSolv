/* Accommodation for one student on one exam: extra attempts, extra time or a later deadline. */
import { useState } from 'react';
import { ClockPlus } from 'lucide-react';
import type { Exam, ExamException } from '@shared/types';
import type { ExceptionResponse } from '@shared/api-contract';
import { apiPost } from '@/api/client';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Overlay';
import { Field, Input, Textarea } from '@/components/ui/Field';
import { describeError, toast } from '@/stores/toastStore';
import { formatDateTime, formatDuration, fromLocalInputValue, toLocalInputValue } from '@/lib/format';
import { NumberInput } from '../lib/ui';

const MAX_EXTRA_MINUTES = 24 * 60;

/** True when the exception changes anything for the student. */
export function hasException(exception: ExamException | null): boolean {
  return !!exception && (exception.extraAttempts > 0 || exception.extraTimeSec > 0 || exception.extendedDeadlineAt !== null);
}

/** "+1 attempt · +15m · deadline extended to 20 Dec, 2026, 11:59 PM" */
export function exceptionSummary(exception: ExamException): string[] {
  const parts: string[] = [];
  if (exception.extraAttempts > 0) parts.push(`+${exception.extraAttempts} ${exception.extraAttempts === 1 ? 'attempt' : 'attempts'}`);
  if (exception.extraTimeSec > 0) parts.push(`+${formatDuration(exception.extraTimeSec)}`);
  if (exception.extendedDeadlineAt) parts.push(`deadline extended to ${formatDateTime(exception.extendedDeadlineAt)}`);
  return parts;
}

function ExceptionForm({
  examId,
  uid,
  exam,
  existing,
  onSaved,
  onClose,
}: {
  examId: string;
  uid: string;
  exam: Exam;
  existing: ExamException | null;
  onSaved: (exception: ExamException) => void;
  onClose: () => void;
}) {
  const [attempts, setAttempts] = useState(existing?.extraAttempts ?? 0);
  const [minutes, setMinutes] = useState(Math.round((existing?.extraTimeSec ?? 0) / 60));
  const [deadline, setDeadline] = useState(existing?.extendedDeadlineAt ? toLocalInputValue(existing.extendedDeadlineAt) : '');
  const [note, setNote] = useState(existing?.note ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    const extended = deadline ? fromLocalInputValue(deadline) : null;
    const fail = (message: string) => setError(message);

    if (attempts > 20) return fail('Extra attempts can be at most 20.');
    if (minutes > MAX_EXTRA_MINUTES) return fail('Extra time can be at most 24 hours.');
    if (deadline && extended === null) return fail('Enter the extended deadline as a date and time.');
    if (extended !== null && extended <= Date.now()) return fail('The extended deadline has to be in the future.');
    if (extended !== null && exam.settings.deadlineAt && extended <= exam.settings.deadlineAt) {
      return fail(`Pick a time after the exam's own deadline (${formatDateTime(exam.settings.deadlineAt)}).`);
    }
    if (!hasException(existing) && attempts === 0 && minutes === 0 && extended === null) {
      return fail('Add at least one adjustment before granting the exception.');
    }

    setSaving(true);
    try {
      const result = await apiPost<ExceptionResponse>('/api/exams/exception', {
        examId,
        uid,
        extraAttempts: attempts,
        extraTimeSec: minutes * 60,
        extendedDeadlineAt: extended,
        note: note.trim(),
      });
      onSaved(result.exception);
      const summary = exceptionSummary(result.exception);
      toast.success('Exception granted', summary.length > 0 ? `${exam.title}: ${summary.join(' · ')}.` : 'The earlier exception was removed.');
      onClose();
    } catch (err) {
      setError(describeError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
      className="space-y-4"
    >
      {error && (
        <p role="alert" className="rounded-lg border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-[13px] leading-5 font-medium text-danger">
          {error}
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Extra attempts" htmlFor="exception-attempts" hint={`Everyone normally gets ${exam.settings.attempts}.`}>
          <NumberInput id="exception-attempts" integer min={0} max={20} value={attempts} onValue={(next) => setAttempts(Math.max(0, Math.min(20, next)))} />
        </Field>
        <Field label="Extra time (minutes)" htmlFor="exception-minutes" hint={exam.settings.durationSec ? `The exam itself lasts ${formatDuration(exam.settings.durationSec)}.` : 'This exam has no time limit.'}>
          <NumberInput id="exception-minutes" integer min={0} max={MAX_EXTRA_MINUTES} value={minutes} onValue={(next) => setMinutes(Math.max(0, Math.min(MAX_EXTRA_MINUTES, next)))} />
        </Field>
      </div>

      <Field
        label="Extended deadline"
        htmlFor="exception-deadline"
        hint={
          exam.settings.deadlineAt
            ? `The exam closes on ${formatDateTime(exam.settings.deadlineAt)}. Leave empty to keep that.`
            : 'This exam has no deadline, so there is nothing to extend.'
        }
      >
        <Input id="exception-deadline" type="datetime-local" value={deadline} onChange={(event) => setDeadline(event.target.value)} />
      </Field>

      <Field label="Reason" htmlFor="exception-note" hint="Optional. Helps you remember why this was granted.">
        <Textarea id="exception-note" rows={2} maxLength={300} value={note} onChange={(event) => setNote(event.target.value)} placeholder="e.g. Extra time approved by the school" />
      </Field>

      <div className="flex justify-end gap-2 pt-1">
        <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" loading={saving}>
          <ClockPlus aria-hidden /> {hasException(existing) ? 'Update exception' : 'Grant exception'}
        </Button>
      </div>
    </form>
  );
}

export function ExceptionModal({
  open,
  onClose,
  examId,
  uid,
  exam,
  existing,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  examId: string;
  uid: string;
  exam: Exam;
  existing: ExamException | null;
  onSaved: (exception: ExamException) => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      title="Grant an exception"
      description="Give this student more attempts, more time or a later deadline. It applies to them alone."
    >
      {/* The form only mounts while open, so every session starts from the stored exception. */}
      {open && <ExceptionForm examId={examId} uid={uid} exam={exam} existing={existing} onSaved={onSaved} onClose={onClose} />}
    </Modal>
  );
}
