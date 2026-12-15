import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { ChevronRight, Clock } from 'lucide-react';
import type { InboxEntry } from '@shared/types';
import { Badge } from '@/components/ui/Badge';
import { formatDateTime, formatDuration, formatMarks, formatRelative, pluralize } from '@/lib/format';
import { cn } from '@/lib/cn';
import { attemptsText, examBadge, type ExamSummary } from './examState';
import { examPath } from './paths';

const DAY = 86_400_000;

type Tone = 'muted' | 'warning' | 'danger';

interface Note {
  text: string;
  tone: Tone;
}

const toneClass: Record<Tone, string> = {
  muted: 'text-muted',
  warning: 'text-warning font-medium',
  danger: 'text-danger font-medium',
};

/** One line about when the exam is due, opened or submitted. Colour only when it asks for attention. */
function timingNote(summary: ExamSummary, now: number): Note | null {
  const latest = summary.latest;
  switch (summary.state) {
    case 'inProgress':
      return { text: `Started ${formatRelative(latest?.startedAt, now)}`, tone: 'muted' };
    case 'timeUp':
      return { text: "Time's up · open your result", tone: 'danger' };
    case 'upcoming':
      return { text: `Opens ${formatDateTime(summary.startsAt)}`, tone: 'muted' };
    case 'new':
    case 'retake': {
      if (summary.deadlineAt === null) return { text: 'No deadline', tone: 'muted' };
      if (summary.deadlinePassed) return { text: 'Deadline passed', tone: 'danger' };
      const soon = summary.deadlineAt - now < DAY;
      return { text: `Due ${formatRelative(summary.deadlineAt, now)}`, tone: soon ? 'warning' : 'muted' };
    }
    case 'closed':
      return { text: 'Closed by your teacher', tone: 'muted' };
    case 'expired':
      return summary.deadlineAt !== null
        ? { text: `Closed ${formatRelative(summary.deadlineAt, now)}`, tone: 'danger' }
        : { text: 'Attempt expired', tone: 'danger' };
    default:
      return latest?.submittedAt ? { text: `Submitted ${formatRelative(latest.submittedAt, now)}`, tone: 'muted' } : null;
  }
}

function marksLabel(total: number): string {
  return `${formatMarks(total)} ${total === 1 ? 'mark' : 'marks'}`;
}

export function ExamCard({ entry, summary, index, now }: { entry: InboxEntry; summary: ExamSummary; index: number; now: number }) {
  const badge = examBadge(summary);
  const note = timingNote(summary, now);
  const showAttempts = summary.attemptsAllowed > 1 || summary.attemptsUsed > 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: 'easeOut', delay: Math.min(index, 10) * 0.03 }}
    >
      <Link
        to={examPath(entry.examId)}
        aria-label={`${entry.title}, ${badge.label}`}
        className="group flex items-center gap-3 rounded-xl border border-line bg-surface p-4 shadow-card transition-[border-color,transform] duration-200 hover:border-line-strong hover:-translate-y-px active:translate-y-0 sm:p-5"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            {entry.subject.trim() && (
              <span className="truncate rounded-full bg-surface-2 px-2 py-0.5 text-xs font-medium text-muted">{entry.subject.trim()}</span>
            )}
            <Badge tone={badge.tone} dot className="ml-auto">
              {badge.label}
            </Badge>
          </div>
          <h3 className="mt-2 text-[15px] leading-6 font-semibold tracking-[-0.01em] text-balance text-foreground">{entry.title}</h3>
          <p className="mt-0.5 truncate text-[13px] text-muted">by {entry.ownerName}</p>

          <p className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
            <span className="tabular">
              {pluralize(entry.questionCount, 'question')} · {marksLabel(entry.totalMarks)}
            </span>
            <span aria-hidden>·</span>
            <span className="inline-flex items-center gap-1">
              <Clock className="size-3.5" aria-hidden />
              {formatDuration(summary.durationSec)}
            </span>
          </p>

          {(note || showAttempts) && (
            <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
              {note && <span className={cn('inline-flex items-center gap-1', toneClass[note.tone])}>{note.text}</span>}
              {note && showAttempts && (
                <span className="text-muted-2" aria-hidden>
                  ·
                </span>
              )}
              {showAttempts && <span className="text-muted tabular">{attemptsText(summary)}</span>}
            </p>
          )}
        </div>
        <ChevronRight className="size-5 shrink-0 text-muted-2 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden />
      </Link>
    </motion.div>
  );
}
