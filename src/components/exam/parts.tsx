import type { ReactNode } from 'react';
import { Flag } from 'lucide-react';
import { motion } from 'motion/react';
import type { Answer, Question, QuestionMedia, QuestionType, Verdict } from '@shared/types';
import { renderRich } from '@/lib/markdown';
import { mediaPlayUrl } from '@/lib/media';
import { cn } from '@/lib/cn';
import { useLightbox } from '../ui/Lightbox';
import { Badge } from '../ui/Badge';
import type { Tone } from '../ui/Card';

export const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function OptionLetter({ index, active }: { index: number; active?: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        'grid size-6 shrink-0 place-items-center rounded-full border text-xs font-semibold transition-colors duration-200',
        active ? 'border-ink bg-ink text-ink-foreground' : 'border-line-strong bg-surface text-muted',
      )}
    >
      {LETTERS[index] ?? index + 1}
    </span>
  );
}

/** Question images in a tidy grid; tap any of them to view full screen. */
export function QuestionImages({ images, className, maxColumns = 2 }: { images: string[]; className?: string; maxColumns?: 1 | 2 }) {
  const open = useLightbox((s) => s.open);
  if (images.length === 0) return null;
  return (
    <div className={cn('grid gap-2', images.length === 1 ? 'grid-cols-1' : maxColumns === 2 ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-1', className)}>
      {images.map((src, i) => (
        <button
          key={`${src}-${i}`}
          type="button"
          aria-label={`View image ${i + 1}`}
          onClick={() => open(images, i)}
          className={cn(
            'overflow-hidden rounded-lg border border-line bg-surface-2 transition-[border-color,transform] duration-200 hover:border-line-strong active:scale-[0.99]',
            images.length === 1 ? 'flex max-h-[420px] justify-center' : 'aspect-4/3',
          )}
        >
          <img src={src} alt={`Question illustration ${i + 1}`} loading="lazy" className={cn('size-full object-contain p-1', images.length > 1 && 'object-cover')} />
        </button>
      ))}
    </div>
  );
}

/** Audio / video clips attached to a question, played inline with native controls. */
export function QuestionMediaView({ media, className }: { media?: QuestionMedia[]; className?: string }) {
  if (!media || media.length === 0) return null;
  return (
    <div className={cn('space-y-3', className)}>
      {media.map((m, i) => (
        <figure key={`${m.url}-${i}`} className="overflow-hidden rounded-lg border border-line bg-surface-2">
          {m.kind === 'video' ? (
            <video src={mediaPlayUrl(m.url)} controls preload="metadata" playsInline className="max-h-[360px] w-full bg-black" />
          ) : (
            <div className="p-3">
              <audio src={mediaPlayUrl(m.url)} controls preload="metadata" className="w-full" />
            </div>
          )}
          <figcaption className="border-t border-line px-3 py-1.5 text-xs text-muted">{m.name}</figcaption>
        </figure>
      ))}
    </div>
  );
}

/** Statement text with safe inline formatting. */
export function RichText({ text, className, as: Tag = 'div' }: { text: string; className?: string; as?: 'div' | 'p' | 'span' }) {
  if (!text) return null;
  return <Tag className={cn('rich-text text-[15px] leading-7 text-foreground', className)}>{renderRich(text)}</Tag>;
}

export function MarksTag({ marks, show, negative }: { marks: number; show?: boolean; negative?: number }) {
  if (!show) return null;
  return (
    <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted tabular">
      {marks} {marks === 1 ? 'mark' : 'marks'}
      {negative ? <span className="text-danger">· −{negative} if wrong</span> : null}
    </span>
  );
}

export const verdictMeta: Record<Verdict, { label: string; tone: Tone }> = {
  correct: { label: 'Correct', tone: 'success' },
  wrong: { label: 'Incorrect', tone: 'danger' },
  partial: { label: 'Partial', tone: 'warning' },
  pending: { label: 'To be marked', tone: 'warning' },
  unanswered: { label: 'Not answered', tone: 'neutral' },
};

export function VerdictBadge({ verdict, className }: { verdict: Verdict; className?: string }) {
  const meta = verdictMeta[verdict];
  return (
    <Badge tone={meta.tone} dot className={className}>
      {meta.label}
    </Badge>
  );
}

/** Animates a highlight (green / red border) once the answer state changes. */
export function AnswerStateRing({ tone, children }: { tone: Tone | null; children: ReactNode }) {
  return (
    <div
      className={cn(
        'rounded-xl border transition-colors duration-300',
        tone === 'success' && 'border-success/50 bg-success-soft/40',
        tone === 'danger' && 'border-danger/40 bg-danger-soft/40',
        tone === 'warning' && 'border-warning/40 bg-warning-soft/40',
        (!tone || tone === 'neutral') && 'border-transparent',
      )}
    >
      {children}
    </div>
  );
}

export function FlagButton({ active, onClick, disabled }: { active: boolean; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={active ? 'Remove flag' : 'Flag for review'}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors duration-200 disabled:opacity-50 [&_svg]:size-3.5',
        active ? 'border-warning bg-warning-soft text-warning' : 'border-line bg-surface text-muted hover:border-line-strong hover:text-foreground',
      )}
    >
      <Flag fill={active ? 'currentColor' : 'none'} aria-hidden />
      {active ? 'Flagged' : 'Flag'}
    </button>
  );
}

/** Marks that count up with a small spring when they first appear. */
export function AnimatedMarks({ awarded, max, className }: { awarded: number; max: number; className?: string }) {
  return (
    <span className={cn('inline-flex items-baseline gap-0.5 font-semibold tabular', className)}>
      <motion.span
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 380, damping: 24 }}
      >
        {Number.isInteger(awarded) ? awarded : awarded.toFixed(1)}
      </motion.span>
      <span className="text-sm font-medium text-muted">/ {Number.isInteger(max) ? max : max.toFixed(1)}</span>
    </span>
  );
}

/** A fresh, empty answer object for a question type. */
export function emptyAnswer(type: QuestionType): Answer | undefined {
  switch (type) {
    case 'mcq':
    case 'multi':
      return { kind: 'choice', optionIds: [] };
    case 'boolean':
      return undefined;
    case 'short':
      return { kind: 'text', text: '' };
    case 'long':
      return { kind: 'long', text: '', images: [] };
    case 'upload':
      return { kind: 'upload', images: [] };
    case 'fill':
      return { kind: 'fill', blanks: [] };
    case 'numeric':
      return { kind: 'numeric', value: null, text: '' };
    case 'match':
      return { kind: 'match', pairs: {} };
    case 'order':
      return { kind: 'order', itemIds: [] };
    case 'matrix':
      return { kind: 'matrix', rows: {} };
    case 'hotspot':
      return { kind: 'hotspot', points: [] };
    case 'passage':
      return { kind: 'composite' };
  }
}

/** The passage text sits above its sub-questions in a quiet panel. */
export function PassagePanel({ text, images }: { text: string; images: string[] }) {
  return (
    <div className="rounded-xl border border-line bg-surface-2/70 p-4 sm:p-5">
      <p className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">Read the passage</p>
      <RichText text={text} />
      <QuestionImages images={images} className="mt-3" />
    </div>
  );
}

/** Human label for a question type (used in headers and lists). */
export function typeLabel(q: Question): string {
  const labels: Record<QuestionType, string> = {
    mcq: 'Multiple choice',
    multi: 'Multiple answers',
    boolean: 'True / False',
    short: 'Short answer',
    long: 'Broad answer',
    upload: 'Photo answer',
    fill: 'Fill in the blanks',
    numeric: 'Numeric',
    match: 'Matching',
    order: 'Ordering',
    matrix: 'Grid',
    hotspot: 'Mark on image',
    passage: 'Passage',
  };
  return labels[q.type];
}
