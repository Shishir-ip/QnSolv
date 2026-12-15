import { useEffect, useState } from 'react';
import { Check, CircleAlert, Minus } from 'lucide-react';
import type { Answer, AnswerKey, Question, QuestionResult, ReviewEntry, Verdict } from '@shared/types';
import { parseFillSegments } from '@shared/questions';
import { cn } from '@/lib/cn';
import { formatMarks } from '@/lib/format';
import { LETTERS, AnimatedMarks, VerdictBadge, typeLabel, QuestionImages, RichText } from './parts';
import { Input, Textarea } from '../ui/Field';
import { HotspotCanvas } from './HotspotCanvas';
import { isNative } from '@/platform';

export interface AnswerReviewProps {
  question: Question;
  answerKey?: AnswerKey;
  answer?: Answer;
  result?: QuestionResult;
  /** Teacher's comment on this question. */
  comment?: string;
  /**
   * Grading mode: lets a teacher award marks for hand-marked questions and write a comment.
   * Omit for the student's read-only review.
   */
  onReview?: (entry: ReviewEntry) => void;
  disabled?: boolean;
}

const label = (text: string, tone: 'muted' | 'ok' | 'bad') => (
  <p className={cn('mb-1.5 text-xs font-semibold tracking-wide uppercase', tone === 'ok' ? 'text-success' : tone === 'bad' ? 'text-danger' : 'text-muted')}>{text}</p>
);

/** One-line human description of an answer, used for "student answered" summaries. */
export function describeAnswer(q: Question, a: Answer | undefined): string {
  if (!a) return 'No answer';
  const optionText = (id: string) => {
    const pool = q.type === 'mcq' || q.type === 'multi' ? q.options : q.type === 'match' ? q.right : q.type === 'order' ? q.items : [];
    const index = pool.findIndex((o) => o.id === id);
    return index >= 0 ? `${LETTERS[index] ?? ''} ${pool[index]?.text || ''}`.trim() : id;
  };
  switch (a.kind) {
    case 'choice':
      return q.type === 'mcq' || q.type === 'multi' ? a.optionIds.map(optionText).join(', ') : a.optionIds.join(', ');
    case 'boolean':
      return (q.type === 'boolean' ? (a.value ? q.trueLabel : q.falseLabel) : String(a.value));
    case 'text':
      return [a.text, (a.images?.length ?? 0) > 0 ? `${a.images!.length} photo${a.images!.length > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ') || 'No answer';
    case 'long':
      return [a.text, a.images.length ? `${a.images.length} photo${a.images.length > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ') || 'No answer';
    case 'upload':
      return a.images.length ? `${a.images.length} photo${a.images.length > 1 ? 's' : ''}` : 'No answer';
    case 'fill':
      return [a.blanks.map((b, i) => `${i + 1}. ${b || '—'}`).join('   '), (a.images?.length ?? 0) > 0 ? `${a.images!.length} photo${a.images!.length > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ');
    case 'numeric':
      return [a.text, (a.images?.length ?? 0) > 0 ? `${a.images!.length} photo${a.images!.length > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ') || 'No answer';
    case 'match':
      return q.type === 'match' ? q.left.map((l) => `${l.text} → ${optionText(a.pairs[l.id] ?? '')}`).join(';  ') : '';
    case 'order':
      return a.itemIds.map((id, i) => `${i + 1}. ${optionText(id)}`).join('  ');
    case 'matrix':
      return q.type === 'matrix' ? q.rows.map((r) => `${r.text} → ${q.columns.find((c) => c.id === a.rows[r.id])?.text ?? '—'}`).join(';  ') : '';
    case 'hotspot':
      return `${a.points.length} mark${a.points.length === 1 ? '' : 's'} on image`;
    case 'composite':
      return '';
  }
}

function AnswerPhotos({ images, onImage }: { images: string[]; onImage: (src: string) => void }) {
  if (images.length === 0) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {images.map((src) => (
        <button key={src} type="button" onClick={() => onImage(src)} className="size-20 overflow-hidden rounded-lg border border-line transition-transform duration-200 hover:scale-[1.03]">
          <img src={src} alt="Submitted photo" loading="lazy" className="size-full object-cover" />
        </button>
      ))}
    </div>
  );
}

/**
 * Shows what the student answered next to the correct answer. In grading mode it
 * adds a marks input and comment box for hand-marked questions.
 */
export function AnswerReview({ question: q, answerKey: key, answer, result, comment, onReview, disabled }: AnswerReviewProps) {
  const [awarded, setAwarded] = useState(String(result?.awarded ?? 0));
  const [note, setNote] = useState(comment ?? '');
  const verdict: Verdict = result?.verdict ?? 'unanswered';
  const grading = !!onReview;
  const manual = key?.kind === 'manual' || (key?.kind === 'text' && key.accepted.length === 0) || (key?.kind === 'hotspot' && key.manual);
  const [photo, setPhoto] = useState<string | null>(null);

  useEffect(() => {
    setAwarded(String(result?.awarded ?? 0));
  }, [result?.awarded]);

  const commit = (nextMarks: string, nextNote: string) => {
    const value = Number(nextMarks);
    onReview?.({ awarded: Number.isFinite(value) ? Math.min(q.marks, Math.max(0, value)) : 0, comment: nextNote });
  };

  const ring = verdict === 'correct' ? 'border-success/50' : verdict === 'wrong' ? 'border-danger/40' : verdict === 'partial' ? 'border-warning/50' : 'border-line';

  return (
    <div className={cn('rounded-xl border bg-surface p-4 transition-colors duration-300 sm:p-5', ring, isNative && photo && 'pb-24')}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="mb-1 text-xs font-medium text-muted">{typeLabel(q)}</p>
          <RichText text={q.statement} />
          <QuestionImages images={q.images} className="mt-3" />
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <VerdictBadge verdict={verdict} />
          {result && <AnimatedMarks awarded={result.awarded} max={result.max} className="text-base" />}
        </div>
      </header>

      <div className={cn('mt-4 grid gap-4', grading ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1')}>
        {/* ── student's answer ── */}
        <section className="rounded-lg border border-line bg-surface-2/50 p-3.5">
          {label(grading ? 'Student answer' : 'Your answer', 'muted')}
          <AnswerBody question={q} answer={answer} onPhoto={setPhoto} />
        </section>

        {/* ── correct answer / model answer ── */}
        <section className={cn('rounded-lg border p-3.5', key ? 'border-line bg-surface' : 'border-dashed')}>
          {label(key ? 'Correct answer' : 'Answer not available', key ? 'ok' : 'muted')}
          <CorrectBody question={q} answerKey={key} />
          {key?.explanation && <p className="mt-2 border-t border-line pt-2 text-[13px] leading-6 text-muted rich-text">{key.explanation}</p>}
          {!key && <p className="text-[13px] leading-6 text-muted">The teacher has not released answers for this exam yet.</p>}
        </section>
      </div>

      {grading && (
        <div className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-[180px_1fr]">
          <div>
            <p className="mb-1.5 text-xs font-semibold tracking-wide text-muted uppercase">Marks out of {formatMarks(q.marks)}</p>
            <div className="flex items-center gap-2">
              <Input
                inputMode="decimal"
                aria-label="Marks awarded"
                value={awarded}
                disabled={disabled}
                max={q.marks}
                min={0}
                onChange={(e) => {
                  setAwarded(e.target.value);
                  commit(e.target.value, note);
                }}
                className="h-10 font-semibold tabular"
              />
              <div className="flex gap-1">
                {q.marks > 0 && (
                  <>
                    <button type="button" disabled={disabled} onClick={() => { setAwarded(String(q.marks)); commit(String(q.marks), note); }} className="grid size-8 place-items-center rounded-md border border-line text-success hover:bg-success-soft" aria-label="Full marks">
                      <Check className="size-4" />
                    </button>
                    <button type="button" disabled={disabled} onClick={() => { setAwarded(String(q.marks / 2)); commit(String(q.marks / 2), note); }} className="rounded-md border border-line px-2 text-xs font-semibold text-foreground hover:bg-surface-2" aria-label="Half marks">
                      ½
                    </button>
                    <button type="button" disabled={disabled} onClick={() => { setAwarded('0'); commit('0', note); }} className="grid size-8 place-items-center rounded-md border border-line text-danger hover:bg-danger-soft" aria-label="No marks">
                      <Minus className="size-4" />
                    </button>
                  </>
                )}
              </div>
            </div>
            {!manual && verdict !== 'pending' && (
              <p className="mt-2 flex items-start gap-1.5 text-xs leading-5 text-warning">
                <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden /> This question was marked automatically. Editing overrides the automatic marks.
              </p>
            )}
          </div>
          <div>
            <p className="mb-1.5 text-xs font-semibold tracking-wide text-muted uppercase">Comment for the student</p>
            <Textarea
              aria-label="Comment"
              rows={3}
              maxLength={2000}
              value={note}
              disabled={disabled}
              onBlur={(e) => commit(awarded, e.target.value)}
              onChange={(e) => setNote(e.target.value)}
              placeholder="What was good, what to improve…"
            />
          </div>
        </div>
      )}

      {!grading && comment && (
        <p className="mt-3 rounded-lg border border-line bg-surface-2/60 px-3.5 py-2.5 text-[13px] leading-6 text-foreground rich-text">
          <span className="mr-1.5 font-semibold text-muted">Teacher's note:</span>
          {comment}
        </p>
      )}

      {photo && (
        <div className="fixed inset-0 z-[96] grid place-items-center bg-black/90 p-4" onClick={() => setPhoto(null)} role="dialog" aria-modal="true" aria-label="Submitted photo">
          <img src={photo} alt="Submitted photo" className="max-h-full max-w-full rounded-lg object-contain" />
        </div>
      )}
    </div>
  );
}

function AnswerBody({ question: q, answer, onPhoto }: { question: Question; answer: Answer | undefined; onPhoto: (src: string) => void }) {
  if (!answer) return <p className="text-sm text-muted">Not answered</p>;

  if ((q.type === 'mcq' || q.type === 'multi') && answer.kind === 'choice') {
    return (
      <ul className="space-y-1">
        {q.options.map((o, i) => {
          const picked = answer.optionIds.includes(o.id);
          return (
            <li key={o.id} className={cn('flex items-center gap-2 text-sm', picked ? 'font-semibold text-foreground' : 'text-muted')}>
              <span className={cn('grid size-5 place-items-center rounded-full border text-[11px] font-semibold', picked ? 'border-ink bg-ink text-ink-foreground' : 'border-line')}>{LETTERS[i]}</span>
              {o.text}
            </li>
          );
        })}
      </ul>
    );
  }
  if (q.type === 'hotspot' && answer.kind === 'hotspot') {
    return (
      <div>
        <HotspotCanvas src={q.image} points={answer.points} maxPoints={0} />
        <p className="mt-2 text-sm text-muted">{describeAnswer(q, answer)}</p>
      </div>
    );
  }
  if (answer.kind === 'long' || answer.kind === 'upload') {
    return (
      <>
        {answer.kind === 'long' ? <p className="rich-text text-sm leading-6 text-foreground">{answer.text || <span className="text-muted">No written answer</span>}</p> : null}
        <AnswerPhotos images={answer.images} onImage={onPhoto} />
      </>
    );
  }
  if (q.type === 'fill' && answer.kind === 'fill') {
    return (
      <>
        <p className="rich-text text-[15px] leading-8 text-foreground">
          {parseFillSegments(q.statement).map((s, i) =>
            s.type === 'text' ? (
              <span key={i}>{s.text}</span>
            ) : (
              <span key={i} className="mx-1 inline-block min-w-16 rounded-md border border-line-strong bg-surface px-2 text-center font-medium">
                {answer.blanks[s.index] || <span className="text-muted-2">blank</span>}
              </span>
            ),
          )}
        </p>
        <AnswerPhotos images={answer.images ?? []} onImage={onPhoto} />
      </>
    );
  }
  if (answer.kind === 'text' || answer.kind === 'numeric') {
    return (
      <>
        <p className="rich-text text-sm leading-6 whitespace-pre-wrap text-foreground">{answer.text || <span className="text-muted">No written answer</span>}</p>
        <AnswerPhotos images={answer.images ?? []} onImage={onPhoto} />
      </>
    );
  }
  return <p className="rich-text text-sm leading-6 whitespace-pre-wrap text-foreground">{describeAnswer(q, answer)}</p>;
}

function CorrectBody({ question: q, answerKey }: { question: Question; answerKey?: AnswerKey }) {
  if (!answerKey) return null;
  switch (answerKey.kind) {
    case 'choice': {
      const pool = q.type === 'mcq' || q.type === 'multi' ? q.options : [];
      return (
        <ul className="space-y-1">
          {answerKey.optionIds.map((id) => {
            const index = pool.findIndex((o) => o.id === id);
            return (
              <li key={id} className="flex items-center gap-2 text-sm font-medium text-foreground">
                <span className="grid size-5 place-items-center rounded-full bg-success text-[11px] font-semibold text-white">{LETTERS[index] ?? ''}</span>
                {pool[index]?.text}
              </li>
            );
          })}
        </ul>
      );
    }
    case 'boolean':
      return <p className="text-sm font-semibold text-foreground">{q.type === 'boolean' ? (answerKey.value ? q.trueLabel : q.falseLabel) : String(answerKey.value)}</p>;
    case 'text':
      return answerKey.accepted.length ? (
        <p className="text-sm font-medium text-foreground">{answerKey.accepted.join('  ·  ')}</p>
      ) : (
        <p className="rich-text text-sm leading-6 whitespace-pre-wrap text-foreground">{answerKey.modelAnswer || <span className="text-muted">Marked by hand — no model answer.</span>}</p>
      );
    case 'manual':
      return <p className="rich-text text-sm leading-6 whitespace-pre-wrap text-foreground">{answerKey.modelAnswer || <span className="text-muted">Marked by hand — no model answer.</span>}</p>;
    case 'fill':
      return (
        <p className="text-sm leading-7 text-foreground">
          {answerKey.blanks.map((group, i) => (
            <span key={i} className="mr-3 inline-flex items-center gap-1.5">
              <span className="text-xs font-semibold text-muted">{i + 1}.</span>
              <span className="rounded-md bg-success-soft px-2 py-0.5 font-medium text-success">{group.join(' | ')}</span>
            </span>
          ))}
        </p>
      );
    case 'numeric':
      return (
        <p className="text-sm font-medium text-foreground">
          {answerKey.value}
          {answerKey.tolerance > 0 && <span className="text-muted"> ± {answerKey.tolerance}</span>}
          {q.type === 'numeric' && q.unit ? ` ${q.unit}` : ''}
        </p>
      );
    case 'match':
      return (
        <ul className="space-y-1 text-sm text-foreground">
          {q.type === 'match' &&
            q.left.map((l) => (
              <li key={l.id} className="flex gap-2">
                <span className="font-medium">{l.text}</span>
                <span className="text-muted">→</span>
                <span>{q.right.find((r) => r.id === answerKey.pairs[l.id])?.text}</span>
              </li>
            ))}
        </ul>
      );
    case 'order':
      return (
        <ol className="space-y-1 text-sm text-foreground">
          {answerKey.itemIds.map((id, i) => (
            <li key={id} className="flex gap-2">
              <span className="w-4 font-semibold text-muted tabular">{i + 1}</span>
              {q.type === 'order' ? q.items.find((it) => it.id === id)?.text : id}
            </li>
          ))}
        </ol>
      );
    case 'matrix':
      return (
        <ul className="space-y-1 text-sm text-foreground">
          {q.type === 'matrix' &&
            q.rows.map((r) => (
              <li key={r.id} className="flex gap-2">
                <span className="font-medium">{r.text}</span>
                <span className="text-muted">→</span>
                <span>{q.columns.find((c) => c.id === answerKey.rows[r.id])?.text}</span>
              </li>
            ))}
        </ul>
      );
    case 'hotspot':
      return answerKey.manual || answerKey.points.length === 0 ? (
        <p className="text-sm text-muted">Marked by hand on the image.</p>
      ) : (
        <HotspotCanvas src={q.type === 'hotspot' ? q.image : ''} points={answerKey.points} maxPoints={0} radius={answerKey.points[0]?.r} />
      );
    case 'composite':
      return <p className="text-sm text-muted">Each sub-question is marked on its own.</p>;
  }
}
