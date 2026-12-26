import { useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  CheckCircle2,
  Copy,
  Image as ImageIcon,
  Plus,
  Trash2,
} from 'lucide-react';
import type { AnswerKey, ListItem, PassageQuestion, Question, QuestionOption, QuestionType } from '@shared/types';
import { LIMITS } from '@shared/constants';
import { countBlanks, createAnswerKey, hasCompleteKey, isQuestionComplete, QUESTION_TYPE_MAP, QUESTION_TYPES } from '@shared/questions';
import { newOptionId } from '@shared/ids';
import { Button, IconButton } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Field, Input, Select, Textarea } from '@/components/ui/Field';
import { Switch } from '@/components/ui/Controls';
import { ImageUploader, MultiImageUploader } from '@/components/ui/ImageInput';
import { KeyEditor, typeLabel } from '@/components/exam';
import { NumberInput } from '../lib/ui';
import { QuestionMediaInput } from './QuestionMediaInput';

const CHILD_TYPES = QUESTION_TYPES.filter((t) => t.type !== 'passage');

interface QuestionEditorProps {
  question: Question;
  index: number;
  total: number;
  nested?: boolean;
  answerKey?: AnswerKey;
  childQuestions?: Question[];
  keys: Record<string, AnswerKey>;
  defaultNegative: number;
  disabled?: boolean;
  /** Survey mode: no marks or answer key needed. */
  hideKey?: boolean;
  onChange: (next: Question) => void;
  onKeyChange: (questionId: string, key: AnswerKey) => void;
  onMove: (delta: -1 | 1) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onSaveToBank?: () => void;
  onAddChild?: (passageId: string, type: QuestionType) => void;
  onChangeChild?: (child: Question) => void;
  onDeleteChild?: (childId: string) => void;
  onMoveChild?: (passageId: string, childIndex: number, delta: -1 | 1) => void;
}

export function QuestionEditor({
  question: q,
  index,
  total,
  nested = false,
  answerKey,
  childQuestions = [],
  keys,
  defaultNegative,
  disabled,
  hideKey = false,
  onChange,
  onKeyChange,
  onMove,
  onDuplicate,
  onDelete,
  onSaveToBank,
  onAddChild,
  onChangeChild,
  onDeleteChild,
  onMoveChild,
}: QuestionEditorProps) {
  const [addChildType, setAddChildType] = useState<QuestionType>('mcq');
  const keyReady = (x: Question, k?: AnswerKey) => hideKey || hasCompleteKey(x, k ?? createAnswerKey(x.type));
  const complete = isQuestionComplete(q) && (q.type === 'passage'
    ? childQuestions.length > 0 && childQuestions.every((c) => isQuestionComplete(c) && keyReady(c, keys[c.id]))
    : keyReady(q, answerKey));

  const updateOption = (optIndex: number, patch: Partial<QuestionOption>) => {
    if (q.type !== 'mcq' && q.type !== 'multi') return;
    const options = q.options.map((o, i) => (i === optIndex ? { ...o, ...patch } : o));
    onChange({ ...q, options });
  };

  const addOption = () => {
    if (q.type !== 'mcq' && q.type !== 'multi') return;
    if (q.options.length >= LIMITS.maxOptions) return;
    onChange({ ...q, options: [...q.options, { id: newOptionId(), text: '', image: null }] });
  };

  const removeOption = (id: string) => {
    if (q.type !== 'mcq' && q.type !== 'multi') return;
    if (q.options.length <= LIMITS.minOptions) return;
    const options = q.options.filter((o) => o.id !== id);
    onChange({ ...q, options });
    const key = keys[q.id];
    if (key?.kind === 'choice' && key.optionIds.includes(id)) {
      const nextIds = key.optionIds.filter((x) => x !== id);
      onKeyChange(q.id, { ...key, optionIds: nextIds.length > 0 ? nextIds : options[0] ? [options[0].id] : [] });
    }
  };

  const updateListItem = (field: 'left' | 'right' | 'items' | 'rows' | 'columns', id: string, patch: Partial<ListItem>) => {
    if (q.type === 'match' && (field === 'left' || field === 'right')) {
      onChange({ ...q, [field]: q[field].map((it) => (it.id === id ? { ...it, ...patch } : it)) });
    } else if (q.type === 'order' && field === 'items') {
      onChange({ ...q, items: q.items.map((it) => (it.id === id ? { ...it, ...patch } : it)) });
    } else if (q.type === 'matrix' && (field === 'rows' || field === 'columns')) {
      onChange({ ...q, [field]: q[field].map((it) => (it.id === id ? { ...it, ...patch } : it)) });
    }
  };

  const blanks = q.type === 'fill' ? countBlanks(q.statement) : 0;

  return (
    <Card id={nested ? undefined : `q-${q.id}`} className={nested ? 'border-0 bg-transparent shadow-none' : 'overflow-hidden'}>
      {/* Header */}
      {!nested && (
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-2/60 px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex h-7 min-w-7 items-center justify-center rounded-md bg-ink px-2 text-xs font-semibold text-ink-foreground">
            {index + 1}
          </span>
          <Badge>{typeLabel(q)}</Badge>
          {complete ? (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-success">
              <CheckCircle2 className="size-3.5" aria-hidden /> Ready
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-warning">
              <AlertCircle className="size-3.5" aria-hidden /> Incomplete
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          {onSaveToBank && q.type !== 'passage' && (
            <Button variant="ghost" size="sm" disabled={disabled} onClick={onSaveToBank} title="Save to Question Bank">
              <BookmarkPlus aria-hidden /> <span className="hidden sm:inline">Bank</span>
            </Button>
          )}
          <IconButton variant="ghost" size="icon-sm" aria-label="Move up" disabled={disabled || index === 0} onClick={() => onMove(-1)}>
            <ArrowUp aria-hidden />
          </IconButton>
          <IconButton variant="ghost" size="icon-sm" aria-label="Move down" disabled={disabled || index === total - 1} onClick={() => onMove(1)}>
            <ArrowDown aria-hidden />
          </IconButton>
          <IconButton variant="ghost" size="icon-sm" aria-label="Duplicate question" disabled={disabled} onClick={onDuplicate}>
            <Copy aria-hidden />
          </IconButton>
          <IconButton variant="danger-ghost" size="icon-sm" aria-label="Delete question" disabled={disabled} onClick={onDelete}>
            <Trash2 aria-hidden />
          </IconButton>
        </div>
      </div>
      )}

      <div className="space-y-5 p-4 sm:p-5">
        {/* Statement + Marks row */}
        <div className={hideKey ? 'grid gap-4' : 'grid gap-4 lg:grid-cols-[minmax(0,1fr)_200px]'}>
          <Field
            label={q.type === 'fill' ? 'Statement (use ___ for each blank)' : 'Question statement'}
            hint={q.type === 'fill' ? `${blanks} ${blanks === 1 ? 'blank' : 'blanks'} detected. Supports **bold**, *italic*, \`code\`.` : 'Supports **bold**, *italic*, `code` and line breaks.'}
            required
          >
            <Textarea
              rows={3}
              value={q.statement}
              disabled={disabled}
              onChange={(e) => onChange({ ...q, statement: e.target.value })}
              placeholder={q.type === 'fill' ? 'The capital of Bangladesh is ___.' : 'Write your question here…'}
            />
          </Field>

          {!hideKey && (
          <div className="space-y-3">
            <Field label="Marks" required>
              <NumberInput
                min={0}
                max={LIMITS.maxMarks}
                step={0.5}
                value={q.type === 'passage' ? childQuestions.reduce((s, c) => s + c.marks, 0) : q.marks}
                disabled={disabled || q.type === 'passage'}
                onValue={(marks) => onChange({ ...q, marks })}
              />
            </Field>
            {q.type !== 'passage' && (
              <Field label="Negative marks" hint="Blank = exam default, 0 = none">
                <Input
                  type="number"
                  min={0}
                  max={LIMITS.maxMarks}
                  step={0.25}
                  disabled={disabled}
                  value={q.negativeMarks === null ? '' : String(q.negativeMarks)}
                  placeholder={defaultNegative ? `Default (${defaultNegative})` : 'None (0)'}
                  onChange={(e) => {
                    const raw = e.target.value.trim();
                    onChange({ ...q, negativeMarks: raw === '' ? null : Math.max(0, Number(raw) || 0) });
                  }}
                />
              </Field>
            )}
          </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Switch checked={q.required} disabled={disabled} onChange={(required) => onChange({ ...q, required })} label="Required question" />
        </div>

        {/* Question images (non-hotspot, non-upload) */}
        {q.type !== 'hotspot' && q.type !== 'upload' && (
          <MultiImageUploader
            value={q.images}
            onChange={(images) => onChange({ ...q, images })}
            purpose="question"
            max={LIMITS.maxImagesPerQuestion}
            disabled={disabled}
            label="Question images (optional)"
          />
        )}

        {/* Audio / video clips — every question type */}
        <QuestionMediaInput
          value={q.media ?? []}
          onChange={(media) => onChange({ ...q, media })}
          disabled={disabled}
        />

        {/* ───── Type-specific editors ───── */}
        {(q.type === 'mcq' || q.type === 'multi') && (
          <div className="space-y-3 rounded-xl border border-line bg-surface-2/30 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted">Options</h4>
              <div className="flex flex-wrap items-center gap-3">
                {q.type === 'mcq' && (
                  <label className="flex items-center gap-1.5 text-xs text-muted">
                    Style
                    <Select
                      className="h-8 w-auto py-0 text-xs"
                      value={q.display}
                      disabled={disabled}
                      onChange={(e) => onChange({ ...q, display: e.target.value as 'list' | 'dropdown' })}
                    >
                      <option value="list">List</option>
                      <option value="dropdown">Dropdown</option>
                    </Select>
                  </label>
                )}
                <label className="flex items-center gap-1.5 text-xs text-muted">
                  Columns
                  <Select
                    className="h-8 w-auto py-0 text-xs"
                    value={q.columns}
                    disabled={disabled}
                    onChange={(e) => onChange({ ...q, columns: Number(e.target.value) as 1 | 2 })}
                  >
                    <option value={1}>1 column</option>
                    <option value={2}>2 columns</option>
                  </Select>
                </label>
                {q.type === 'multi' && (
                  <label className="flex items-center gap-1.5 text-xs text-muted">
                    Scoring
                    <Select
                      className="h-8 w-auto py-0 text-xs"
                      value={q.scoring}
                      disabled={disabled}
                      onChange={(e) => onChange({ ...q, scoring: e.target.value as 'all' | 'partial' | 'partialNoPenalty' })}
                    >
                      <option value="all">All or nothing</option>
                      <option value="partial">Partial (with penalty)</option>
                      <option value="partialNoPenalty">Partial (no penalty)</option>
                    </Select>
                  </label>
                )}
              </div>
            </div>

            <div className="space-y-2.5">
              {q.options.map((opt, oi) => (
                <div key={opt.id} className="rounded-lg border border-line bg-surface p-3">
                  <div className="flex items-center gap-2">
                    <span className="grid size-6 shrink-0 place-items-center rounded-full border border-line-strong text-xs font-semibold text-muted">
                      {String.fromCharCode(65 + oi)}
                    </span>
                    <Input
                      value={opt.text}
                      disabled={disabled}
                      onChange={(e) => updateOption(oi, { text: e.target.value })}
                      placeholder={`Option ${oi + 1}`}
                      className="flex-1"
                    />
                    <IconButton
                      variant="danger-ghost"
                      size="icon-sm"
                      aria-label="Remove option"
                      disabled={disabled || q.options.length <= LIMITS.minOptions}
                      onClick={() => removeOption(opt.id)}
                    >
                      <Trash2 aria-hidden />
                    </IconButton>
                  </div>
                  <div className="mt-2.5 pl-8">
                    <ImageUploader
                      value={opt.image}
                      onChange={(image) => updateOption(oi, { image })}
                      purpose="question"
                      compact
                      galleryOnly
                      disabled={disabled}
                      label="Option image"
                    />
                  </div>
                </div>
              ))}
            </div>

            {q.options.length < LIMITS.maxOptions && (
              <Button variant="secondary" size="sm" disabled={disabled} onClick={addOption}>
                <Plus aria-hidden /> Add option
              </Button>
            )}
          </div>
        )}

        {q.type === 'boolean' && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="True label">
              <Input value={q.trueLabel} disabled={disabled} onChange={(e) => onChange({ ...q, trueLabel: e.target.value })} />
            </Field>
            <Field label="False label">
              <Input value={q.falseLabel} disabled={disabled} onChange={(e) => onChange({ ...q, falseLabel: e.target.value })} />
            </Field>
          </div>
        )}

        {q.type === 'short' && (
          <div className="space-y-3 rounded-xl border border-line p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Max characters">
                <NumberInput min={10} max={1000} value={q.maxChars} disabled={disabled} onValue={(maxChars) => onChange({ ...q, maxChars })} />
              </Field>
              <Field label="Input lines">
                <Select value={q.lines} disabled={disabled} onChange={(e) => onChange({ ...q, lines: Number(e.target.value) as 1 | 2 | 3 })}>
                  <option value={1}>Single line</option>
                  <option value={2}>2 lines</option>
                  <option value={3}>3 lines</option>
                </Select>
              </Field>
            </div>
            <Switch checked={q.allowImages !== false} disabled={disabled} onChange={(allowImages) => onChange({ ...q, allowImages })} label="Allow students to attach photos / images" />
            {q.allowImages !== false && (
              <Field label="Max images allowed">
                <NumberInput min={1} max={LIMITS.maxUploadImagesAnswer} value={q.maxImages ?? 4} disabled={disabled} onValue={(maxImages) => onChange({ ...q, maxImages })} />
              </Field>
            )}
          </div>
        )}

        {q.type === 'fill' && (
          <div className="space-y-3 rounded-xl border border-line p-4">
            <Switch checked={q.allowImages !== false} disabled={disabled} onChange={(allowImages) => onChange({ ...q, allowImages })} label="Allow students to attach photos / images" />
            {q.allowImages !== false && (
              <Field label="Max images allowed">
                <NumberInput min={1} max={LIMITS.maxUploadImagesAnswer} value={q.maxImages ?? 4} disabled={disabled} onValue={(maxImages) => onChange({ ...q, maxImages })} />
              </Field>
            )}
          </div>
        )}

        {q.type === 'long' && (
          <div className="space-y-3 rounded-xl border border-line p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Max characters">
                <NumberInput min={50} max={LIMITS.maxAnswerTextLength} value={q.maxChars} disabled={disabled} onValue={(maxChars) => onChange({ ...q, maxChars })} />
              </Field>
              <Field label="Minimum words (0 = none)">
                <NumberInput min={0} max={5000} value={q.minWords} disabled={disabled} onValue={(minWords) => onChange({ ...q, minWords })} />
              </Field>
            </div>
            <Switch checked={q.allowImages} disabled={disabled} onChange={(allowImages) => onChange({ ...q, allowImages })} label="Allow students to attach photos / images" />
            {q.allowImages && (
              <Field label="Max images allowed">
                <NumberInput min={1} max={LIMITS.maxUploadImagesAnswer} value={q.maxImages} disabled={disabled} onValue={(maxImages) => onChange({ ...q, maxImages })} />
              </Field>
            )}
          </div>
        )}

        {q.type === 'upload' && (
          <Field label="Max images student can upload (camera or gallery)">
            <NumberInput min={1} max={LIMITS.maxUploadImagesAnswer} value={q.maxImages} disabled={disabled} onValue={(maxImages) => onChange({ ...q, maxImages })} />
          </Field>
        )}

        {q.type === 'numeric' && (
          <div className="space-y-3 rounded-xl border border-line p-4">
            <Field label="Unit (optional)" hint="Shown next to the number box, e.g. m/s, kg, %">
              <Input value={q.unit} disabled={disabled} onChange={(e) => onChange({ ...q, unit: e.target.value })} placeholder="e.g. cm, %, km/h" />
            </Field>
            <Switch checked={q.allowImages !== false} disabled={disabled} onChange={(allowImages) => onChange({ ...q, allowImages })} label="Allow students to attach photos / images" />
            {q.allowImages !== false && (
              <Field label="Max images allowed">
                <NumberInput min={1} max={LIMITS.maxUploadImagesAnswer} value={q.maxImages ?? 4} disabled={disabled} onValue={(maxImages) => onChange({ ...q, maxImages })} />
              </Field>
            )}
          </div>
        )}

        {q.type === 'match' && (
          <div className="grid gap-4 md:grid-cols-2">
            {(['left', 'right'] as const).map((side) => (
              <div key={side} className="space-y-2 rounded-xl border border-line p-3.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-muted">{side === 'left' ? 'Left column (prompts)' : 'Right column (matches)'}</h4>
                  {q[side].length < LIMITS.maxMatchPairs && (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={disabled}
                      onClick={() => onChange({ ...q, [side]: [...q[side], { id: newOptionId(), text: '', image: null }] })}
                    >
                      <Plus aria-hidden /> Add
                    </Button>
                  )}
                </div>
                {q[side].map((item, idx) => (
                  <div key={item.id} className="space-y-2 rounded-lg border border-line bg-surface-2/40 p-2.5">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-muted">{idx + 1}.</span>
                      <Input
                        value={item.text}
                        disabled={disabled}
                        onChange={(e) => updateListItem(side, item.id, { text: e.target.value })}
                        placeholder={`${side === 'left' ? 'Prompt' : 'Match'} ${idx + 1}`}
                      />
                      {q[side].length > 2 && (
                        <IconButton
                          variant="danger-ghost"
                          size="icon-sm"
                          aria-label="Remove item"
                          disabled={disabled}
                          onClick={() => onChange({ ...q, [side]: q[side].filter((x) => x.id !== item.id) })}
                        >
                          <Trash2 aria-hidden />
                        </IconButton>
                      )}
                    </div>
                    <ImageUploader
                      value={item.image}
                      onChange={(image) => updateListItem(side, item.id, { image })}
                      purpose="question"
                      compact
                      galleryOnly
                      disabled={disabled}
                      label="Image"
                    />
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}

        {q.type === 'order' && (
          <div className="space-y-2.5 rounded-xl border border-line p-4">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted">Items (enter in the correct order)</h4>
              {q.items.length < LIMITS.maxMatchPairs && (
                <Button variant="secondary" size="sm" disabled={disabled} onClick={() => onChange({ ...q, items: [...q.items, { id: newOptionId(), text: '', image: null }] })}>
                  <Plus aria-hidden /> Add item
                </Button>
              )}
            </div>
            {q.items.map((item, idx) => (
              <div key={item.id} className="space-y-2 rounded-lg border border-line bg-surface-2/40 p-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-muted">{idx + 1}.</span>
                  <Input value={item.text} disabled={disabled} onChange={(e) => updateListItem('items', item.id, { text: e.target.value })} placeholder={`Step ${idx + 1}`} />
                  {q.items.length > 2 && (
                    <IconButton variant="danger-ghost" size="icon-sm" aria-label="Remove item" disabled={disabled} onClick={() => onChange({ ...q, items: q.items.filter((x) => x.id !== item.id) })}>
                      <Trash2 aria-hidden />
                    </IconButton>
                  )}
                </div>
                <ImageUploader value={item.image} onChange={(image) => updateListItem('items', item.id, { image })} purpose="question" compact galleryOnly disabled={disabled} label="Image" />
              </div>
            ))}
          </div>
        )}

        {q.type === 'matrix' && (
          <div className="grid gap-4 md:grid-cols-2">
            {(['rows', 'columns'] as const).map((field) => (
              <div key={field} className="space-y-2 rounded-xl border border-line p-3.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-muted">{field === 'rows' ? 'Rows (statements)' : 'Columns (choices)'}</h4>
                  {q[field].length < (field === 'rows' ? LIMITS.maxMatrixRows : LIMITS.maxMatrixColumns) && (
                    <Button variant="ghost" size="sm" disabled={disabled} onClick={() => onChange({ ...q, [field]: [...q[field], { id: newOptionId(), text: '', image: null }] })}>
                      <Plus aria-hidden /> Add
                    </Button>
                  )}
                </div>
                {q[field].map((item, idx) => (
                  <div key={item.id} className="flex items-center gap-2">
                    <Input value={item.text} disabled={disabled} onChange={(e) => updateListItem(field, item.id, { text: e.target.value })} placeholder={`${field === 'rows' ? 'Row' : 'Column'} ${idx + 1}`} />
                    {q[field].length > 2 && (
                      <IconButton variant="danger-ghost" size="icon-sm" aria-label="Remove" disabled={disabled} onClick={() => onChange({ ...q, [field]: q[field].filter((x) => x.id !== item.id) })}>
                        <Trash2 aria-hidden />
                      </IconButton>
                    )}
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}

        {q.type === 'hotspot' && (
          <div className="space-y-3 rounded-xl border border-line p-4">
            <ImageUploader value={q.image || null} onChange={(image) => onChange({ ...q, image: image ?? '' })} purpose="question" disabled={disabled} label="Diagram image" hint="Students tap on this image; you mark the accepted region(s) below." />
            <Field label="Number of pins student places">
              <NumberInput min={1} max={LIMITS.maxHotspotSpots} value={q.spots} disabled={disabled} onValue={(spots) => onChange({ ...q, spots })} />
            </Field>
          </div>
        )}

        {q.type === 'passage' && (
          <div className="space-y-4 rounded-xl border border-line bg-surface-2/30 p-4">
            <Field label="Passage text" required>
              <Textarea
                rows={6}
                value={(q as PassageQuestion).passage}
                disabled={disabled}
                onChange={(e) => onChange({ ...q, passage: e.target.value })}
                placeholder="Paste the reading passage, case study, or numbered parent scenario here…"
              />
            </Field>
            <MultiImageUploader
              value={q.passageImages}
              onChange={(passageImages) => onChange({ ...q, passageImages })}
              purpose="question"
              max={LIMITS.maxImagesPerQuestion}
              disabled={disabled}
              label="Passage images (optional)"
            />

            {/* Sub-questions */}
            <div className="space-y-3 border-t border-line pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-foreground">
                  Sub-questions ({childQuestions.length})
                </h4>
                <div className="flex items-center gap-2">
                  <Select className="h-9 w-auto py-0 text-xs" value={addChildType} disabled={disabled} onChange={(e) => setAddChildType(e.target.value as QuestionType)}>
                    {CHILD_TYPES.map((t) => (
                      <option key={t.type} value={t.type}>{t.label}</option>
                    ))}
                  </Select>
                  <Button variant="secondary" size="sm" disabled={disabled} onClick={() => onAddChild?.(q.id, addChildType)}>
                    <Plus aria-hidden /> Add sub-question
                  </Button>
                </div>
              </div>

              {childQuestions.length === 0 ? (
                <p className="rounded-lg border border-dashed border-line-strong p-4 text-center text-xs text-muted">
                  Add numbered sub-questions (e.g. {index + 1}.1, {index + 1}.2) under this passage.
                </p>
              ) : (
                <div className="space-y-3">
                  {childQuestions.map((child, ci) => (
                    <div key={child.id} className="rounded-xl border border-line bg-surface p-3">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-foreground">
                          Sub-question {index + 1}.{ci + 1} · {QUESTION_TYPE_MAP[child.type]?.label}
                        </span>
                        <div className="flex items-center gap-1">
                          <IconButton variant="ghost" size="icon-sm" aria-label="Move sub-question up" disabled={disabled || ci === 0} onClick={() => onMoveChild?.(q.id, ci, -1)}>
                            <ArrowUp aria-hidden />
                          </IconButton>
                          <IconButton variant="ghost" size="icon-sm" aria-label="Move sub-question down" disabled={disabled || ci === childQuestions.length - 1} onClick={() => onMoveChild?.(q.id, ci, 1)}>
                            <ArrowDown aria-hidden />
                          </IconButton>
                          <IconButton variant="danger-ghost" size="icon-sm" aria-label="Delete sub-question" disabled={disabled} onClick={() => onDeleteChild?.(child.id)}>
                            <Trash2 aria-hidden />
                          </IconButton>
                        </div>
                      </div>
                      <QuestionEditor
                        question={child}
                        index={ci}
                        total={childQuestions.length}
                        nested
                        answerKey={keys[child.id] ?? createAnswerKey(child.type)}
                        keys={keys}
                        defaultNegative={defaultNegative}
                        disabled={disabled}
                        hideKey={hideKey}
                        onChange={(next) => onChangeChild?.(next)}
                        onKeyChange={onKeyChange}
                        onMove={(d) => onMoveChild?.(q.id, ci, d)}
                        onDuplicate={() => {}}
                        onDelete={() => onDeleteChild?.(child.id)}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Answer key (non-passage, exams only — surveys collect responses, not marks) */}
        {q.type !== 'passage' && !hideKey && (
          <div className="border-t border-line pt-4">
            <div className="mb-3 flex items-center gap-2">
              <ImageIcon className="size-4 text-muted" aria-hidden />
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted">Answer key & explanation</h4>
            </div>
            <KeyEditor
              question={q}
              value={answerKey ?? createAnswerKey(q.type)}
              onChange={(nextKey) => onKeyChange(q.id, nextKey)}
              disabled={disabled}
            />
          </div>
        )}
      </div>
    </Card>
  );
}
