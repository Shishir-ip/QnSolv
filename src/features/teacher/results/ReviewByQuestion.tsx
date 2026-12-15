/* "By question": one question, every student's answer under it. Built for marking a whole class quickly. */
import { memo, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronDown, Flag, ListChecks, MessageSquare, Users, X } from 'lucide-react';
import type { Answer, Question, ReviewEntry, Submission, Verdict } from '@shared/types';
import { describeAnswer, PassagePanel, QuestionImages, RichText, VerdictBadge, typeLabel, verdictMeta } from '@/components/exam';
import { HotspotCanvas } from '@/components/exam';
import { Avatar } from '@/components/ui/Avatar';
import { Card } from '@/components/ui/Card';
import { Select, Textarea } from '@/components/ui/Field';
import { useLightbox } from '@/components/ui/Lightbox';
import { EmptyState } from '@/components/ui/Navigation';
import { cn } from '@/lib/cn';
import { formatMarks, pluralize } from '@/lib/format';
import { preview } from '../lib/text';
import { CorrectAnswerSummary } from '../lib/answer';
import { links } from '../lib/links';
import { byStudent, canReview, needsMarking } from '../lib/stats';
import { Tooltip, emptyCounts, verdictDot } from '../lib/ui';
import { answerableQuestions, baseEntry, draftVerdict, isChanged, verdictForMarks, type Answerable, type Drafts } from './reviewShared';

type OnReview = (submissionId: string, questionId: string, entry: ReviewEntry) => void;

const quickButton =
  'inline-flex h-10 cursor-pointer items-center justify-center rounded-md border border-line bg-surface text-foreground outline-none transition-colors duration-150 hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-foreground disabled:pointer-events-none disabled:opacity-45 [&_svg]:size-4';

/** Marks out of `max` with Full / Half / Zero shortcuts. */
const CompactMark = memo(function CompactMark({ max, value, onChange }: { max: number; value: number; onChange: (awarded: number) => void }) {
  const [text, setText] = useState(String(value));
  const commit = (raw: string) => {
    setText(raw);
    const parsed = Number(raw);
    onChange(raw.trim() && Number.isFinite(parsed) ? Math.min(max, Math.max(0, parsed)) : 0);
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex items-center gap-1.5">
        <input
          inputMode="decimal"
          aria-label={`Marks awarded out of ${formatMarks(max)}`}
          value={text}
          max={max}
          min={0}
          onChange={(event) => commit(event.target.value)}
          onBlur={() => setText(String(value))}
          className="h-10 w-16 rounded-md border border-line bg-surface px-2 text-center text-sm font-semibold text-foreground tabular outline-none transition-[border-color,box-shadow] duration-200 focus:border-foreground focus:ring-[3px] focus:ring-foreground/10"
        />
        <span className="text-sm text-muted tabular">/ {formatMarks(max)}</span>
      </div>
      {max > 0 && (
        <div className="flex flex-wrap gap-1.5">
          <button type="button" aria-label="Mark correct — full marks" className={cn(quickButton, 'w-auto gap-1.5 px-2.5 text-xs font-semibold text-success hover:bg-success-soft')} onClick={() => commit(String(max))}>
            <Check aria-hidden /> Correct
          </button>
          <button type="button" aria-label="Half marks" className={cn(quickButton, 'w-auto px-2.5 text-xs font-semibold')} onClick={() => commit(String(max / 2))}>
            ½ Half
          </button>
          <button type="button" aria-label="Mark wrong — no marks" className={cn(quickButton, 'w-auto gap-1.5 px-2.5 text-xs font-semibold text-danger hover:bg-danger-soft')} onClick={() => commit('0')}>
            <X aria-hidden /> Wrong
          </button>
        </div>
      )}
    </div>
  );
});

function CompactAnswer({ question, answer }: { question: Question; answer: Answer | undefined }) {
  const openLightbox = useLightbox((state) => state.open);
  if (!answer) return <p className="text-sm text-muted">Not answered</p>;
  const images = answer.kind === 'long' || answer.kind === 'upload' ? answer.images : [];
  const text = describeAnswer(question, answer);
  return (
    <div className="min-w-0">
      {question.type === 'hotspot' && answer.kind === 'hotspot' ? (
        <HotspotCanvas src={question.image} points={answer.points} maxPoints={0} className="max-w-64" />
      ) : (
        <p className="rich-text line-clamp-4 text-sm leading-6 whitespace-pre-wrap text-foreground">{text || 'No written answer'}</p>
      )}
      {images.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {images.map((src, index) => (
            <button
              key={`${src}-${index}`}
              type="button"
              aria-label={`View photo ${index + 1}`}
              onClick={() => openLightbox(images, index)}
              className="size-14 cursor-pointer overflow-hidden rounded-md border border-line outline-none transition-transform duration-200 hover:scale-[1.04] focus-visible:ring-2 focus-visible:ring-foreground"
            >
              <img src={src} alt={`Submitted photo ${index + 1}`} loading="lazy" className="size-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const StudentAnswerCard = memo(function StudentAnswerCard({
  sub,
  question,
  awarded,
  comment,
  changed,
  onReview,
}: {
  sub: Submission;
  question: Question;
  awarded: number;
  comment: string;
  changed: boolean;
  onReview: OnReview;
}) {
  const [commentOpen, setCommentOpen] = useState(comment !== '');
  const result = sub.grading?.perQuestion[question.id];
  const verdict: Verdict = changed ? verdictForMarks(awarded, question.marks) : (result?.verdict ?? 'unanswered');
  const waiting = needsMarking(sub) && !changed;

  return (
    <li className={cn('rounded-xl border bg-surface p-4 transition-colors duration-300', waiting ? 'border-warning/50' : 'border-line')}>
      <div className="flex flex-wrap items-center gap-3">
        <Avatar name={sub.student.name} src={sub.student.photoURL} size="sm" />
        <div className="min-w-0 flex-1">
          <Link
            to={links.review(sub.examId, sub.id)}
            className="block truncate rounded-xs text-sm font-medium text-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-foreground"
          >
            {sub.student.name}
          </Link>
          <p className="truncate text-xs text-muted">
            @{sub.student.username} · Attempt {sub.attempt}
          </p>
        </div>
        {sub.flagged.includes(question.id) && (
          <Tooltip label="Flagged by the student">
            <Flag className="size-4 text-warning" aria-hidden />
          </Tooltip>
        )}
        <VerdictBadge verdict={verdict} />
      </div>

      <div className="mt-3 rounded-lg border border-line bg-surface-2/50 p-3.5">
        <p className="mb-1.5 text-xs font-semibold tracking-wide text-muted uppercase">Student answer</p>
        <CompactAnswer question={question} answer={sub.answers[question.id]} />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-3">
        <CompactMark max={question.marks} value={awarded} onChange={(next) => onReview(sub.id, question.id, { awarded: next, comment })} />
        <button
          type="button"
          aria-expanded={commentOpen}
          onClick={() => setCommentOpen((open) => !open)}
          className={cn(
            'inline-flex h-10 cursor-pointer items-center gap-2 rounded-md border px-3 text-[13px] font-medium outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-foreground [&_svg]:size-4',
            comment ? 'border-line-strong bg-surface-2 text-foreground' : 'border-line text-muted hover:border-line-strong hover:text-foreground',
          )}
        >
          <MessageSquare aria-hidden /> {comment ? 'Comment' : 'Add comment'}
        </button>
      </div>
      {commentOpen && (
        <Textarea
          aria-label="Comment for the student"
          rows={2}
          maxLength={2000}
          value={comment}
          onChange={(event) => onReview(sub.id, question.id, { awarded, comment: event.target.value })}
          placeholder="What was good, what to improve…"
          className="mt-3"
        />
      )}
    </li>
  );
});

function QuestionPanel({ item, tally }: { item: Answerable; tally: Record<Verdict, number> }) {
  const { question, passage, number } = item;
  return (
    <article className="rounded-xl border border-line bg-surface p-4 sm:p-5">
      <header>
        <p className="text-xs font-medium text-muted">
          Question {number} · {typeLabel(question)} · {formatMarks(question.marks)} {question.marks === 1 ? 'mark' : 'marks'}
        </p>
        <RichText text={question.statement} className="mt-2" />
        <QuestionImages images={question.images} className="mt-3" />
      </header>

      {passage && (
        <details className="group mt-4 rounded-xl border border-line bg-surface-2/70">
          <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 px-4 py-2.5 text-[13px] font-medium text-foreground outline-none [&::-webkit-details-marker]:hidden focus-visible:ring-2 focus-visible:ring-foreground">
            <ChevronDown aria-hidden className="size-4 text-muted transition-transform duration-200 group-open:rotate-180" />
            Read the passage
          </summary>
          <div className="border-t border-line px-4 py-3">
            <PassagePanel text={passage.passage} images={passage.passageImages} />
          </div>
        </details>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-line bg-surface-2/50 p-3.5">
          <p className="mb-1.5 text-xs font-semibold tracking-wide text-muted uppercase">Correct answer</p>
          <CorrectAnswerSummary question={question} />
        </div>
        <div className="rounded-lg border border-line p-3.5">
          <p className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">The class so far</p>
          <ul className="flex flex-wrap gap-x-3 gap-y-1.5 text-xs text-muted">
            {(Object.keys(tally) as Verdict[])
              .filter((verdict) => tally[verdict] > 0)
              .map((verdict) => (
                <li key={verdict} className="flex items-center gap-1.5">
                  <span className={cn('size-2 rounded-full', verdictDot[verdict])} aria-hidden />
                  <span className="text-foreground tabular">{tally[verdict]}</span> {verdictMeta[verdict].label.toLowerCase()}
                </li>
              ))}
          </ul>
        </div>
      </div>
    </article>
  );
}

export function ReviewByQuestion({
  questions,
  subs,
  drafts,
  onReview,
}: {
  questions: Question[];
  subs: Submission[];
  drafts: Drafts;
  onReview: OnReview;
}) {
  const [selectedId, setSelectedId] = useState('');
  const items = useMemo(() => answerableQuestions(questions), [questions]);
  const attempts = useMemo(() => subs.filter(canReview).sort(byStudent), [subs]);
  const current = items.find((item) => item.question.id === selectedId) ?? items[0];

  // How many answers on each question still need marks, so the picker can point the teacher to them.
  const waiting = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) counts.set(item.question.id, 0);
    for (const sub of attempts) {
      for (const [id, result] of Object.entries(sub.grading?.perQuestion ?? {})) {
        if (result.verdict === 'pending' && !drafts[sub.id]?.[id]) counts.set(id, (counts.get(id) ?? 0) + 1);
      }
    }
    return counts;
  }, [items, attempts, drafts]);

  // Live tally for the selected question: drafts count as soon as they are typed.
  const tally = useMemo(() => {
    const counts = emptyCounts();
    if (!current) return counts;
    for (const sub of attempts) {
      if (sub.order.length > 0 && !sub.order.includes(current.question.id)) continue;
      counts[draftVerdict(sub.grading?.perQuestion[current.question.id], drafts[sub.id]?.[current.question.id])]++;
    }
    return counts;
  }, [attempts, current, drafts]);

  if (!current) {
    return (
      <Card>
        <EmptyState icon={ListChecks} title="No questions yet" description="Add questions to the exam before marking it question by question." />
      </Card>
    );
  }

  const { question } = current;

  return (
    <div className="grid gap-4 lg:grid-cols-[272px_minmax(0,1fr)]">
      {/* Picker: a dropdown on phones and tablets, a list beside the question on desktop. */}
      <div className="no-print lg:sticky lg:top-4 lg:self-start">
        <div className="lg:hidden">
          <Select aria-label="Question to mark" value={question.id} onChange={(event) => setSelectedId(event.target.value)}>
            {items.map((item) => (
              <option key={item.question.id} value={item.question.id}>
                Q{item.number} · {preview(item.question.statement, 56) || typeLabel(item.question)}
              </option>
            ))}
          </Select>
        </div>
        <nav aria-label="Questions" className="hidden max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-xl border border-line bg-surface p-1.5 lg:block">
          <ul className="space-y-0.5">
            {items.map((item) => {
              const active = item.question.id === question.id;
              const queue = waiting.get(item.question.id) ?? 0;
              return (
                <li key={item.question.id}>
                  <button
                    type="button"
                    aria-current={active ? 'true' : undefined}
                    onClick={() => setSelectedId(item.question.id)}
                    className={cn(
                      'flex w-full cursor-pointer items-start gap-2.5 rounded-lg px-2.5 py-2 text-left outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-foreground',
                      active ? 'bg-ink text-ink-foreground' : 'text-foreground hover:bg-surface-2',
                    )}
                  >
                    <span className="mt-0.5 w-7 shrink-0 text-xs font-semibold tabular">Q{item.number}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium">{preview(item.question.statement, 60) || typeLabel(item.question)}</span>
                      <span className={cn('block truncate text-xs', active ? 'opacity-75' : 'text-muted')}>
                        {item.passage ? 'Sub-question · ' : ''}
                        {typeLabel(item.question)}
                      </span>
                    </span>
                    {queue > 0 && (
                      <span
                        className={cn('mt-0.5 shrink-0 rounded-full px-1.5 text-[11px] leading-[18px] font-semibold tabular', active ? 'bg-ink-foreground text-ink' : 'bg-warning-soft text-warning')}
                      >
                        {queue}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>

      <div className="min-w-0 space-y-4">
        <QuestionPanel item={current} tally={tally} />

        <section aria-labelledby="class-answers-title">
          <h3 id="class-answers-title" className="mb-2 flex flex-wrap items-baseline gap-x-2 text-sm font-semibold text-foreground">
            Every student's answer
            <span className="text-xs font-normal text-muted">{pluralize(attempts.length, 'finished attempt')}</span>
          </h3>
          {attempts.length === 0 ? (
            <Card>
              <EmptyState compact icon={Users} title="No finished attempts yet" description="Answers appear here as soon as students submit the exam." />
            </Card>
          ) : (
            <ul className="space-y-2">
              {attempts.map((sub) => {
                // With random subsets or questions added later, an attempt may not contain this question at all.
                if (sub.order.length > 0 && !sub.order.includes(question.id)) {
                  return (
                    <li key={sub.id} className="flex items-center gap-3 rounded-xl border border-dashed border-line-strong px-4 py-3">
                      <Avatar name={sub.student.name} src={sub.student.photoURL} size="sm" />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-foreground">{sub.student.name}</span>
                        <span className="block text-xs text-muted">This question wasn't in their attempt</span>
                      </span>
                    </li>
                  );
                }
                const draft = drafts[sub.id]?.[question.id];
                return (
                  <StudentAnswerCard
                    key={sub.id}
                    sub={sub}
                    question={question}
                    awarded={draft?.awarded ?? baseEntry(sub, question.id).awarded}
                    comment={draft?.comment ?? sub.review?.[question.id]?.comment ?? ''}
                    changed={draft ? isChanged(sub, question.id, draft) : false}
                    onReview={onReview}
                  />
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
