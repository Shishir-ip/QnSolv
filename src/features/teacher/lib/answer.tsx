/* Read-only views of the correct answer, used where AnswerReview's two-column layout is too heavy. */

import type { AnswerKey, Question } from '@shared/types';
import { cn } from '@/lib/cn';
import { LETTERS, HotspotCanvas } from '@/components/exam';


const HAND_MARKED = 'Marked by hand';

/** One-line description of a key, for compact lists, tables and CSV. */
export function describeKey(q: Question, key: AnswerKey | undefined): string {
  if (!key) return 'No answer key';
  switch (key.kind) {
    case 'choice': {
      const pool = q.type === 'mcq' || q.type === 'multi' ? q.options : [];
      return (
        key.optionIds
          .map((id) => {
            const index = pool.findIndex((option) => option.id === id);
            return `${LETTERS[index] ?? ''} ${pool[index]?.text ?? ''}`.trim();
          })
          .join(', ') || 'Not set'
      );
    }
    case 'boolean':
      return q.type === 'boolean' ? (key.value ? q.trueLabel : q.falseLabel) : String(key.value);
    case 'text':
      return key.accepted.length ? key.accepted.join(' | ') : HAND_MARKED;
    case 'manual':
      return HAND_MARKED;
    case 'fill':
      return key.blanks.map((group, index) => `${index + 1}. ${group.join(' | ')}`).join('   ');
    case 'numeric':
      return `${key.value}${key.tolerance > 0 ? ` ± ${key.tolerance}` : ''}${q.type === 'numeric' && q.unit ? ` ${q.unit}` : ''}`;
    case 'match':
      return q.type === 'match' ? q.left.map((left) => `${left.text} → ${q.right.find((right) => right.id === key.pairs[left.id])?.text ?? '—'}`).join(';  ') : '';
    case 'order':
      return key.itemIds.map((id, index) => `${index + 1}. ${q.type === 'order' ? q.items.find((item) => item.id === id)?.text ?? '' : id}`).join('  ');
    case 'matrix':
      return q.type === 'matrix' ? q.rows.map((row) => `${row.text} → ${q.columns.find((column) => column.id === key.rows[row.id])?.text ?? '—'}`).join(';  ') : '';
    case 'hotspot':
      return key.manual || key.points.length === 0 ? `${HAND_MARKED} on the image` : `${key.points.length} accepted zone${key.points.length === 1 ? '' : 's'} on the image`;
    case 'composite':
      return 'Each sub-question is marked on its own';
  }
}

/** The correct answer for one question in a compact block: lists stay lists, long keys are summarised. */
export function CorrectAnswerSummary({ question: q, key, className }: { question: Question; key?: AnswerKey; className?: string }) {
  if (!key) return <p className={cn('text-sm text-muted', className)}>No answer key for this question.</p>;

  switch (key.kind) {
    case 'choice': {
      const pool = q.type === 'mcq' || q.type === 'multi' ? q.options : [];
      if (pool.length === 0 || pool.length > 8) {
        return <p className={cn('text-sm font-medium text-foreground', className)}>{describeKey(q, key)}</p>;
      }
      return (
        <ul className={cn('space-y-1.5', className)}>
          {pool.map((option, index) => {
            const correct = key.optionIds.includes(option.id);
            return (
              <li key={option.id} className="flex items-start gap-2.5 text-sm">
                <span
                  aria-hidden
                  className={cn(
                    'mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border text-[11px] font-semibold',
                    correct ? 'border-success bg-success text-white' : 'border-line text-muted',
                  )}
                >
                  {LETTERS[index]}
                </span>
                <span className={correct ? 'font-medium text-foreground' : 'text-muted'}>{option.text || (option.image ? 'Image option' : 'Option')}</span>
              </li>
            );
          })}
        </ul>
      );
    }
    case 'hotspot':
      if (key.manual || key.points.length === 0) {
        return <p className={cn('text-sm text-foreground', className)}>{describeKey(q, key)}.</p>;
      }
      return <HotspotCanvas src={q.type === 'hotspot' ? q.image : ''} points={key.points} maxPoints={0} radius={key.points[0]?.r} className={className} />;
    default:
      return <p className={cn('text-sm leading-6 whitespace-pre-wrap text-foreground', className)}>{describeKey(q, key)}</p>;
  }
}
