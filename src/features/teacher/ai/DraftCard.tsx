import { Trash2 } from 'lucide-react';
import type { AiDraft } from '@shared/api-contract';
import { QUESTION_TYPE_MAP } from '@shared/questions';
import { LIMITS } from '@shared/constants';
import { Badge } from '@/components/ui/Badge';
import { IconButton } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Field, Input, Select, Textarea } from '@/components/ui/Field';

export interface DraftCardProps {
  draft: AiDraft;
  onChange: (next: AiDraft) => void;
  onDelete: () => void;
}

/** One generated question, editable inline before it goes into an exam. */
export function DraftCard({ draft, onChange, onDelete }: DraftCardProps) {
  const q = draft.question;
  const key = draft.key;

  const setMarks = (value: string) => {
    const n = Number(value);
    if (Number.isFinite(n) && n >= 0) onChange({ ...draft, question: { ...q, marks: Math.min(n, LIMITS.maxMarks) } });
  };

  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Badge tone="info">{QUESTION_TYPE_MAP[q.type].label}</Badge>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs font-medium text-muted">
            Marks
            <Input
              type="number"
              min={0}
              max={LIMITS.maxMarks}
              step={0.5}
              value={q.marks}
              onChange={(e) => setMarks(e.target.value)}
              aria-label="Marks"
              className="h-8 w-20 text-sm"
            />
          </label>
          <IconButton variant="danger-ghost" size="icon-sm" aria-label="Delete draft" onClick={onDelete}>
            <Trash2 aria-hidden />
          </IconButton>
        </div>
      </div>

      <Textarea
        rows={2}
        value={q.statement}
        onChange={(e) => onChange({ ...draft, question: { ...q, statement: e.target.value } })}
        aria-label="Question text"
        className="min-h-16 text-sm"
      />

      {(q.type === 'mcq' || q.type === 'multi') && key.kind === 'choice' && (
        <div className="space-y-2">
          {q.options.map((o, i) => (
            <div key={o.id} className="flex items-center gap-2">
              <input
                type={q.type === 'mcq' ? 'radio' : 'checkbox'}
                name={`correct-${q.id}`}
                checked={key.optionIds.includes(o.id)}
                aria-label={`Mark option ${i + 1} correct`}
                className="size-4 shrink-0 accent-[var(--color-ink)]"
                onChange={() => {
                  const ids =
                    q.type === 'mcq'
                      ? [o.id]
                      : key.optionIds.includes(o.id)
                        ? key.optionIds.filter((x) => x !== o.id)
                        : [...key.optionIds, o.id];
                  onChange({ ...draft, key: { ...key, optionIds: ids } });
                }}
              />
              <Input
                value={o.text}
                aria-label={`Option ${i + 1}`}
                onChange={(e) =>
                  onChange({ ...draft, question: { ...q, options: q.options.map((x) => (x.id === o.id ? { ...x, text: e.target.value } : x)) } })
                }
                className="h-9 text-sm"
              />
            </div>
          ))}
          <p className="text-xs text-muted">{q.type === 'mcq' ? 'Select the correct option.' : 'Tick every correct option.'}</p>
        </div>
      )}

      {q.type === 'boolean' && key.kind === 'boolean' && (
        <Field label="Correct answer" htmlFor={`bool-${q.id}`} className="max-w-48">
          <Select id={`bool-${q.id}`} value={key.value ? 'true' : 'false'} onChange={(e) => onChange({ ...draft, key: { ...key, value: e.target.value === 'true' } })}>
            <option value="true">{q.trueLabel}</option>
            <option value="false">{q.falseLabel}</option>
          </Select>
        </Field>
      )}

      {q.type === 'short' && key.kind === 'text' && (
        <Field label="Accepted answers (comma separated)" htmlFor={`accepted-${q.id}`} hint="Leave empty to mark by hand.">
          <Input
            id={`accepted-${q.id}`}
            value={key.accepted.join(', ')}
            onChange={(e) => onChange({ ...draft, key: { ...key, accepted: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) } })}
            className="h-9 text-sm"
          />
        </Field>
      )}

      {q.type === 'long' && key.kind === 'manual' && (
        <Field label="Model answer" htmlFor={`model-${q.id}`}>
          <Textarea id={`model-${q.id}`} rows={3} value={key.modelAnswer} onChange={(e) => onChange({ ...draft, key: { ...key, modelAnswer: e.target.value } })} className="text-sm" />
        </Field>
      )}

      {q.type === 'numeric' && key.kind === 'numeric' && (
        <Field label="Correct value" htmlFor={`num-${q.id}`} className="max-w-48">
          <Input id={`num-${q.id}`} type="number" value={key.value} onChange={(e) => onChange({ ...draft, key: { ...key, value: Number(e.target.value) || 0 } })} className="h-9 text-sm" />
        </Field>
      )}

      {q.type === 'fill' && key.kind === 'fill' && (
        <div className="space-y-2">
          {key.blanks.map((accepted, i) => (
            <Field key={i} label={`Blank ${i + 1} — accepted answers (comma separated)`} htmlFor={`blank-${q.id}-${i}`}>
              <Input
                id={`blank-${q.id}-${i}`}
                value={accepted.join(', ')}
                onChange={(e) =>
                  onChange({ ...draft, key: { ...key, blanks: key.blanks.map((b, j) => (j === i ? e.target.value.split(',').map((s) => s.trim()).filter(Boolean) : b)) } })
                }
                className="h-9 text-sm"
              />
            </Field>
          ))}
        </div>
      )}

      {key.explanation && <p className="text-xs leading-5 text-muted">Explanation: {key.explanation}</p>}
    </Card>
  );
}