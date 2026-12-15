/* "By student": every question of one attempt, in the order the student worked through it. */
import { useMemo } from 'react';
import { BookOpen, Flag } from 'lucide-react';
import type { AnswerKey, PassageQuestion, Question, ReviewEntry, Submission } from '@shared/types';

import { AnswerReview, PassagePanel, typeLabel, verdictMeta } from '@/components/exam';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/Navigation';
import { cn } from '@/lib/cn';
import { formatMarks } from '@/lib/format';

import { useMotionOff, verdictDot } from '../lib/ui';
import { attemptQuestions, draftVerdict } from './reviewShared';

type Block = { kind: 'passage'; question: PassageQuestion } | { kind: 'question'; question: Question; number: number };

export function ReviewByStudent({
  submission,
  questions,
  keys,
  draft,
  onReview,
  disabled,
}: {
  submission: Submission;
  questions: Question[];
  keys: Record<string, AnswerKey>;
  draft: Record<string, ReviewEntry>;
  onReview: (questionId: string, entry: ReviewEntry) => void;
  /** Live or expired attempts are read-only: no `onReview` is handed to AnswerReview at all. */
  disabled: boolean;
}) {
  const reduceMotion = useMotionOff();
  const ordered = useMemo(() => attemptQuestions(submission, questions), [submission, questions]);

  let number = 0;
  const blocks: Block[] = ordered.map((question) =>
    question.type === 'passage' ? { kind: 'passage', question } : { kind: 'question', question, number: ++number },
  );

  const jump = (id: string) => document.getElementById(`question-${id}`)?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });

  return (
    <div className="space-y-4">
      {blocks.length === 0 && <EmptyState icon={BookOpen} title="Nothing to review" description="This attempt doesn't contain any questions." />}

      {blocks.length > 1 && (
        <nav aria-label="Jump to a question" className="no-scrollbar no-print -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <ul className="flex w-max gap-1.5">
            {blocks.map((block) => {
              if (block.kind !== 'question') return null;
              const verdict = draftVerdict(submission.grading?.perQuestion[block.question.id], draft[block.question.id]);
              const waiting = verdict === 'pending';
              return (
                <li key={block.question.id}>
                  <button
                    type="button"
                    onClick={() => jump(block.question.id)}
                    aria-label={`Question ${block.number}, ${verdictMeta[verdict].label}`}
                    className={cn(
                      'inline-flex h-10 min-w-10 cursor-pointer items-center justify-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold text-foreground tabular outline-none transition-colors duration-150 hover:border-line-strong hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-foreground',
                      waiting ? 'border-warning/60 bg-warning-soft' : 'border-line bg-surface',
                    )}
                  >
                    <span className={cn('size-1.5 rounded-full', verdictDot[verdict])} aria-hidden />
                    {block.number}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      )}

      {blocks.map((block) =>
        block.kind === 'passage' ? (
          <section key={block.question.id} aria-label="Passage" className="scroll-mt-20">
            <PassagePanel text={block.question.passage} images={block.question.passageImages} />
          </section>
        ) : (
          <div key={block.question.id} id={`question-${block.question.id}`} className="scroll-mt-20">
            <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <h2 className="text-xs font-semibold tracking-wide text-muted uppercase">Question {block.number}</h2>
              <span className="text-xs text-muted">
                {typeLabel(block.question)} · {formatMarks(block.question.marks)} {block.question.marks === 1 ? 'mark' : 'marks'}
              </span>
              {block.question.parentId && <Badge>Sub-question</Badge>}
              {submission.flagged.includes(block.question.id) && (
                <Badge tone="warning">
                  <Flag aria-hidden className="size-3" /> Flagged by student
                </Badge>
              )}
            </div>
            <AnswerReview
              question={block.question}
              answerKey={keys[block.question.id]}
              answer={submission.answers[block.question.id]}
              result={submission.grading?.perQuestion[block.question.id]}
              comment={submission.review?.[block.question.id]?.comment}
              onReview={disabled ? undefined : (entry) => onReview(block.question.id, entry)}
            />
          </div>
        ),
      )}
    </div>
  );
}
