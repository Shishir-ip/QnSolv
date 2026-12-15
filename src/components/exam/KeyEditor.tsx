import { useId, useState, type ReactNode } from 'react';
import { Check, Plus, X } from 'lucide-react';
import type { AnswerKey, HotspotPoint, Question } from '@shared/types';
import { LIMITS } from '@shared/constants';
import { createAnswerKey } from '@shared/questions';
import { cn } from '@/lib/cn';
import { Input, Select, Textarea, Field } from '../ui/Field';
import { Switch, Checkbox } from '../ui/Controls';
import { HotspotCanvas } from './HotspotCanvas';
import { LETTERS } from './parts';

export interface KeyEditorProps {
  question: Question;
  value: AnswerKey | undefined;
  onChange: (key: AnswerKey) => void;
  disabled?: boolean;
}

type ChoiceKey = Extract<AnswerKey, { kind: 'choice' }>;
type TextKey = Extract<AnswerKey, { kind: 'text' }>;
type NumericKey = Extract<AnswerKey, { kind: 'numeric' }>;
type MatchKey = Extract<AnswerKey, { kind: 'match' }>;
type MatrixKey = Extract<AnswerKey, { kind: 'matrix' }>;
type OrderKey = Extract<AnswerKey, { kind: 'order' }>;
type FillKey = Extract<AnswerKey, { kind: 'fill' }>;
type ManualKey = Extract<AnswerKey, { kind: 'manual' }>;
type HotspotKey = Extract<AnswerKey, { kind: 'hotspot' }>;

const pick = <K extends AnswerKey['kind']>(value: AnswerKey | undefined, kind: K): Extract<AnswerKey, { kind: K }> | null =>
  value && value.kind === kind ? (value as Extract<AnswerKey, { kind: K }>) : null;

/** A radio row that highlights the option the teacher marked as correct. */
function CorrectOption({ active, onClick, disabled, children }: { active: boolean; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'flex w-full items-center gap-3 rounded-lg border p-3 text-left outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-foreground disabled:opacity-60',
        active ? 'border-success bg-success-soft/60' : 'border-line bg-surface hover:border-line-strong hover:bg-surface-2/60',
      )}
    >
      {children}
      <span
        aria-hidden
        className={cn(
          'ml-auto grid size-6 shrink-0 place-items-center rounded-full border transition-colors',
          active ? 'border-success bg-success text-white' : 'border-line-strong text-transparent',
        )}
      >
        <Check className="size-3.5" strokeWidth={3} />
      </span>
    </button>
  );
}

/** Lets a teacher set the correct answer for any question type. */
export function KeyEditor({ question: q, value, onChange, disabled }: KeyEditorProps) {
  const id = useId();
  const [acceptedDraft, setAcceptedDraft] = useState('');

  const explanation = (
    <Field label="Explanation (optional)" htmlFor={`${id}-exp`} hint="Shown to students together with the correct answer.">
      <Textarea
        id={`${id}-exp`}
        value={value?.explanation ?? ''}
        maxLength={LIMITS.maxExplanationLength}
        disabled={disabled}
        rows={2}
        onChange={(e) => onChange({ ...(value ?? createAnswerKey(q.type)), explanation: e.target.value } as AnswerKey)}
        placeholder="Why is this the right answer?"
      />
    </Field>
  );

  switch (q.type) {
    case 'mcq':
    case 'multi': {
      const key: ChoiceKey = pick(value, 'choice') ?? { kind: 'choice', optionIds: [], explanation: '' };
      const set = (optionId: string) => {
        const next = q.type === 'mcq' ? [optionId] : key.optionIds.includes(optionId) ? key.optionIds.filter((x) => x !== optionId) : [...key.optionIds, optionId];
        onChange({ ...key, optionIds: next });
      };
      return (
        <div className="space-y-3">
          <p className="text-xs font-medium text-muted">
            {q.type === 'mcq' ? 'Tap the correct option.' : 'Tap every correct option.'}
          </p>
          <div role="radiogroup" aria-label="Correct answer" className="grid gap-2">
            {q.options.map((o, i) => (
              <CorrectOption key={o.id} active={key.optionIds.includes(o.id)} disabled={disabled} onClick={() => set(o.id)}>
                <span className="text-sm font-semibold text-muted">{LETTERS[i]}</span>
                {o.image && <img src={o.image} alt="" className="size-10 rounded border border-line object-contain" />}
                <span className="line-clamp-2 text-sm text-foreground">{o.text || 'Option'}</span>
              </CorrectOption>
            ))}
          </div>
          {explanation}
        </div>
      );
    }

    case 'boolean': {
      const key = pick(value, 'boolean') ?? { kind: 'boolean', value: true, explanation: '' };
      return (
        <div className="space-y-3">
          <p className="text-xs font-medium text-muted">Which one is correct?</p>
          <div role="radiogroup" aria-label="Correct answer" className="grid grid-cols-2 gap-2">
            <CorrectOption active={key.value === true} disabled={disabled} onClick={() => onChange({ ...key, value: true })}>
              <span className="text-sm font-medium text-foreground">{q.trueLabel}</span>
            </CorrectOption>
            <CorrectOption active={key.value === false} disabled={disabled} onClick={() => onChange({ ...key, value: false })}>
              <span className="text-sm font-medium text-foreground">{q.falseLabel}</span>
            </CorrectOption>
          </div>
          {explanation}
        </div>
      );
    }

    case 'short': {
      const key: TextKey = pick(value, 'text') ?? { kind: 'text', accepted: [], caseSensitive: false, modelAnswer: '', explanation: '' };
      const automatic = key.accepted.length > 0;
      const addAccepted = () => {
        const next = acceptedDraft.trim();
        if (!next || key.accepted.includes(next) || key.accepted.length >= LIMITS.maxAcceptedAnswers) return;
        onChange({ ...key, accepted: [...key.accepted, next] });
        setAcceptedDraft('');
      };
      return (
        <div className="space-y-4">
          <Switch
            checked={automatic}
            disabled={disabled}
            onChange={(on) => onChange({ ...key, accepted: on ? ['answer'] : [] })}
            label="Mark automatically"
            description="Students' answers are compared with the accepted answers below. Otherwise you mark each one by hand."
          />
          {automatic ? (
            <>
              <Field label="Accepted answers" htmlFor={`${id}-acc`} hint="Any one of these scores full marks. Add spelling variants.">
                <div className="flex gap-2">
                  <Input
                    id={`${id}-acc`}
                    value={acceptedDraft}
                    disabled={disabled}
                    maxLength={500}
                    onChange={(e) => setAcceptedDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addAccepted();
                      }
                    }}
                    placeholder="Type an answer and press Enter"
                  />
                  <button type="button" onClick={addAccepted} disabled={disabled || !acceptedDraft.trim()} className="grid size-10 shrink-0 place-items-center rounded-md bg-ink text-ink-foreground disabled:opacity-40 [&_svg]:size-4" aria-label="Add accepted answer">
                    <Plus />
                  </button>
                </div>
                {key.accepted.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {key.accepted.map((a) => (
                      <span key={a} className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 py-1 pr-1 pl-3 text-[13px] font-medium text-foreground">
                        {a}
                        <button type="button" aria-label={`Remove ${a}`} disabled={disabled} onClick={() => onChange({ ...key, accepted: key.accepted.filter((x) => x !== a) })} className="grid size-5 place-items-center rounded-full text-muted hover:text-danger [&_svg]:size-3">
                          <X />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </Field>
              <Checkbox checked={key.caseSensitive} disabled={disabled} onChange={(v) => onChange({ ...key, caseSensitive: v })} label="Match capitalisation exactly" />
            </>
          ) : (
            <Field label="Model answer (optional)" htmlFor={`${id}-model`} hint="Shown to you while marking.">
              <Textarea
                id={`${id}-model`}
                value={key.modelAnswer}
                disabled={disabled}
                maxLength={LIMITS.maxModelAnswerLength}
                rows={3}
                onChange={(e) => onChange({ ...key, modelAnswer: e.target.value })}
                placeholder="Describe what a full-mark answer should contain."
              />
            </Field>
          )}
          {explanation}
        </div>
      );
    }

    case 'long':
    case 'upload': {
      const key: ManualKey = pick(value, 'manual') ?? { kind: 'manual', modelAnswer: '', explanation: '' };
      return (
        <div className="space-y-4">
          <div className="rounded-lg border border-line bg-surface-2/60 px-3.5 py-3 text-[13px] leading-5 text-muted">
            This question is marked by hand. You'll see the student's work next to your model answer.
          </div>
          <Field label="Model answer / marking notes" htmlFor={`${id}-model`}>
            <Textarea id={`${id}-model`} value={key.modelAnswer} disabled={disabled} maxLength={LIMITS.maxModelAnswerLength} rows={4} onChange={(e) => onChange({ ...key, modelAnswer: e.target.value })} placeholder="What a full-mark answer looks like…" />
          </Field>
          {explanation}
        </div>
      );
    }

    case 'fill': {
      const key: FillKey = pick(value, 'fill') ?? { kind: 'fill', blanks: [], explanation: '' };
      const count = [...q.statement.matchAll(/_{3,}/g)].length;
      const setBlank = (index: number, raw: string) => {
        const blanks = Array.from({ length: count }, (_, i) => key.blanks[i] ?? []);
        blanks[index] = raw.split('|').map((s) => s.trim()).filter(Boolean);
        onChange({ ...key, blanks });
      };
      return (
        <div className="space-y-4">
          {Array.from({ length: count }, (_, i) => (
            <Field key={i} label={`Accepted answers for blank ${i + 1}`} htmlFor={`${id}-b${i}`} hint={i === 0 ? 'Separate alternatives with |  e.g.  Paris|paris' : undefined}>
              <Input
                id={`${id}-b${i}`}
                disabled={disabled}
                value={(key.blanks[i] ?? []).join(' | ')}
                onChange={(e) => setBlank(i, e.target.value)}
                placeholder="answer | alternative"
              />
            </Field>
          ))}
          {explanation}
        </div>
      );
    }

    case 'numeric': {
      const key: NumericKey = pick(value, 'numeric') ?? { kind: 'numeric', value: 0, tolerance: 0, explanation: '' };
      return (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Correct value" htmlFor={`${id}-val`}>
              <Input id={`${id}-val`} type="number" step="any" inputMode="decimal" disabled={disabled} value={Number.isFinite(key.value) ? key.value : 0} onChange={(e) => onChange({ ...key, value: Number(e.target.value) })} />
            </Field>
            <Field label="Tolerance (±)" htmlFor={`${id}-tol`} hint="Accept answers within this distance.">
              <Input id={`${id}-tol`} type="number" step="any" inputMode="decimal" min={0} disabled={disabled} value={key.tolerance} onChange={(e) => onChange({ ...key, tolerance: Math.max(0, Number(e.target.value)) })} />
            </Field>
          </div>
          {q.unit && <p className="text-xs text-muted">Unit shown next to the answer box: {q.unit}</p>}
          {explanation}
        </div>
      );
    }

    case 'match': {
      const key: MatchKey = pick(value, 'match') ?? { kind: 'match', pairs: {}, explanation: '' };
      return (
        <div className="space-y-3">
          <p className="text-xs font-medium text-muted">Choose what each left item matches with.</p>
          {q.left.map((left) => (
            <div key={left.id} className="flex items-center gap-3 rounded-lg border border-line p-3">
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{left.text || 'Item'}</span>
              <div className="w-48 shrink-0">
                <Select aria-label={`Correct match for ${left.text}`} disabled={disabled} value={key.pairs[left.id] ?? ''} onChange={(e) => onChange({ ...key, pairs: { ...key.pairs, [left.id]: e.target.value } })}>
                  <option value="">Choose…</option>
                  {q.right.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.text || 'Item'}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          ))}
          {explanation}
        </div>
      );
    }

    case 'order': {
      const key: OrderKey = pick(value, 'order') ?? { kind: 'order', itemIds: [], partial: false, explanation: '' };
      const upToDate = key.itemIds.length === q.items.length && key.itemIds.every((x, i) => x === q.items[i]?.id);
      return (
        <div className="space-y-4">
          <p className="text-xs font-medium text-muted">Arrange the items above in the correct order, then confirm.</p>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChange({ ...key, itemIds: q.items.map((i) => i.id) })}
              className={cn(
                'inline-flex h-9 items-center gap-2 rounded-md border px-3 text-[13px] font-medium transition-colors disabled:opacity-60 [&_svg]:size-4',
                upToDate ? 'border-success bg-success-soft text-success' : 'border-line bg-surface text-foreground hover:bg-surface-2',
              )}
            >
              <Check strokeWidth={2.5} /> {upToDate ? 'Saved as correct order' : 'Use this order as the answer'}
            </button>
            <Switch checked={key.partial} disabled={disabled} onChange={(v) => onChange({ ...key, partial: v })} label="Partial credit" description="Award marks for each item in the right position." />
          </div>
          {key.itemIds.length === q.items.length && (
            <ol className="space-y-1 rounded-lg border border-line bg-surface-2/60 p-3 text-sm">
              {key.itemIds.map((itemId, i) => (
                <li key={itemId} className="flex gap-2">
                  <span className="w-4 font-semibold text-muted tabular">{i + 1}</span>
                  <span className="text-foreground">{q.items.find((it) => it.id === itemId)?.text}</span>
                </li>
              ))}
            </ol>
          )}
          {explanation}
        </div>
      );
    }

    case 'matrix': {
      const key: MatrixKey = pick(value, 'matrix') ?? { kind: 'matrix', rows: {}, explanation: '' };
      return (
        <div className="space-y-3">
          <p className="text-xs font-medium text-muted">Choose the correct column for each row.</p>
          {q.rows.map((row) => (
            <div key={row.id} className="flex items-center gap-3 rounded-lg border border-line p-3">
              <span className="line-clamp-2 min-w-0 flex-1 text-sm font-medium text-foreground">{row.text || 'Row'}</span>
              <div className="w-48 shrink-0">
                <Select aria-label={`Correct column for ${row.text}`} disabled={disabled} value={key.rows[row.id] ?? ''} onChange={(e) => onChange({ ...key, rows: { ...key.rows, [row.id]: e.target.value } })}>
                  <option value="">Choose…</option>
                  {q.columns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.text || 'Column'}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          ))}
          {explanation}
        </div>
      );
    }

    case 'hotspot': {
      const key: HotspotKey = pick(value, 'hotspot') ?? { kind: 'hotspot', points: [], manual: true, explanation: '' };
      const radius = key.points[0]?.r ?? 0.05;
      const setPoints = (points: HotspotPoint[]) => onChange({ ...key, points });
      return (
        <div className="space-y-4">
          {!q.image ? (
            <p className="rounded-lg border border-warning/40 bg-warning-soft px-3.5 py-3 text-[13px] text-warning">Add an image to the question first.</p>
          ) : (
            <>
              <Switch
                checked={key.manual}
                disabled={disabled}
                onChange={(manual) => onChange({ ...key, manual, points: manual ? [] : key.points })}
                label="Mark by hand"
                description="Otherwise answers are marked automatically against the zones you tap below."
              />
              {!key.manual && (
                <>
                  <p className="text-xs font-medium text-muted">Tap the image to mark each accepted zone ({key.points.length}/{q.spots}). Tap a marker to remove it.</p>
                  <HotspotCanvas
                    src={q.image}
                    points={key.points}
                    radius={radius}
                    maxPoints={q.spots}
                    onChange={(points) => setPoints(points.map((p) => ({ x: p.x, y: p.y, r: radius })))}
                  />
                  <Field label={`Accepted radius (${Math.round(radius * 100)}% of image width)`} htmlFor={`${id}-r`}>
                    <input id={`${id}-r`} type="range" min={0.02} max={0.2} step={0.005} value={radius} disabled={disabled} onChange={(e) => onChange({ ...key, points: key.points.map((p) => ({ ...p, r: Number(e.target.value) })) })} className="w-full accent-foreground" />
                  </Field>
                </>
              )}
            </>
          )}
          {explanation}
        </div>
      );
    }

    case 'passage':
      return null;
  }
}
