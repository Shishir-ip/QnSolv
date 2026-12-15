import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardPaste, Copy, Eye, FilePlus2, LibraryBig, MoreVertical, Pencil, Plus, Tags, Trash2, WifiOff } from 'lucide-react';
import type { AnswerKey, BankItem, Question, QuestionType } from '@shared/types';
import { createAnswerKey, createQuestion, hasCompleteKey, isQuestionComplete, QUESTION_GROUPS, QUESTION_TYPES, sortQuestions } from '@shared/questions';
import { bankItemToWrites, deleteBankItem, parseQuickImport, recordBankUse, saveBankItem } from '@/data/bank';
import { getQuestions, saveQuestions } from '@/data/exams';
import { useAuth } from '@/stores/authStore';
import { confirm } from '@/stores/confirmStore';
import { describeError, toast } from '@/stores/toastStore';
import { useNetwork } from '@/stores/netStore';
import { Badge, Chip } from '@/components/ui/Badge';
import { Button, buttonLinkClass } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Field, Input, Textarea } from '@/components/ui/Field';
import { EmptyState, Menu, Skeleton } from '@/components/ui/Navigation';
import { Modal } from '@/components/ui/Overlay';
import { PageHeader } from '@/components/kit/PageHeader';
import { AnswerReview, PassagePanel, QuestionImages, RichText, typeLabel } from '@/components/exam';
import { formatMarks, formatNumber, formatRelative, pluralize } from '@/lib/format';
import { useDocumentTitle } from '@/lib/hooks';
import { cn } from '@/lib/cn';
import { QuestionEditor } from '../exams/QuestionEditor';
import { useBank, useTeacherExams } from '../lib/hooks';
import { links } from '../lib/links';
import { compareText, matchesQuery } from '../lib/stats';
import { DataError, FadeUp, Loading, SearchInput, SortSelect } from '../lib/ui';

type SortKey = 'recent' | 'used' | 'statement';

const SORT_OPTIONS: Array<{ value: SortKey; label: string }> = [
  { value: 'recent', label: 'Recently updated' },
  { value: 'used', label: 'Most used' },
  { value: 'statement', label: 'Question (A–Z)' },
];

const TYPE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'all', label: 'All types' },
  ...QUESTION_TYPES.map((t) => ({ value: t.type as string, label: t.label })),
];

/** Comma-separated tag input → clean, deduped tag list. */
function parseTags(raw: string): string[] {
  const seen = new Set<string>();
  for (const part of raw.split(',')) {
    const tag = part.trim().toLowerCase().slice(0, 30);
    if (tag) seen.add(tag);
  }
  return [...seen].slice(0, 12);
}

interface Draft {
  /** Existing bank item id, or null for a brand-new question. */
  id: string | null;
  question: Question;
  key: AnswerKey;
  children: Array<{ question: Question; key: AnswerKey }>;
  tags: string;
}

function draftKeys(draft: Draft): Record<string, AnswerKey> {
  return {
    [draft.question.id]: draft.key,
    ...Object.fromEntries(draft.children.map((c) => [c.question.id, c.key])),
  };
}

function draftComplete(draft: Draft): boolean {
  const q = draft.question;
  if (q.type === 'passage') {
    return (
      isQuestionComplete({ ...q, children: draft.children.map((c) => c.question.id) }) &&
      draft.children.length > 0 &&
      draft.children.every((c) => isQuestionComplete(c.question) && hasCompleteKey(c.question, c.key))
    );
  }
  return isQuestionComplete(q) && hasCompleteKey(q, draft.key);
}

/** The bank item shape `bankItemToWrites` needs, assembled from the editor draft. */
function draftAsItem(draft: Draft): BankItem {
  return {
    id: draft.id ?? 'draft',
    question: draft.question,
    key: draft.key,
    children: draft.children,
    tags: parseTags(draft.tags),
    useCount: 0,
    createdAt: 0,
    updatedAt: 0,
  };
}

function BankSkeleton() {
  return (
    <Loading label="Loading your question bank">
      <div className="space-y-3">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-28 rounded-xl" />
        ))}
      </div>
    </Loading>
  );
}

export function QuestionBankPage() {
  useDocumentTitle('Question bank');
  const uid = useAuth((s) => s.user?.uid);
  const online = useNetwork((s) => s.online);
  const bank = useBank();
  const exams = useTeacherExams();

  const [query, setQuery] = useState('');
  const [type, setType] = useState('all');
  const [tag, setTag] = useState<string | null>(null);
  const [sort, setSort] = useState<SortKey>('recent');

  const [typePickerOpen, setTypePickerOpen] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [savingDraft, setSavingDraft] = useState(false);
  const [preview, setPreview] = useState<BankItem | null>(null);
  const [addTo, setAddTo] = useState<BankItem | null>(null);
  const [addingToId, setAddingToId] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importing, setImporting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const items = bank.data;

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items ?? []) for (const t of item.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || compareText(a[0], b[0])).map(([t]) => t);
  }, [items]);

  const visible = useMemo(() => {
    const list = (items ?? []).filter((item) => {
      if (type !== 'all' && item.question.type !== type) return false;
      if (tag && !item.tags.includes(tag)) return false;
      return matchesQuery([item.question.statement, item.question.type, ...item.tags], query);
    });
    return list.sort((a, b) => {
      if (sort === 'used') return b.useCount - a.useCount || b.updatedAt - a.updatedAt;
      if (sort === 'statement') return compareText(a.question.statement, b.question.statement);
      return b.updatedAt - a.updatedAt;
    });
  }, [items, type, tag, query, sort]);

  const importResult = useMemo(() => (importText.trim() ? parseQuickImport(importText) : null), [importText]);

  /* ───────── draft editing ───────── */

  const openNew = (questionType: QuestionType) => {
    const question = createQuestion(questionType, 0);
    setDraft({ id: null, question, key: createAnswerKey(questionType), children: [], tags: '' });
    setTypePickerOpen(false);
  };

  const openEdit = (item: BankItem) => {
    setDraft({
      id: item.id,
      question: structuredClone(item.question),
      key: structuredClone(item.key),
      children: structuredClone(item.children),
      tags: item.tags.join(', '),
    });
  };

  const patchDraftQuestion = (next: Question) => {
    setDraft((d) => {
      if (!d) return d;
      if (next.type === 'passage') {
        return { ...d, question: { ...next, children: d.children.map((c) => c.question.id) } };
      }
      return { ...d, question: next };
    });
  };

  const patchDraftKey = (questionId: string, key: AnswerKey) => {
    setDraft((d) => {
      if (!d) return d;
      if (d.question.id === questionId) return { ...d, key };
      return { ...d, children: d.children.map((c) => (c.question.id === questionId ? { ...c, key } : c)) };
    });
  };

  const addChild = (passageId: string, childType: QuestionType) => {
    setDraft((d) => {
      if (!d || d.question.id !== passageId || d.question.type !== 'passage') return d;
      const child = createQuestion(childType, d.children.length, passageId);
      const children = [...d.children, { question: child, key: createAnswerKey(childType) }];
      return { ...d, question: { ...d.question, children: children.map((c) => c.question.id) }, children };
    });
  };

  const changeChild = (next: Question) => {
    setDraft((d) => (d ? { ...d, children: d.children.map((c) => (c.question.id === next.id ? { ...c, question: next } : c)) } : d));
  };

  const removeChild = (childId: string) => {
    setDraft((d) => {
      if (!d || d.question.type !== 'passage') return d;
      const children = d.children.filter((c) => c.question.id !== childId).map((c, i) => ({ ...c, question: { ...c.question, order: i } }));
      return { ...d, question: { ...d.question, children: children.map((c) => c.question.id) }, children };
    });
  };

  const moveChild = (passageId: string, index: number, delta: -1 | 1) => {
    setDraft((d) => {
      if (!d || d.question.id !== passageId || d.question.type !== 'passage') return d;
      const target = index + delta;
      if (target < 0 || target >= d.children.length) return d;
      const children = [...d.children];
      const [moved] = children.splice(index, 1);
      children.splice(target, 0, moved!);
      const reordered = children.map((c, i) => ({ ...c, question: { ...c.question, order: i } }));
      return { ...d, question: { ...d.question, children: reordered.map((c) => c.question.id) }, children: reordered };
    });
  };

  const saveDraft = async () => {
    if (!uid || !draft) return;
    const q = draft.question;
    const hasText = q.type === 'passage' ? q.passage.trim().length > 0 : q.statement.trim().length > 0 || q.type === 'upload';
    if (!hasText) {
      toast.error('Add the question text first', 'A saved question needs a statement (or passage text).');
      return;
    }
    setSavingDraft(true);
    try {
      const tags = parseTags(draft.tags);
      await saveBankItem(uid, { question: q, key: draft.key, children: draft.children, tags }, draft.id ?? undefined);
      toast.success(draft.id ? 'Question updated' : 'Saved to your bank', draftComplete(draft) ? undefined : 'It is still incomplete — finish the answer key before using it in an exam.');
      setDraft(null);
    } catch (err) {
      toast.error('Could not save the question', describeError(err));
    } finally {
      setSavingDraft(false);
    }
  };

  const duplicateDraft = async () => {
    if (!uid || !draft) return;
    setSavingDraft(true);
    try {
      const writes = bankItemToWrites(draftAsItem(draft), 0);
      await saveBankItem(uid, {
        question: writes[0]!.question,
        key: writes[0]!.key,
        children: writes.slice(1).map((w) => ({ question: w.question, key: w.key })),
        tags: parseTags(draft.tags),
      });
      toast.success('Copy saved to your bank');
    } catch (err) {
      toast.error('Could not duplicate the question', describeError(err));
    } finally {
      setSavingDraft(false);
    }
  };

  const discardDraft = async () => {
    const ok = await confirm({ title: 'Discard this question?', description: 'Changes you made in the editor will be lost.', confirmLabel: 'Discard', destructive: true, icon: Trash2 });
    if (ok) setDraft(null);
  };

  /* ───────── item actions ───────── */

  const removeItem = async (item: BankItem) => {
    if (!uid) return;
    const ok = await confirm({
      title: 'Delete this saved question?',
      description: 'It is removed from your bank only. Exams already using it keep their copy.',
      confirmLabel: 'Delete',
      destructive: true,
      icon: Trash2,
    });
    if (!ok) return;
    setBusyId(item.id);
    try {
      await deleteBankItem(uid, item.id);
      toast.success('Question deleted');
    } catch (err) {
      toast.error('Could not delete the question', describeError(err));
    } finally {
      setBusyId(null);
    }
  };

  const addToExam = async (examId: string) => {
    if (!uid || !addTo) return;
    setAddingToId(examId);
    try {
      const existing = await getQuestions(examId);
      const order = existing.filter((q) => q.parentId === null).length;
      const writes = bankItemToWrites(addTo, order);
      await saveQuestions(examId, writes.map((w) => ({ question: w.question, key: w.key })));
      await recordBankUse(uid, [addTo.id]).catch(() => {});
      const examTitle = (exams.data ?? []).find((e) => e.id === examId)?.title ?? 'the exam';
      toast.success('Added to exam', `The question is now in "${examTitle}".`);
      setAddTo(null);
    } catch (err) {
      toast.error('Could not add the question', describeError(err));
    } finally {
      setAddingToId(null);
    }
  };

  const runImport = async () => {
    if (!uid || !importResult || importResult.items.length === 0) return;
    setImporting(true);
    try {
      for (const item of importResult.items) {
        await saveBankItem(uid, { question: item.question, key: item.key });
      }
      toast.success(`Imported ${pluralize(importResult.items.length, 'question')}`, importResult.errors.length > 0 ? `${importResult.errors.length} block(s) could not be read and were skipped.` : undefined);
      setImportOpen(false);
      setImportText('');
    } catch (err) {
      toast.error('Import failed', describeError(err));
    } finally {
      setImporting(false);
    }
  };

  const filtersActive = query.trim() !== '' || type !== 'all' || tag !== null;

  return (
    <>
      <PageHeader
        title="Question bank"
        description={items ? `${pluralize(items.length, 'saved question')} — reuse them in any exam.` : 'Save questions once, reuse them in every exam.'}
        actions={
          <>
            <Button variant="secondary" onClick={() => setImportOpen(true)}>
              <ClipboardPaste aria-hidden /> Bulk import
            </Button>
            <Button onClick={() => setTypePickerOpen(true)}>
              <Plus aria-hidden /> New question
            </Button>
          </>
        }
      />

      {!online && (
        <div role="status" className="flex items-center gap-3 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-foreground">
          <WifiOff className="size-4 shrink-0 text-warning" aria-hidden />
          You are offline. Saved questions appear once the connection is back.
        </div>
      )}

      {bank.error && !items && <DataError message={bank.error} onRetry={bank.retry} title="Could not load your bank" />}
      {!items && !bank.error && <BankSkeleton />}

      {items && (
        <>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <SearchInput value={query} onChange={setQuery} placeholder="Search questions or tags…" ariaLabel="Search saved questions" className="flex-1" />
            <div className="flex items-center gap-2.5">
              <SortSelect value={type} onChange={setType} options={TYPE_OPTIONS} label="Question type" />
              <SortSelect value={sort} onChange={setSort} options={SORT_OPTIONS} label="Sort" />
            </div>
          </div>

          {allTags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5" aria-label="Filter by tag">
              <Tags className="size-3.5 text-muted-2" aria-hidden />
              {allTags.map((t) => (
                <Chip key={t} active={tag === t} onClick={() => setTag(tag === t ? null : t)}>
                  {t}
                </Chip>
              ))}
            </div>
          )}

          {items.length === 0 ? (
            <Card>
              <EmptyState
                icon={LibraryBig}
                title="Your bank is empty"
                description="Save questions from the exam builder (the Bank button on any question), create one here, or paste a whole list at once."
                action={
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button onClick={() => setTypePickerOpen(true)}>
                      <Plus aria-hidden /> New question
                    </Button>
                    <Button variant="secondary" onClick={() => setImportOpen(true)}>
                      <ClipboardPaste aria-hidden /> Bulk import
                    </Button>
                  </div>
                }
              />
            </Card>
          ) : visible.length === 0 ? (
            <Card>
              <EmptyState
                compact
                title="No questions match"
                description="Try a different search, type or tag."
                action={
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setQuery('');
                      setType('all');
                      setTag(null);
                    }}
                  >
                    Clear filters
                  </Button>
                }
              />
            </Card>
          ) : (
            <>
              <p className="text-xs text-muted" aria-live="polite">
                {filtersActive ? `${formatNumber(visible.length)} of ${formatNumber(items.length)} questions` : pluralize(items.length, 'question')}
              </p>
              <ul className="space-y-3">
                {visible.map((item, index) => (
                  <FadeUp key={item.id} index={index} as="li">
                    <Card className="p-4 sm:p-5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge>{typeLabel(item.question)}</Badge>
                            <span className="text-xs text-muted tabular">{formatMarks(item.question.marks)} marks</span>
                            {item.question.type === 'passage' && <span className="text-xs text-muted">· {pluralize(item.children.length, 'sub-question')}</span>}
                            {!draftComplete({ id: item.id, question: item.question, key: item.key, children: item.children, tags: '' }) && (
                              <Badge tone="warning">Incomplete</Badge>
                            )}
                          </div>
                          <p className="mt-2 line-clamp-2 text-sm leading-6 text-foreground">
                            {item.question.statement.trim() || (item.question.type === 'passage' ? item.question.passage.trim() : typeLabel(item.question))}
                          </p>
                          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                            {item.tags.map((t) => (
                              <button key={t} type="button" onClick={() => setTag(tag === t ? null : t)} className={cn('rounded-full border border-line px-2 py-0.5 transition-colors hover:border-line-strong hover:text-foreground', tag === t && 'border-foreground text-foreground')}>
                                #{t}
                              </button>
                            ))}
                            <span>Used {item.useCount}×</span>
                            <span>Updated {formatRelative(item.updatedAt)}</span>
                          </div>
                        </div>
                        <Menu
                          trigger={({ toggle }) => (
                            <Button variant="ghost" size="icon-sm" aria-label={`Actions for saved question ${index + 1}`} onClick={toggle} className="shrink-0 text-muted">
                              <MoreVertical aria-hidden />
                            </Button>
                          )}
                          items={[
                            { label: 'Preview', icon: Eye, onSelect: () => setPreview(item) },
                            { label: 'Edit', icon: Pencil, onSelect: () => openEdit(item) },
                            { label: 'Add to exam…', icon: FilePlus2, onSelect: () => setAddTo(item) },
                            { label: 'Delete', icon: Trash2, danger: true, disabled: busyId === item.id, onSelect: () => void removeItem(item) },
                          ]}
                        />
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
                        <Button variant="secondary" size="sm" onClick={() => setPreview(item)}>
                          <Eye aria-hidden /> Preview
                        </Button>
                        <Button variant="secondary" size="sm" onClick={() => openEdit(item)}>
                          <Pencil aria-hidden /> Edit
                        </Button>
                        <Button variant="secondary" size="sm" onClick={() => setAddTo(item)}>
                          <FilePlus2 aria-hidden /> Add to exam
                        </Button>
                      </div>
                    </Card>
                  </FadeUp>
                ))}
              </ul>
            </>
          )}
        </>
      )}

      {/* ───── New question: type picker ───── */}
      <Modal open={typePickerOpen} onClose={() => setTypePickerOpen(false)} title="New saved question" description="Pick a type — you can edit everything next." size="lg">
        <div className="space-y-4">
          {QUESTION_GROUPS.map((group) => (
            <div key={group.id}>
              <p className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">{group.label}</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {QUESTION_TYPES.filter((t) => t.group === group.id).map((t) => (
                  <button
                    key={t.type}
                    type="button"
                    onClick={() => openNew(t.type)}
                    className="rounded-lg border border-line bg-surface p-3 text-left transition-colors hover:border-line-strong hover:bg-surface-2"
                  >
                    <span className="block text-sm font-medium text-foreground">{t.label}</span>
                    <span className="mt-0.5 block text-xs leading-5 text-muted">{t.description}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Modal>

      {/* ───── Editor (new + edit) ───── */}
      <Modal
        open={draft !== null}
        onClose={() => void discardDraft()}
        title={draft?.id ? 'Edit saved question' : 'New saved question'}
        description={draft && !draftComplete(draft) ? 'Finish the statement and answer key so the question is ready to reuse.' : undefined}
        size="xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => void duplicateDraft()} loading={savingDraft} disabled={!draft}>
              <Copy aria-hidden /> Save a copy
            </Button>
            <Button variant="secondary" onClick={() => void discardDraft()}>
              Cancel
            </Button>
            <Button onClick={() => void saveDraft()} loading={savingDraft}>
              {draft?.id ? 'Save changes' : 'Save to bank'}
            </Button>
          </>
        }
      >
        {draft && (
          <div className="space-y-4">
            <QuestionEditor
              question={draft.question}
              index={0}
              total={1}
              answerKey={draft.key}
              childQuestions={draft.question.type === 'passage' ? draft.children.map((c) => c.question) : undefined}
              keys={draftKeys(draft)}
              defaultNegative={0}
              onChange={patchDraftQuestion}
              onKeyChange={patchDraftKey}
              onMove={() => {}}
              onDuplicate={() => void duplicateDraft()}
              onDelete={() => void discardDraft()}
              onAddChild={addChild}
              onChangeChild={changeChild}
              onDeleteChild={removeChild}
              onMoveChild={moveChild}
            />
            <Field label="Tags" hint="Comma-separated, e.g. physics, chapter-4, mid-term">
              <Input value={draft.tags} onChange={(e) => setDraft((d) => (d ? { ...d, tags: e.target.value } : d))} placeholder="physics, vectors" />
            </Field>
          </div>
        )}
      </Modal>

      {/* ───── Preview ───── */}
      <Modal open={preview !== null} onClose={() => setPreview(null)} title="Question preview" description="Exactly what students see, plus your answer key." size="lg">
        {preview && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge>{typeLabel(preview.question)}</Badge>
              <span className="text-xs text-muted tabular">{formatMarks(preview.question.marks)} marks</span>
              {preview.tags.map((t) => (
                <Badge key={t}>#{t}</Badge>
              ))}
            </div>
            {preview.question.type === 'passage' ? (
              <>
                <PassagePanel text={preview.question.passage} images={preview.question.passageImages} />
                {sortQuestions(preview.children.map((c) => c.question)).map((child, i) => {
                  const childKey = preview.children.find((c) => c.question.id === child.id)?.key;
                  return (
                    <div key={child.id} className="rounded-xl border border-line p-4">
                      <p className="mb-2 text-xs font-semibold text-muted">Sub-question {i + 1}</p>
                      <AnswerReview question={child} answerKey={childKey} disabled />
                    </div>
                  );
                })}
              </>
            ) : (
              <div className="rounded-xl border border-line p-4">
                <RichText text={preview.question.statement} />
                <QuestionImages images={preview.question.images} className="mt-3" />
                <div className="mt-3 border-t border-line pt-3">
                  <AnswerReview question={preview.question} answerKey={preview.key} disabled />
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* ───── Add to exam ───── */}
      <Modal open={addTo !== null} onClose={() => setAddTo(null)} title="Add to an exam" description="A fresh copy is appended to the exam you pick." size="md">
        {exams.error ? (
          <DataError message={exams.error} onRetry={exams.retry} title="Could not load your exams" />
        ) : !exams.data ? (
          <Loading label="Loading your exams">
            <div className="space-y-2">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-14 rounded-lg" />
              ))}
            </div>
          </Loading>
        ) : exams.data.length === 0 ? (
          <EmptyState
            compact
            title="No exams yet"
            description="Create an exam first, then add saved questions to it."
            action={
              <Link to={links.newExam} className={buttonLinkClass('primary', 'md')}>
                <Plus aria-hidden /> New exam
              </Link>
            }
          />
        ) : (
          <ul className="divide-y divide-line rounded-lg border border-line">
            {exams.data.map((exam) => (
              <li key={exam.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">{exam.title}</p>
                  <p className="text-xs text-muted">
                    {pluralize(exam.questionCount, 'question')} · {exam.status}
                  </p>
                </div>
                <Button variant="secondary" size="sm" loading={addingToId === exam.id} disabled={addingToId !== null} onClick={() => void addToExam(exam.id)}>
                  Add
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Modal>

      {/* ───── Bulk import ───── */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Bulk import questions"
        description="Paste one block per question: the text, options A) B) C), then an Answer: line."
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setImportOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => void runImport()} loading={importing} disabled={!importResult || importResult.items.length === 0}>
              Import {importResult && importResult.items.length > 0 ? pluralize(importResult.items.length, 'question') : ''}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Textarea
            rows={10}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder={'Q: What is 2 + 2?\nA) 3\nB) 4\nC) 5\nAnswer: B\nMarks: 1\nTags: math, warm-up'}
            className="font-mono text-xs"
            aria-label="Questions to import"
          />
          <p className="text-xs leading-5 text-muted">
            Optional lines per question: <code className="rounded-xs bg-surface-3 px-1 font-mono">Type:</code> short, fill, numeric, long, order, boolean · <code className="rounded-xs bg-surface-3 px-1 font-mono">Marks:</code> · <code className="rounded-xs bg-surface-3 px-1 font-mono">Tags:</code> · <code className="rounded-xs bg-surface-3 px-1 font-mono">Explanation:</code> · <code className="rounded-xs bg-surface-3 px-1 font-mono">Tolerance:</code> for numeric.
          </p>
          {importResult && (
            <div aria-live="polite" className="space-y-2">
              <p className="text-sm font-medium text-foreground">
                {importResult.items.length > 0 ? `${pluralize(importResult.items.length, 'question')} ready to import` : 'No readable questions yet'}
              </p>
              {importResult.errors.length > 0 && (
                <ul className="space-y-1 rounded-lg border border-warning/40 bg-warning-soft p-3 text-xs text-foreground">
                  {importResult.errors.slice(0, 6).map((e) => (
                    <li key={`${e.line}-${e.message}`}>
                      Line {e.line}: {e.message}
                    </li>
                  ))}
                  {importResult.errors.length > 6 && <li>…and {importResult.errors.length - 6} more.</li>}
                </ul>
              )}
            </div>
          )}
        </div>
      </Modal>
    </>
  );
}
