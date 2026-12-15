import { ArrowDown, ArrowUp } from 'lucide-react';
import type { Answer, Question, QuestionOption } from '@shared/types';
import { parseFillSegments, parseNumber } from '@shared/questions';
import { cn } from '@/lib/cn';
import { Input, Select, Textarea } from '../ui/Field';
import { MultiImageUploader } from '../ui/ImageInput';
import { HotspotCanvas } from './HotspotCanvas';
import { LETTERS } from './parts';

export interface AnswerInputProps {
  question: Question;
  value: Answer | undefined;
  onChange: (answer: Answer | undefined) => void;
  disabled?: boolean;
  /** Marks the control with a red border (used on "unanswered" jump). */
  invalid?: boolean;
}

const optionClass = (active: boolean) =>
  cn(
    'group flex w-full items-start gap-3 rounded-lg border p-3.5 text-left outline-none transition-[border-color,background-color,transform] duration-200 active:scale-[0.995] focus-visible:ring-2 focus-visible:ring-foreground disabled:cursor-not-allowed disabled:opacity-60',
    active ? 'border-foreground bg-surface-2 shadow-[inset_0_0_0_1px_var(--foreground)]' : 'border-line bg-surface hover:border-line-strong hover:bg-surface-2/60',
  );

function OptionBody({ option, index, active }: { option: QuestionOption; index: number; active: boolean }) {
  return (
    <>
      <span
        aria-hidden
        className={cn(
          'grid size-6 shrink-0 place-items-center rounded-full border text-xs font-semibold transition-colors duration-200',
          active ? 'border-ink bg-ink text-ink-foreground' : 'border-line-strong bg-surface text-muted',
        )}
      >
        {LETTERS[index] ?? index + 1}
      </span>
      <span className="min-w-0 flex-1">
        {option.image && <img src={option.image} alt="" loading="lazy" className="mb-2 max-h-56 w-full rounded-md border border-line object-contain" />}
        <span className="block whitespace-pre-wrap text-[15px] leading-6 text-foreground">{option.text}</span>
      </span>
    </>
  );
}

const choiceOf = (value: Answer | undefined) => (value && value.kind === 'choice' ? value.optionIds : []);

/** The student's control for any question type. */
export function AnswerInput({ question: q, value, onChange, disabled, invalid }: AnswerInputProps) {
  switch (q.type) {
    case 'mcq': {
      const [selected] = choiceOf(value);
      if (q.display === 'dropdown') {
        return (
          <Select
            aria-label="Choose one answer"
            value={selected ?? ''}
            disabled={disabled}
            invalid={invalid}
            onChange={(e) => onChange(e.target.value ? { kind: 'choice', optionIds: [e.target.value] } : undefined)}
          >
            <option value="">Select an answer…</option>
            {q.options.map((o, i) => (
              <option key={o.id} value={o.id}>
                {LETTERS[i]}. {o.text || 'Image option'}
              </option>
            ))}
          </Select>
        );
      }
      return (
        <div role="radiogroup" aria-label="Choose one answer" className={cn('grid gap-2', q.columns === 2 && 'sm:grid-cols-2')}>
          {q.options.map((o, i) => (
            <button key={o.id} type="button" role="radio" aria-checked={selected === o.id} disabled={disabled} onClick={() => onChange({ kind: 'choice', optionIds: [o.id] })} className={cn(optionClass(selected === o.id), invalid && 'border-danger')}>
              <OptionBody option={o} index={i} active={selected === o.id} />
            </button>
          ))}
        </div>
      );
    }

    case 'multi': {
      const selected = choiceOf(value);
      const toggle = (id: string) => {
        const next = selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id];
        onChange(next.length ? { kind: 'choice', optionIds: next } : undefined);
      };
      return (
        <div role="group" aria-label="Choose all correct answers" className={cn('grid gap-2', q.columns === 2 && 'sm:grid-cols-2')}>
          {q.options.map((o, i) => {
            const active = selected.includes(o.id);
            return (
              <button
                key={o.id}
                type="button"
                role="checkbox"
                aria-checked={active}
                disabled={disabled}
                onClick={() => toggle(o.id)}
                className={cn(optionClass(active), invalid && 'border-danger')}
              >
                <span
                  aria-hidden
                  className={cn(
                    'mt-0.5 grid size-5 shrink-0 place-items-center rounded-[5px] border transition-colors duration-200',
                    active ? 'border-ink bg-ink text-ink-foreground' : 'border-line-strong bg-surface',
                  )}
                >
                  {active && (
                    <svg viewBox="0 0 16 16" className="size-3" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M3 8.5l3.5 3.5L13 4.5" />
                    </svg>
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  {o.image && <img src={o.image} alt="" loading="lazy" className="mb-2 max-h-56 w-full rounded-md border border-line object-contain" />}
                  <span className="block whitespace-pre-wrap text-[15px] leading-6 text-foreground">
                    <span className="mr-1.5 text-xs font-semibold text-muted">{LETTERS[i]}</span>
                    {o.text}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      );
    }

    case 'boolean': {
      const current = value && value.kind === 'boolean' ? value.value : undefined;
      return (
        <div role="radiogroup" aria-label="True or false" className="grid grid-cols-2 gap-2">
          <button type="button" role="radio" aria-checked={current === true} disabled={disabled} onClick={() => onChange({ kind: 'boolean', value: true })} className={cn(optionClass(current === true), 'justify-center py-4 text-center', invalid && 'border-danger')}>
            <span className="text-[15px] font-medium">{q.trueLabel}</span>
          </button>
          <button type="button" role="radio" aria-checked={current === false} disabled={disabled} onClick={() => onChange({ kind: 'boolean', value: false })} className={cn(optionClass(current === false), 'justify-center py-4 text-center', invalid && 'border-danger')}>
            <span className="text-[15px] font-medium">{q.falseLabel}</span>
          </button>
        </div>
      );
    }

    case 'short': {
      const text = value && value.kind === 'text' ? value.text : '';
      const images = value && value.kind === 'text' ? (value.images ?? []) : [];
      const emit = (nextText: string, nextImages: string[]) =>
        onChange(nextText.trim() || nextImages.length ? { kind: 'text', text: nextText, images: nextImages } : undefined);
      const counter = <CharCounter value={text} max={q.maxChars} />;
      const attach = q.allowImages !== false && (
        <MultiImageUploader
          purpose="answer"
          primary="camera"
          max={q.maxImages ?? 4}
          value={images}
          disabled={disabled}
          onChange={(urls) => emit(text, urls)}
          label="Attach photos (optional)"
          hint="Show your working — capture with the camera or pick from the gallery."
        />
      );
      if (q.lines > 1) {
        return (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Textarea
                aria-label="Your answer"
                value={text}
                disabled={disabled}
                invalid={invalid}
                rows={q.lines + 1}
                maxLength={q.maxChars}
                onChange={(e) => emit(e.target.value, images)}
                placeholder="Type your answer…"
              />
              {counter}
            </div>
            {attach}
          </div>
        );
      }
      return (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Input
              aria-label="Your answer"
              value={text}
              disabled={disabled}
              invalid={invalid}
              maxLength={q.maxChars}
              autoComplete="off"
              onChange={(e) => emit(e.target.value, images)}
              placeholder="Type your answer…"
            />
            {counter}
          </div>
          {attach}
        </div>
      );
    }

    case 'long': {
      const text = value && value.kind === 'long' ? value.text : '';
      const images = value && value.kind === 'long' ? value.images : [];
      const words = text.trim() ? text.trim().split(/\s+/).length : 0;
      return (
        <div className="space-y-3">
          <Textarea
            aria-label="Your answer"
            value={text}
            disabled={disabled}
            invalid={invalid}
            maxLength={q.maxChars}
            rows={7}
            onChange={(e) => onChange({ kind: 'long', text: e.target.value, images })}
            placeholder="Write your full answer here…"
          />
          <div className="flex flex-wrap justify-between gap-2 text-xs text-muted">
            <CharCounter value={text} max={q.maxChars} />
            <span className={cn(q.minWords > 0 && words < q.minWords && text.trim() && 'text-warning')}>
              {words} {words === 1 ? 'word' : 'words'}
              {q.minWords > 0 && ` · at least ${q.minWords}`}
            </span>
          </div>
          {q.allowImages && (
            <MultiImageUploader
              purpose="answer"
              primary="camera"
              max={q.maxImages}
              value={images}
              disabled={disabled}
              onChange={(urls) => onChange({ kind: 'long', text, images: urls })}
              label="Attach photos (optional)"
              hint="Capture with the camera or pick from the gallery."
            />
          )}
        </div>
      );
    }

    case 'upload': {
      const images = value && value.kind === 'upload' ? value.images : [];
      return (
        <MultiImageUploader
          purpose="answer"
          primary="camera"
          max={q.maxImages}
          value={images}
          disabled={disabled}
          onChange={(urls) => onChange(urls.length ? { kind: 'upload', images: urls } : undefined)}
          label="Your photos"
          hint={`Up to ${q.maxImages} photos. Capture with the camera or pick from the gallery.`}
        />
      );
    }

    case 'fill': {
      const blanks = value && value.kind === 'fill' ? value.blanks : [];
      const images = value && value.kind === 'fill' ? (value.images ?? []) : [];
      const set = (index: number, text: string) => {
        const next = [...blanks];
        next[index] = text;
        onChange({ kind: 'fill', blanks: next, images });
      };
      return (
        <div className="space-y-3">
          <p className="rich-text text-[17px] leading-[3] text-foreground">
            {parseFillSegments(q.statement).map((segment, i) =>
              segment.type === 'text' ? (
                <span key={i}>{segment.text}</span>
              ) : (
                <BlankInput
                  key={i}
                  index={segment.index}
                  value={blanks[segment.index] ?? ''}
                  disabled={disabled}
                  invalid={invalid && !(blanks[segment.index] ?? '').trim()}
                  onChange={set}
                />
              ),
            )}
          </p>
          {q.allowImages !== false && (
            <MultiImageUploader
              purpose="answer"
              primary="camera"
              max={q.maxImages ?? 4}
              value={images}
              disabled={disabled}
              onChange={(urls) => onChange({ kind: 'fill', blanks, images: urls })}
              label="Attach photos (optional)"
              hint="Show your working — capture with the camera or pick from the gallery."
            />
          )}
        </div>
      );
    }

    case 'numeric': {
      const text = value && value.kind === 'numeric' ? value.text : '';
      const images = value && value.kind === 'numeric' ? (value.images ?? []) : [];
      const emit = (raw: string, nextImages: string[]) =>
        onChange(raw.trim() || nextImages.length ? { kind: 'numeric', value: raw.trim() ? parseNumber(raw) : null, text: raw, images: nextImages } : undefined);
      return (
        <div className="space-y-3">
          <div className="max-w-64">
            <div className="relative">
              <Input
                aria-label="Your answer"
                inputMode="decimal"
                autoComplete="off"
                value={text}
                disabled={disabled}
                invalid={invalid}
                onChange={(e) => emit(e.target.value, images)}
                placeholder={q.unit ? `Answer in ${q.unit}` : 'Enter a number'}
                className={cn('h-12 text-lg', q.unit && 'pr-20')}
              />
              {q.unit && <span className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-sm font-medium text-muted">{q.unit}</span>}
            </div>
            <p className="mt-1.5 text-xs text-muted">Numbers only. Decimals are allowed.</p>
          </div>
          {q.allowImages !== false && (
            <MultiImageUploader
              purpose="answer"
              primary="camera"
              max={q.maxImages ?? 4}
              value={images}
              disabled={disabled}
              onChange={(urls) => emit(text, urls)}
              label="Attach photos (optional)"
              hint="Show your working — capture with the camera or pick from the gallery."
            />
          )}
        </div>
      );
    }

    case 'match': {
      const pairs = value && value.kind === 'match' ? value.pairs : {};
      return (
        <div className="space-y-2" role="group" aria-label="Match each item">
          {q.left.map((left) => (
            <div key={left.id} className={cn('flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center', invalid && !pairs[left.id] && 'border-danger', !(invalid && !pairs[left.id]) && 'border-line')}>
              <div className="flex min-w-0 flex-1 items-center gap-2">
                {left.image && <img src={left.image} alt="" loading="lazy" className="size-12 shrink-0 rounded-md border border-line object-contain" />}
                <span className="whitespace-pre-wrap text-[15px] leading-6 font-medium text-foreground">{left.text}</span>
              </div>
              <div className="flex shrink-0 items-center gap-2 sm:w-64">
                <span aria-hidden className="hidden text-muted sm:block">
                  ↔
                </span>
                <Select
                  aria-label={`Match for ${left.text || 'item'}`}
                  value={pairs[left.id] ?? ''}
                  disabled={disabled}
                  onChange={(e) => {
                    const next = { ...pairs };
                    if (e.target.value) next[left.id] = e.target.value;
                    else delete next[left.id];
                    onChange(Object.keys(next).length ? { kind: 'match', pairs: next } : undefined);
                  }}
                >
                  <option value="">Choose…</option>
                  {q.right.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.text || (r.image ? 'Image' : '')}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          ))}
        </div>
      );
    }

    case 'order': {
      const ids = value && value.kind === 'order' ? value.itemIds : q.items.map((i) => i.id);
      const byId = new Map(q.items.map((i) => [i.id, i]));
      const move = (index: number, delta: number) => {
        const next = [...ids];
        const target = index + delta;
        if (target < 0 || target >= next.length) return;
        [next[index], next[target]] = [next[target]!, next[index]!];
        onChange({ kind: 'order', itemIds: next });
      };
      return (
        <ol className="space-y-2" aria-label="Arrange in the correct order">
          {ids.map((id, index) => {
            const item = byId.get(id);
            if (!item) return null;
            return (
              <li key={id} className="flex items-center gap-3 rounded-lg border border-line bg-surface p-2.5 pl-3">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-ink text-xs font-semibold text-ink-foreground tabular">{index + 1}</span>
                {item.image && <img src={item.image} alt="" loading="lazy" className="size-10 shrink-0 rounded-md border border-line object-contain" />}
                <span className="min-w-0 flex-1 whitespace-pre-wrap text-[15px] leading-6 text-foreground">{item.text}</span>
                <span className="flex shrink-0 flex-col gap-0.5">
                  <button type="button" aria-label="Move up" disabled={disabled || index === 0} onClick={() => move(index, -1)} className="grid size-8 place-items-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-foreground disabled:opacity-30 [&_svg]:size-4">
                    <ArrowUp />
                  </button>
                  <button type="button" aria-label="Move down" disabled={disabled || index === ids.length - 1} onClick={() => move(index, 1)} className="grid size-8 place-items-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-foreground disabled:opacity-30 [&_svg]:size-4">
                    <ArrowDown />
                  </button>
                </span>
              </li>
            );
          })}
        </ol>
      );
    }

    case 'matrix': {
      const rows = value && value.kind === 'matrix' ? value.rows : {};
      return (
        <div className="-mx-1 overflow-x-auto px-1" role="table" aria-label="Choose one answer per row">
          <table className="w-full min-w-120 border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                <th scope="col" className="px-2 py-2 text-left text-xs font-semibold text-muted">
                  <span className="sr-only">Row</span>
                </th>
                {q.columns.map((c) => (
                  <th scope="col" key={c.id} className="px-2 py-2 text-center text-xs font-semibold text-muted">
                    {c.image && <img src={c.image} alt="" loading="lazy" className="mx-auto mb-1 max-h-14 rounded border border-line object-contain" />}
                    <span className="block max-w-32 whitespace-pre-wrap">{c.text}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {q.rows.map((row) => (
                <tr key={row.id} className={cn(invalid && !rows[row.id] && 'bg-danger-soft/40')}>
                  <th scope="row" className="max-w-56 border-t border-line px-2 py-3 text-left align-middle font-normal">
                    <span className="flex items-center gap-2">
                      {row.image && <img src={row.image} alt="" loading="lazy" className="size-10 shrink-0 rounded border border-line object-contain" />}
                      <span className="whitespace-pre-wrap text-[14px] leading-5 text-foreground">{row.text}</span>
                    </span>
                  </th>
                  {q.columns.map((c) => {
                    const active = rows[row.id] === c.id;
                    return (
                      <td key={c.id} className="border-t border-line px-2 py-3 text-center">
                        <button
                          type="button"
                          role="radio"
                          aria-checked={active}
                          aria-label={`${row.text}: ${c.text}`}
                          disabled={disabled}
                          onClick={() => onChange({ kind: 'matrix', rows: { ...rows, [row.id]: c.id } })}
                          className={cn(
                            'relative mx-auto grid size-7 place-items-center rounded-full border transition-colors duration-200 outline-none focus-visible:ring-2 focus-visible:ring-foreground disabled:opacity-60',
                            active ? 'border-ink bg-ink' : 'border-line-strong hover:border-muted',
                          )}
                        >
                          {active && <span className="size-2.5 rounded-full bg-ink-foreground" />}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    case 'hotspot': {
      const points = value && value.kind === 'hotspot' ? value.points : [];
      return (
        <div className="space-y-3">
          <HotspotCanvas src={q.image} points={points} maxPoints={q.spots} onChange={disabled ? undefined : (next) => onChange(next.length ? { kind: 'hotspot', points: next } : undefined)} />
          <p className={cn('text-xs font-medium', points.length >= q.spots ? 'text-success' : 'text-muted')}>
            {points.length >= q.spots ? 'All marks placed. Tap a marker to remove it.' : `Place ${q.spots - points.length} more on the image.`}
          </p>
        </div>
      );
    }

    case 'passage':
      return null;
  }
}

function CharCounter({ value, max }: { value: string; max: number }) {
  const left = max - value.length;
  return (
    <span className={cn('block text-right text-xs tabular', left < max * 0.1 ? 'text-warning' : 'text-muted')}>
      {value.length} / {max}
    </span>
  );
}

function BlankInput({
  index,
  value,
  onChange,
  disabled,
  invalid,
}: {
  index: number;
  value: string;
  onChange: (index: number, value: string) => void;
  disabled?: boolean;
  invalid?: boolean;
}) {
  return (
    <span className="inline-block align-baseline">
      <span className="inline-flex items-center gap-1">
        <span aria-hidden className="text-xs font-semibold text-muted">
          {index + 1}.
        </span>
        <input
          type="text"
          aria-label={`Blank ${index + 1}`}
          value={value}
          disabled={disabled}
          autoComplete="off"
          maxLength={500}
          onChange={(e) => onChange(index, e.target.value)}
          placeholder="…"
          className={cn(
            'mx-0.5 h-10 w-36 rounded-md border bg-surface px-3 text-center text-[15px] font-medium outline-none transition-[border-color,box-shadow] focus:ring-[3px]',
            invalid ? 'border-danger focus:border-danger focus:ring-danger/15' : 'border-line-strong focus:border-foreground focus:ring-foreground/10',
          )}
        />
      </span>
    </span>
  );
}
