import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  BookmarkPlus,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Eye,
  FileText,
  Globe,
  ListChecks,
  Loader2,
  Lock,
  Plus,
  Save,
  Settings2,
  Trash2,
} from 'lucide-react';
import type { AnswerKey, ExamSettings, Question, QuestionType, ShowAnswersMode } from '@shared/types';
import type { PasswordResponse, PublishResponse, SyncResponse } from '@shared/api-contract';
import { LIMITS } from '@shared/constants';
import {
  createAnswerKey,
  createQuestion,
  hasCompleteKey,
  isQuestionComplete,
  QUESTION_GROUPS,
  QUESTION_TYPE_MAP,
  QUESTION_TYPES,
  sortQuestions,
} from '@shared/questions';
import { newQuestionId } from '@shared/ids';
import { apiPost } from '@/api/client';
import { createExam, loadExamBundle, saveQuestions, updateExam, type ExamPatch } from '@/data/exams';
import { bankItemToWrites, parseQuickImport, saveBankItem } from '@/data/bank';
import { useAuth } from '@/stores/authStore';
import { confirm, useLeaveGuard } from '@/stores/confirmStore';
import { describeError, toast } from '@/stores/toastStore';
import { Badge } from '@/components/ui/Badge';
import { Button, buttonLinkClass } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Field, Input, PasswordInput, Select, Textarea } from '@/components/ui/Field';
import { Switch } from '@/components/ui/Controls';
import { ImageUploader } from '@/components/ui/ImageInput';
import { EmptyState, Skeleton, Tabs } from '@/components/ui/Navigation';
import { Modal } from '@/components/ui/Overlay';
import { PageHeader } from '@/components/kit/PageHeader';
import { AnswerInput, PassagePanel, QuestionImages, RichText, typeLabel } from '@/components/exam';
import { fromLocalInputValue, pluralize, toLocalInputValue } from '@/lib/format';
import { useBank } from '../lib/hooks';
import { links } from '../lib/links';
import { QuestionEditor } from './QuestionEditor';

type BuilderTab = 'details' | 'questions' | 'settings' | 'preview';

export function ExamBuilderPage() {
  const { examId } = useParams();
  const isNew = !examId;
  const navigate = useNavigate();
  const uid = useAuth((s) => s.user?.uid);
  const bank = useBank();

  const [tab, setTab] = useState<BuilderTab>(isNew ? 'details' : 'questions');
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [savedLabel, setSavedLabel] = useState<'saved' | 'saving' | 'dirty'>('saved');
  const [dirty, setDirty] = useState(false);

  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [coverImage, setCoverImage] = useState<string | null>(null);
  const [status, setStatus] = useState<'draft' | 'published' | 'archived'>('draft');
  const [settings, setSettings] = useState<ExamSettings>({
    durationSec: null,
    startsAt: null,
    deadlineAt: null,
    showAnswers: 'afterFinish',
    shuffleQuestions: false,
    shuffleOptions: false,
    attempts: 1,
    negativeMarks: 0,
    showScore: true,
    leaderboard: 'afterDeadline',
    requirePassword: false,
    linkSharing: true,
    confirmSubmit: true,
    showQuestionMarks: true,
    instructions: '',
    passPercent: 0,
    randomSubset: null,
    integrityPledge: false,
  });

  const [questions, setQuestions] = useState<Question[]>([]);
  const [keys, setKeys] = useState<Record<string, AnswerKey>>({});
  const [deletedIds, setDeletedIds] = useState<string[]>([]);
  const [dirtyQuestionIds, setDirtyQuestionIds] = useState<Set<string>>(() => new Set());

  const [showAddMenu, setShowAddMenu] = useState(false);
  const [bankModalOpen, setBankModalOpen] = useState(false);
  const [pasteModalOpen, setPasteModalOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const autosaveTimer = useRef<number | null>(null);
  useLeaveGuard(dirty && !saving, 'Leave the exam builder? Unsaved question edits will be lost.');

  const applyBundle = useCallback(async (id: string) => {
    setLoading(true);
    try {
      const bundle = await loadExamBundle(id);
      setTitle(bundle.exam.title);
      setSubject(bundle.exam.subject);
      setDescription(bundle.exam.description);
      setCoverImage(bundle.exam.coverImage);
      setStatus(bundle.exam.status);
      setSettings(bundle.exam.settings);
      setQuestions(sortQuestions(bundle.questions));
      setKeys(bundle.keys);
      setDeletedIds([]);
      setDirtyQuestionIds(new Set());
      setDirty(false);
      setSavedLabel('saved');
    } catch (err) {
      toast.error('Could not load exam', describeError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (examId) void applyBundle(examId);
    else {
      setLoading(false);
      setSavedLabel('dirty');
    }
  }, [examId, applyBundle]);

  const ensureExamId = useCallback(async (): Promise<string> => {
    if (examId) return examId;
    if (!uid) throw new Error('Not signed in');
    const id = await createExam(uid, title.trim() || 'Untitled exam');
    const patch: ExamPatch = { subject, description, coverImage, settings };
    await updateExam(id, patch);
    navigate(`/teacher/exams/${id}/edit`, { replace: true });
    return id;
  }, [coverImage, description, examId, navigate, settings, subject, title, uid]);

  const buildMetaPatch = useCallback(
    (): ExamPatch => ({
      title: title.trim() || 'Untitled exam',
      subject: subject.trim(),
      description: description.trim(),
      coverImage,
      settings,
    }),
    [coverImage, description, settings, subject, title],
  );

  // Debounced autosave for details & settings on an existing exam.
  useEffect(() => {
    if (!examId || !dirty || dirtyQuestionIds.size > 0 || deletedIds.length > 0) return;
    if (autosaveTimer.current) window.clearTimeout(autosaveTimer.current);
    autosaveTimer.current = window.setTimeout(async () => {
      setSavedLabel('saving');
      try {
        await updateExam(examId, buildMetaPatch());
        setSavedLabel('saved');
        setDirty(false);
      } catch {
        setSavedLabel('dirty');
      }
    }, 900);
    return () => {
      if (autosaveTimer.current) window.clearTimeout(autosaveTimer.current);
    };
  }, [buildMetaPatch, deletedIds.length, dirty, dirtyQuestionIds.size, examId]);

  const saveAll = async (notifyStudents = false): Promise<string | null> => {
    setSaving(true);
    setSavedLabel('saving');
    try {
      const id = await ensureExamId();
      await updateExam(id, buildMetaPatch());

      const writes = questions
        .filter((q) => dirtyQuestionIds.has(q.id) || !examId)
        .map((q) => ({ question: q, key: q.type === 'passage' ? undefined : (keys[q.id] ?? createAnswerKey(q.type)) }));
      if (writes.length > 0 || deletedIds.length > 0) {
        await saveQuestions(id, writes, deletedIds);
      }

      setDeletedIds([]);
      setDirtyQuestionIds(new Set());
      setDirty(false);
      setSavedLabel('saved');

      if (notifyStudents && status === 'published') {
        await apiPost<SyncResponse>('/api/exams/sync', { examId: id });
        toast.success('Changes published', 'Assigned students have been notified.');
      } else {
        toast.success('Saved');
      }
      return id;
    } catch (err) {
      setSavedLabel('dirty');
      toast.error('Save failed', describeError(err));
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    setPublishing(true);
    try {
      const id = await saveAll(false);
      if (!id) return;
      const res = await apiPost<PublishResponse>('/api/exams/publish', { examId: id });
      setStatus('published');
      toast.success('Exam published', `${pluralize(res.questionCount, 'question')} · ${res.totalMarks} marks ready.`);
    } catch (err) {
      toast.error('Could not publish exam', describeError(err));
    } finally {
      setPublishing(false);
    }
  };

  const topLevel = useMemo(() => questions.filter((q) => q.parentId === null).sort((a, b) => a.order - b.order), [questions]);
  const childrenOf = useCallback(
    (passageId: string) => questions.filter((q) => q.parentId === passageId).sort((a, b) => a.order - b.order),
    [questions],
  );

  const incompleteList = useMemo(() => {
    const out: Array<{ id: string; label: string }> = [];
    topLevel.forEach((q, idx) => {
      if (q.type === 'passage') {
        const kids = childrenOf(q.id);
        if (kids.length === 0) out.push({ id: q.id, label: `Q${idx + 1} (passage has no sub-questions)` });
        kids.forEach((c, ci) => {
          if (!isQuestionComplete(c) || !hasCompleteKey(c, keys[c.id] ?? createAnswerKey(c.type))) {
            out.push({ id: c.id, label: `Q${idx + 1}.${ci + 1} incomplete` });
          }
        });
      } else if (!isQuestionComplete(q) || !hasCompleteKey(q, keys[q.id] ?? createAnswerKey(q.type))) {
        out.push({ id: q.id, label: `Q${idx + 1} (${typeLabel(q)})` });
      }
    });
    return out;
  }, [childrenOf, keys, topLevel]);

  const syncPassageMarks = (list: Question[], passageId: string): Question[] => {
    const sum = list.filter((x) => x.parentId === passageId).reduce((s, x) => s + x.marks, 0);
    return list.map((x) => (x.id === passageId ? { ...x, marks: sum } : x));
  };

  const addQuestion = (type: QuestionType, parentId: string | null = null) => {
    const siblings = parentId ? childrenOf(parentId) : topLevel;
    const q = createQuestion(type, siblings.length, parentId);
    const k = createAnswerKey(type);
    // Only passages aggregate their children's marks; syncing a regular question
    // against its own (nonexistent) children would zero out its marks.
    setQuestions((prev) => {
      const next = [...prev, q];
      return q.type === 'passage' || parentId ? syncPassageMarks(next, parentId ?? q.id) : next;
    });
    if (type !== 'passage') setKeys((prev) => ({ ...prev, [q.id]: k }));
    setDirtyQuestionIds((prev) => new Set(prev).add(q.id));
    if (parentId) setDirtyQuestionIds((prev) => new Set(prev).add(parentId));
    setDirty(true);
    setShowAddMenu(false);
    setTab('questions');
    window.setTimeout(() => document.getElementById(`q-${q.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60);
  };

  const updateQuestion = (next: Question) => {
    setQuestions((prev) => {
      const updated = prev.map((q) => (q.id === next.id ? next : q));
      return next.parentId ? syncPassageMarks(updated, next.parentId) : updated;
    });
    setDirtyQuestionIds((prev) => {
      const copy = new Set(prev).add(next.id);
      if (next.parentId) copy.add(next.parentId);
      return copy;
    });
    setDirty(true);
  };

  const updateKey = (questionId: string, key: AnswerKey) => {
    setKeys((prev) => ({ ...prev, [questionId]: key }));
    setDirtyQuestionIds((prev) => new Set(prev).add(questionId));
    setDirty(true);
  };

  const deleteQuestion = async (q: Question) => {
    const ok = await confirm({
      title: q.type === 'passage' ? 'Delete passage and all its sub-questions?' : 'Delete this question?',
      confirmLabel: 'Delete',
      destructive: true,
      icon: Trash2,
    });
    if (!ok) return;
    const removed = [q.id, ...(q.type === 'passage' ? childrenOf(q.id).map((c) => c.id) : [])];
    setQuestions((prev) => {
      const kept = prev.filter((x) => !removed.includes(x.id));
      return q.parentId ? syncPassageMarks(kept, q.parentId) : kept;
    });
    if (examId) setDeletedIds((prev) => [...prev, ...removed]);
    setDirtyQuestionIds((prev) => {
      const next = new Set(prev);
      removed.forEach((id) => next.delete(id));
      if (q.parentId) next.add(q.parentId);
      return next;
    });
    setDirty(true);
  };

  const duplicateQuestion = (q: Question) => {
    const copyId = newQuestionId();
    const copy: Question = { ...structuredClone(q), id: copyId, order: topLevel.length, createdAt: Date.now(), updatedAt: Date.now() };
    const additions: Question[] = [copy];
    const newKeys: Record<string, AnswerKey> = {};
    if (keys[q.id]) newKeys[copyId] = structuredClone(keys[q.id]!);
    if (q.type === 'passage') {
      const kids = childrenOf(q.id);
      (copy as Extract<Question, { type: 'passage' }>).children = [];
      kids.forEach((c, idx) => {
        const cid = newQuestionId();
        additions.push({ ...structuredClone(c), id: cid, parentId: copyId, order: idx });
        (copy as Extract<Question, { type: 'passage' }>).children.push(cid);
        if (keys[c.id]) newKeys[cid] = structuredClone(keys[c.id]!);
      });
    }
    setQuestions((prev) => [...prev, ...additions]);
    setKeys((prev) => ({ ...prev, ...newKeys }));
    setDirtyQuestionIds((prev) => {
      const next = new Set(prev);
      additions.forEach((a) => next.add(a.id));
      return next;
    });
    setDirty(true);
    toast.success('Question duplicated');
  };

  const moveTopLevel = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= topLevel.length) return;
    const reordered = [...topLevel];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(target, 0, moved!);
    const orderMap = new Map(reordered.map((q, i) => [q.id, i]));
    setQuestions((prev) => prev.map((q) => (orderMap.has(q.id) ? { ...q, order: orderMap.get(q.id)! } : q)));
    reordered.forEach((q) => setDirtyQuestionIds((prev) => new Set(prev).add(q.id)));
    setDirty(true);
  };

  const moveChild = (passageId: string, idx: number, delta: -1 | 1) => {
    const kids = childrenOf(passageId);
    const target = idx + delta;
    if (target < 0 || target >= kids.length) return;
    const reordered = [...kids];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(target, 0, moved!);
    const orderMap = new Map(reordered.map((c, i) => [c.id, i]));
    setQuestions((prev) =>
      prev.map((q) => {
        if (orderMap.has(q.id)) return { ...q, order: orderMap.get(q.id)! };
        if (q.id === passageId && q.type === 'passage') return { ...q, children: reordered.map((c) => c.id) };
        return q;
      }),
    );
    reordered.forEach((c) => setDirtyQuestionIds((prev) => new Set(prev).add(c.id)));
    setDirtyQuestionIds((prev) => new Set(prev).add(passageId));
    setDirty(true);
  };

  const handleSaveToBank = async (q: Question) => {
    if (!uid) return;
    try {
      const children = q.type === 'passage'
        ? childrenOf(q.id).map((c) => ({ question: c, key: keys[c.id] ?? createAnswerKey(c.type) }))
        : undefined;
      await saveBankItem(uid, { question: q, key: keys[q.id] ?? createAnswerKey(q.type), children });
      toast.success('Saved to Question Bank');
    } catch (err) {
      toast.error('Could not save to bank', describeError(err));
    }
  };

  const handlePasteImport = () => {
    const res = parseQuickImport(pasteText);
    if (res.items.length === 0) {
      toast.error('Nothing imported', res.errors[0]?.message ?? 'Check the question format and try again.');
      return;
    }
    const added: Question[] = [];
    const addedKeys: Record<string, AnswerKey> = {};
    res.items.forEach((item, i) => {
      const q = { ...item.question, id: newQuestionId(), order: topLevel.length + i, parentId: null };
      added.push(q);
      addedKeys[q.id] = item.key;
    });
    setQuestions((prev) => [...prev, ...added]);
    setKeys((prev) => ({ ...prev, ...addedKeys }));
    setDirtyQuestionIds((prev) => {
      const next = new Set(prev);
      added.forEach((q) => next.add(q.id));
      return next;
    });
    setDirty(true);
    setPasteText('');
    setPasteModalOpen(false);
    toast.success(`Imported ${pluralize(added.length, 'question')}`);
  };

  const savePassword = async (password: string | null) => {
    try {
      const id = await ensureExamId();
      const res = await apiPost<PasswordResponse>('/api/exams/password', { examId: id, password });
      setSettings((s) => ({ ...s, requirePassword: res.hasPassword }));
      setNewPassword('');
      toast.success(res.hasPassword ? 'Exam password saved' : 'Password removed');
    } catch (err) {
      toast.error('Could not save password', describeError(err));
    }
  };

  const patchSettings = (patch: Partial<ExamSettings>) => {
    setSettings((s) => ({ ...s, ...patch }));
    setDirty(true);
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-60" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );
  }

  const totalMarks = topLevel.reduce((s, q) => s + q.marks, 0);

  return (
    <div className="space-y-6 pb-16">
      <PageHeader
        back={links.exams}
        title={isNew ? 'New exam' : title || 'Untitled exam'}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            <span>{pluralize(topLevel.length, 'question')} · {totalMarks} marks</span>
            <span aria-hidden>·</span>
            <span className="inline-flex items-center gap-1">
              {savedLabel === 'saving' && <Loader2 className="size-3 animate-spin" aria-hidden />}
              {savedLabel === 'saved' && <Check className="size-3 text-success" aria-hidden />}
              {savedLabel === 'saving' ? 'Saving…' : savedLabel === 'saved' ? 'Saved' : 'Unsaved changes'}
            </span>
          </span>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" loading={saving} onClick={() => void saveAll(false)}>
              <Save aria-hidden /> Save
            </Button>
            {status === 'published' ? (
              <Button
                variant="primary"
                size="sm"
                loading={publishing}
                onClick={async () => {
                  const ok = await confirm({
                    title: 'Publish updates to students?',
                    description: 'Assigned students will be notified that the exam was updated.',
                    confirmLabel: 'Publish updates',
                    icon: Globe,
                  });
                  if (ok) await saveAll(true);
                }}
              >
                <Globe aria-hidden /> Publish updates
              </Button>
            ) : (
              <Button variant="primary" size="sm" loading={publishing} disabled={topLevel.length === 0} onClick={() => void handlePublish()}>
                <Globe aria-hidden /> Publish exam
              </Button>
            )}
            {examId && status === 'published' && (
              <Link to={links.shareExam(examId)} className={buttonLinkClass('secondary', 'sm')}>
                Share
              </Link>
            )}
          </div>
        }
      />

      <Tabs<BuilderTab>
        value={tab}
        onChange={setTab}
        items={[
          { value: 'details', label: 'Details', icon: FileText },
          { value: 'questions', label: 'Questions', icon: ListChecks, count: topLevel.length },
          { value: 'settings', label: 'Settings', icon: Settings2 },
          { value: 'preview', label: 'Preview', icon: Eye },
        ]}
      />

      {/* ───── Details ───── */}
      {tab === 'details' && (
        <Card className="space-y-5 p-5 sm:p-6">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Exam title" required>
              <Input
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setDirty(true);
                }}
                placeholder="e.g. Physics Midterm — Chapter 4"
                maxLength={LIMITS.maxTitleLength}
              />
            </Field>
            <Field label="Subject">
              <Input
                value={subject}
                onChange={(e) => {
                  setSubject(e.target.value);
                  setDirty(true);
                }}
                placeholder="e.g. Physics, Mathematics"
                maxLength={LIMITS.maxSubjectLength}
              />
            </Field>
          </div>

          <Field label="Description" hint="Optional context shown before students start. Supports **bold**, *italic*.">
            <Textarea
              rows={4}
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
                setDirty(true);
              }}
              placeholder="Covered chapters, rules, or materials allowed…"
              maxLength={LIMITS.maxDescriptionLength}
            />
          </Field>

          <ImageUploader
            value={coverImage}
            onChange={(url) => {
              setCoverImage(url);
              setDirty(true);
            }}
            purpose="cover"
            label="Cover image (optional)"
          />
        </Card>
      )}

      {/* ───── Questions ───── */}
      {tab === 'questions' && (
        <div className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)] lg:items-start">
          <aside className="space-y-4 lg:sticky lg:top-20">
            <Card className="space-y-3 p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">Questions ({topLevel.length})</h2>
                <Button variant="primary" size="sm" onClick={() => setShowAddMenu((v) => !v)}>
                  <Plus aria-hidden /> Add
                </Button>
              </div>

              {showAddMenu && (
                <div className="space-y-3 rounded-xl border border-line bg-surface-2 p-3">
                  {QUESTION_GROUPS.map((group) => (
                    <div key={group.id}>
                      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">{group.label}</p>
                      <div className="flex flex-wrap gap-1.5">
                        {QUESTION_TYPES.filter((t) => t.group === group.id).map((t) => (
                          <button
                            key={t.type}
                            type="button"
                            onClick={() => addQuestion(t.type)}
                            className="rounded-md border border-line bg-surface px-2.5 py-1 text-left text-xs font-medium text-foreground transition-colors hover:border-foreground"
                          >
                            + {t.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap gap-1.5">
                <Button variant="secondary" size="sm" className="flex-1" onClick={() => setBankModalOpen(true)}>
                  <BookmarkPlus aria-hidden /> From bank
                </Button>
                <Button variant="secondary" size="sm" className="flex-1" onClick={() => setPasteModalOpen(true)}>
                  <ClipboardPaste aria-hidden /> Bulk paste
                </Button>
              </div>

              {topLevel.length > 0 && (
                <div className="max-h-72 space-y-1 overflow-y-auto border-t border-line pt-3">
                  {topLevel.map((q, i) => {
                    const ready = q.type === 'passage'
                      ? childrenOf(q.id).length > 0 && childrenOf(q.id).every((c) => isQuestionComplete(c) && hasCompleteKey(c, keys[c.id] ?? createAnswerKey(c.type)))
                      : isQuestionComplete(q) && hasCompleteKey(q, keys[q.id] ?? createAnswerKey(q.type));
                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => document.getElementById(`q-${q.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                        className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors hover:bg-surface-2"
                      >
                        <span className="font-semibold text-foreground">{i + 1}.</span>
                        <span className="min-w-0 flex-1 truncate text-muted">{q.statement.trim() || typeLabel(q)}</span>
                        {ready ? <CheckCircle2 className="size-3.5 shrink-0 text-success" aria-hidden /> : <AlertCircle className="size-3.5 shrink-0 text-warning" aria-hidden />}
                      </button>
                    );
                  })}
                </div>
              )}
            </Card>

            {incompleteList.length > 0 && (
              <Card className="border-warning/40 bg-warning-soft/60 p-3.5 text-xs text-warning">
                <p className="font-semibold">{pluralize(incompleteList.length, 'question')} need attention before publishing</p>
                <ul className="mt-1.5 space-y-1">
                  {incompleteList.slice(0, 5).map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        className="underline"
                        onClick={() => document.getElementById(`q-${item.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
                      >
                        {item.label}
                      </button>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </aside>

          <div className="min-w-0 space-y-5">
            {topLevel.length === 0 ? (
              <Card>
                <EmptyState
                  icon={Plus}
                  title="No questions yet"
                  description="Pick from 13 question types — MCQs with images, written image uploads, passages with sub-questions, numeric, matching, hotspots and more."
                  action={
                    <div className="flex flex-wrap justify-center gap-2">
                      <Button variant="primary" onClick={() => { setTab('questions'); setShowAddMenu(true); }}>
                        <Plus aria-hidden /> Add first question
                      </Button>
                      <Button variant="secondary" onClick={() => setPasteModalOpen(true)}>
                        <ClipboardPaste aria-hidden /> Bulk paste MCQs
                      </Button>
                    </div>
                  }
                />
              </Card>
            ) : (
              topLevel.map((q, idx) => (
                <QuestionEditor
                  key={q.id}
                  question={q}
                  index={idx}
                  total={topLevel.length}
                  answerKey={keys[q.id] ?? createAnswerKey(q.type)}
                  childQuestions={q.type === 'passage' ? childrenOf(q.id) : undefined}
                  keys={keys}
                  defaultNegative={settings.negativeMarks}
                  onChange={updateQuestion}
                  onKeyChange={updateKey}
                  onMove={(d) => moveTopLevel(idx, d)}
                  onDuplicate={() => duplicateQuestion(q)}
                  onDelete={() => void deleteQuestion(q)}
                  onSaveToBank={() => void handleSaveToBank(q)}
                  onAddChild={(pid, type) => addQuestion(type, pid)}
                  onChangeChild={updateQuestion}
                  onDeleteChild={(cid) => {
                    const child = questions.find((x) => x.id === cid);
                    if (child) void deleteQuestion(child);
                  }}
                  onMoveChild={moveChild}
                />
              ))
            )}

            {topLevel.length > 0 && (
              <div className="flex justify-center">
                <Button variant="secondary" onClick={() => setShowAddMenu((v) => !v)}>
                  <Plus aria-hidden /> Add another question
                </Button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ───── Settings ───── */}
      {tab === 'settings' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="space-y-4 p-5">
            <h2 className="text-base font-semibold text-foreground">Timing & attempts</h2>
            <Field label="Time limit (minutes, blank = untimed)">
              <Input
                type="number"
                min={1}
                max={1440}
                value={settings.durationSec === null ? '' : String(Math.round(settings.durationSec / 60))}
                onChange={(e) => {
                  const v = e.target.value.trim();
                  patchSettings({ durationSec: v === '' ? null : Math.max(30, Number(v) * 60) });
                }}
                placeholder="Untimed"
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Opens at (optional)">
                <Input
                  type="datetime-local"
                  value={settings.startsAt ? toLocalInputValue(settings.startsAt) : ''}
                  onChange={(e) => patchSettings({ startsAt: fromLocalInputValue(e.target.value) })}
                />
              </Field>
              <Field label="Deadline (optional)">
                <Input
                  type="datetime-local"
                  value={settings.deadlineAt ? toLocalInputValue(settings.deadlineAt) : ''}
                  onChange={(e) => patchSettings({ deadlineAt: fromLocalInputValue(e.target.value) })}
                />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Attempts allowed">
                <Input type="number" min={1} max={LIMITS.maxAttempts} value={settings.attempts} onChange={(e) => patchSettings({ attempts: Math.max(1, Number(e.target.value) || 1) })} />
              </Field>
              <Field label="Default negative marks">
                <Input type="number" min={0} step={0.25} value={settings.negativeMarks} onChange={(e) => patchSettings({ negativeMarks: Math.max(0, Number(e.target.value) || 0) })} />
              </Field>
              <Field label="Pass % (0 = off)">
                <Input type="number" min={0} max={100} value={settings.passPercent} onChange={(e) => patchSettings({ passPercent: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })} />
              </Field>
            </div>
          </Card>

          <Card className="space-y-4 p-5">
            <h2 className="text-base font-semibold text-foreground">Answers, leaderboard & integrity</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Show correct answers">
                <Select value={settings.showAnswers} onChange={(e) => patchSettings({ showAnswers: e.target.value as ShowAnswersMode })}>
                  <option value="afterFinish">After student finishes</option>
                  <option value="afterDeadline">After exam deadline</option>
                  <option value="afterReview">After teacher reviews written work</option>
                  <option value="never">Never release answers</option>
                </Select>
              </Field>
              <Field label="Leaderboard">
                <Select value={settings.leaderboard} onChange={(e) => patchSettings({ leaderboard: e.target.value as ExamSettings['leaderboard'] })}>
                  <option value="off">Off</option>
                  <option value="immediate">Show immediately</option>
                  <option value="afterDeadline">Show after deadline</option>
                </Select>
              </Field>
            </div>
            <Field label="Random subset of questions per student (blank = all)">
              <Input
                type="number"
                min={1}
                max={Math.max(1, topLevel.length)}
                value={settings.randomSubset ?? ''}
                onChange={(e) => patchSettings({ randomSubset: e.target.value.trim() ? Math.max(1, Number(e.target.value)) : null })}
                placeholder="All questions"
              />
            </Field>
            <div className="space-y-3 pt-1">
              <Switch checked={settings.shuffleQuestions} onChange={(v) => patchSettings({ shuffleQuestions: v })} label="Shuffle question order" />
              <Switch checked={settings.shuffleOptions} onChange={(v) => patchSettings({ shuffleOptions: v })} label="Shuffle option order" />
              <Switch checked={settings.showScore} onChange={(v) => patchSettings({ showScore: v })} label="Show numeric score even if answers are hidden" />
              <Switch checked={settings.showQuestionMarks} onChange={(v) => patchSettings({ showQuestionMarks: v })} label="Show marks per question during exam" />
              <Switch checked={settings.confirmSubmit} onChange={(v) => patchSettings({ confirmSubmit: v })} label="Ask for confirmation before submitting" />
              <Switch checked={settings.integrityPledge} onChange={(v) => patchSettings({ integrityPledge: v })} label="Require honest-work pledge before starting" />
            </div>
          </Card>

          <Card className="space-y-4 p-5 lg:col-span-2">
            <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
              <Lock className="size-4" aria-hidden /> Link sharing & password
            </h2>
            <Switch checked={settings.linkSharing} onChange={(v) => patchSettings({ linkSharing: v })} label="Allow students to join via shared link" description="When off, only explicitly assigned students can open this exam." />
            <div className="flex flex-wrap items-end gap-2 border-t border-line pt-4">
              <Field label={settings.requirePassword ? 'Change link password' : 'Set link password (4+ chars)'} className="min-w-56 flex-1">
                <PasswordInput value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="Leave blank to keep unchanged" />
              </Field>
              <Button variant="primary" size="md" disabled={newPassword.trim().length < 4} onClick={() => void savePassword(newPassword.trim())}>
                Save password
              </Button>
              {settings.requirePassword && (
                <Button variant="secondary" size="md" onClick={() => void savePassword(null)}>
                  Remove password
                </Button>
              )}
            </div>
            <Field label="Student instructions (optional)">
              <Textarea rows={3} value={settings.instructions} onChange={(e) => patchSettings({ instructions: e.target.value })} placeholder="Calculator allowed, show working on written questions…" maxLength={LIMITS.maxInstructionsLength} />
            </Field>
          </Card>
        </div>
      )}

      {/* ───── Preview ───── */}
      {tab === 'preview' && (
        <div className="mx-auto max-w-3xl space-y-5">
          <Card className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge tone="info">Student preview (answer keys hidden)</Badge>
              <span className="text-xs text-muted">{pluralize(topLevel.length, 'question')} · {totalMarks} marks</span>
            </div>
            <h2 className="mt-3 text-xl font-semibold text-foreground">{title || 'Untitled exam'}</h2>
            {description.trim() && <RichText text={description} className="mt-2 text-sm text-muted" />}
            {settings.instructions.trim() && <p className="mt-3 rounded-lg border border-line bg-surface-2 p-3 text-sm text-foreground">{settings.instructions}</p>}
          </Card>

          {topLevel.length === 0 ? (
            <Card><EmptyState compact title="Add questions to preview the exam" /></Card>
          ) : (
            topLevel.map((q, i) => {
              const kids = q.type === 'passage' ? childrenOf(q.id) : [];
              return (
                <Card key={q.id} className="space-y-4 p-5">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-7 items-center rounded-md bg-ink px-2.5 text-xs font-semibold text-ink-foreground">Q{i + 1}</span>
                    <Badge>{QUESTION_TYPE_MAP[q.type]?.label}</Badge>
                    {settings.showQuestionMarks && <span className="ml-auto text-xs text-muted">{q.marks} marks</span>}
                  </div>
                  {q.type === 'passage' ? (
                    <>
                      <PassagePanel text={q.passage} images={q.passageImages} />
                      <div className="space-y-4 border-t border-line pt-4">
                        {kids.map((c, ci) => (
                          <div key={c.id} className="space-y-3 rounded-xl border border-line p-4">
                            <p className="text-xs font-semibold text-muted">Q{i + 1}.{ci + 1} · {c.marks} marks</p>
                            <RichText text={c.statement} />
                            <QuestionImages images={c.images} />
                            <AnswerInput question={c} value={undefined} onChange={() => {}} disabled />
                          </div>
                        ))}
                      </div>
                    </>
                  ) : (
                    <>
                      <RichText text={q.statement} />
                      <QuestionImages images={q.images} />
                      <AnswerInput question={q} value={undefined} onChange={() => {}} disabled />
                    </>
                  )}
                </Card>
              );
            })
          )}
        </div>
      )}

      {/* ───── Import from Question Bank Modal ───── */}
      <Modal open={bankModalOpen} onClose={() => setBankModalOpen(false)} title="Import from Question Bank" size="lg">
        {(bank.data ?? []).length === 0 ? (
          <EmptyState compact title="Your question bank is empty" description="Save questions from any exam to reuse them here." />
        ) : (
          <div className="max-h-[60vh] space-y-2 overflow-y-auto">
            {(bank.data ?? []).map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-3 rounded-lg border border-line p-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Badge>{typeLabel(item.question)}</Badge>
                    <span className="text-xs text-muted">{item.question.marks} marks</span>
                  </div>
                  <p className="mt-1 truncate text-sm text-foreground">{item.question.statement || item.question.type}</p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    const writes = bankItemToWrites(item, topLevel.length);
                    const addedQs = writes.map((w) => w.question);
                    const addedKeys = Object.fromEntries(writes.filter((w) => w.key).map((w) => [w.question.id, w.key!]));
                    setQuestions((prev) => [...prev, ...addedQs]);
                    setKeys((prev) => ({ ...prev, ...addedKeys }));
                    addedQs.forEach((q) => setDirtyQuestionIds((prev) => new Set(prev).add(q.id)));
                    setDirty(true);
                    toast.success('Added to exam');
                  }}
                >
                  <Plus aria-hidden /> Add
                </Button>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* ───── Bulk Paste Import Modal ───── */}
      <Modal
        open={pasteModalOpen}
        onClose={() => setPasteModalOpen(false)}
        title="Bulk paste MCQs"
        description="Paste numbered questions with A/B/C/D options and mark the answer line with `Answer: B` (or `*` before the correct option)."
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setPasteModalOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={handlePasteImport}>Import questions</Button>
          </>
        }
      >
        <Textarea
          rows={10}
          value={pasteText}
          onChange={(e) => setPasteText(e.target.value)}
          placeholder={'1. What is 2 + 2?\nA) 3\nB) 4\nC) 5\nD) 6\nAnswer: B'}
          className="font-mono text-xs"
        />
      </Modal>
    </div>
  );
}
