import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookmarkPlus,
  Check,
  CheckCircle2,
  ClipboardList,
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
  Share2,
  ShieldCheck,
  Trash2,
  UserMinus,
  Users,
} from 'lucide-react';
import type { AnswerKey, ExamSettings, Question, QuestionType, RosterEntry, ShowAnswersMode } from '@shared/types';
import type { AssignResponse, PasswordResponse, PublishResponse, SyncResponse, UnassignResponse } from '@shared/api-contract';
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
import { ApiError, apiPost } from '@/api/client';
import { createExam, loadExamBundle, saveQuestions, updateExam, type ExamPatch } from '@/data/exams';
import { bankItemToWrites, parseQuickImport, saveBankItem } from '@/data/bank';
import { searchProfiles } from '@/data/onboarding';
import { addStudents, useRoster } from '@/data/roster';
import { cn } from '@/lib/cn';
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
import { useBank, useExamAccess } from '../lib/hooks';
import { links } from '../lib/links';
import { SearchInput, StudentCell } from '../lib/ui';
import { QuestionEditor } from './QuestionEditor';

type BuilderTab = 'details' | 'questions' | 'settings' | 'preview';
const TAB_ORDER: BuilderTab[] = ['details', 'questions', 'settings', 'preview'];
const TAB_LABELS: Record<BuilderTab, string> = { details: 'Details', questions: 'Questions', settings: 'Settings', preview: 'Preview' };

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
  const [kind, setKind] = useState<'exam' | 'survey'>('exam');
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
    leaderboard: 'immediate',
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

  // Wizard validation: red banner + per-question highlights when a step is incomplete.
  const [alert, setAlert] = useState<{ messages: string[]; questionIds: string[] } | null>(null);
  const [titleMissing, setTitleMissing] = useState(false);

  // Assign students directly from the Settings step (same flow as the Share page).
  const accessLive = useExamAccess(examId ?? '');
  const roster = useRoster();
  const [assignSearch, setAssignSearch] = useState('');
  const [assignResults, setAssignResults] = useState<RosterEntry[]>([]);
  const [assignSearching, setAssignSearching] = useState(false);
  const [assignBusy, setAssignBusy] = useState(false);
  const assigned = accessLive.data ?? [];
  const assignedIds = useMemo(() => new Set(assigned.map((a) => a.uid)), [assigned]);
  const rosterIds = useMemo(() => new Set((roster ?? []).map((r) => r.uid)), [roster]);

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
      setKind(bundle.exam.kind ?? 'exam');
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
    const patch: ExamPatch = { subject, description, coverImage, settings, kind };
    await updateExam(id, patch);
    navigate(`/teacher/exams/${id}/edit`, { replace: true });
    return id;
  }, [coverImage, description, examId, kind, navigate, settings, subject, title, uid]);

  const buildMetaPatch = useCallback(
    (): ExamPatch => ({
      title: title.trim() || 'Untitled exam',
      subject: subject.trim(),
      description: description.trim(),
      coverImage,
      settings,
      kind,
    }),
    [coverImage, description, kind, settings, subject, title],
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
      setAlert(null);
      setTab('preview');
      toast.success('Exam published', `${pluralize(res.questionCount, 'question')} · ${res.totalMarks} marks ready.`);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'exam_not_ready') {
        const problems = (err.details as { problems?: string[] } | undefined)?.problems ?? [err.message];
        routeProblems(problems);
        toast.warning('Exam not ready', 'The items that need fixing are highlighted in red.');
      } else {
        toast.error('Could not publish exam', describeError(err));
      }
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
    // Surveys collect responses, not marks — no answer key is required.
    const needsKey = kind !== 'survey';
    const missing = (q: Question) =>
      !isQuestionComplete(q) || (needsKey && !hasCompleteKey(q, keys[q.id] ?? createAnswerKey(q.type)));
    topLevel.forEach((q, idx) => {
      if (q.type === 'passage') {
        const kids = childrenOf(q.id);
        if (kids.length === 0) out.push({ id: q.id, label: `Q${idx + 1} (passage has no sub-questions)` });
        kids.forEach((c, ci) => {
          if (missing(c)) out.push({ id: c.id, label: `Q${idx + 1}.${ci + 1} incomplete` });
        });
      } else if (missing(q)) {
        out.push({ id: q.id, label: `Q${idx + 1} (${typeLabel(q)})` });
      }
    });
    return out;
  }, [childrenOf, keys, kind, topLevel]);

  const highlightIds = useMemo(() => new Set(alert?.questionIds ?? []), [alert]);

  // Mirrors the server's publish rules so problems surface before the round-trip.
  const settingsProblems = useCallback((): string[] => {
    const out: string[] = [];
    if (settings.startsAt !== null && settings.deadlineAt !== null && settings.deadlineAt <= settings.startsAt) {
      out.push('The deadline must be later than the start time.');
    }
    if (settings.showAnswers === 'afterDeadline' && settings.deadlineAt === null) {
      out.push('"Show answers after the deadline" needs a deadline. Set one or pick another option.');
    }
    if (settings.leaderboard === 'afterDeadline' && settings.deadlineAt === null) {
      out.push('"Leaderboard after the deadline" needs a deadline. Set one or pick another option.');
    }
    const subset = settings.randomSubset ?? 0;
    if (subset > 0 && subset > topLevel.length) {
      out.push(`The random subset (${subset}) is larger than the number of questions (${topLevel.length}).`);
    }
    return out;
  }, [settings, topLevel.length]);

  const scrollToQuestion = (id: string) => {
    window.setTimeout(() => document.getElementById(`q-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80);
  };

  const goNext = () => {
    if (tab === 'details') {
      if (!title.trim()) {
        setTitleMissing(true);
        setAlert({ messages: ['Add an exam title so students can recognise it.'], questionIds: [] });
        window.setTimeout(() => document.getElementById('exam-title')?.focus(), 60);
        return;
      }
      setTitleMissing(false);
    }
    if (tab === 'questions') {
      if (topLevel.length === 0) {
        setAlert({ messages: ['Add at least one question to continue.'], questionIds: [] });
        setShowAddMenu(true);
        return;
      }
      if (incompleteList.length > 0) {
        setAlert({
          messages: [
            kind === 'survey'
              ? 'These questions are missing text or options — complete them to continue:'
              : 'These questions are missing text, options or answer keys — complete them to continue:',
            ...incompleteList.map((i) => i.label),
          ],
          questionIds: incompleteList.map((i) => questions.find((x) => x.id === i.id)?.parentId ?? i.id),
        });
        scrollToQuestion(incompleteList[0]!.id);
        return;
      }
    }
    if (tab === 'settings') {
      const problems = settingsProblems();
      if (problems.length > 0) {
        setAlert({ messages: problems, questionIds: [] });
        return;
      }
    }
    setAlert(null);
    const next = TAB_ORDER[TAB_ORDER.indexOf(tab) + 1];
    if (next) {
      setTab(next);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const goBack = () => {
    setAlert(null);
    const prev = TAB_ORDER[TAB_ORDER.indexOf(tab) - 1];
    if (prev) {
      setTab(prev);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  /** Routes server publish problems to the exact tab/question and highlights them in red. */
  const routeProblems = (problems: string[]) => {
    const flat = topLevel.flatMap((q) => (q.type === 'passage' ? [q, ...childrenOf(q.id)] : [q]));
    const questionIds: string[] = [];
    const first = problems[0] ?? '';
    const target: BuilderTab = /^Question \d+|^Add at least one question/i.test(first) ? 'questions' : 'settings';
    problems.forEach((p) => {
      const m = p.match(/^Question (\d+)/);
      if (m) {
        const q = flat[Number(m[1]) - 1];
        if (q) questionIds.push(q.parentId ?? q.id);
      }
    });
    setTab(target);
    setAlert({ messages: problems, questionIds });
    if (target === 'questions' && questionIds.length > 0) scrollToQuestion(questionIds[0]!);
    else window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const runAssignSearch = async () => {
    const q = assignSearch.trim();
    if (q.length < 2) return;
    setAssignSearching(true);
    try {
      const profiles = await searchProfiles(q, 'student', 20);
      setAssignResults(
        profiles.map((p) => ({
          uid: p.uid,
          name: p.name,
          username: p.username,
          publicId: p.publicId,
          photoURL: p.photoURL,
          email: null,
          role: p.role,
          addedAt: Date.now(),
          examsAssigned: 0,
        })),
      );
    } catch (err) {
      toast.error('Search failed', describeError(err));
    } finally {
      setAssignSearching(false);
    }
  };

  const assignUids = async (uids: string[]) => {
    if (uids.length === 0) return;
    setAssignBusy(true);
    try {
      const id = await saveAll(false);
      if (!id) return;
      const res = await apiPost<AssignResponse>('/api/exams/assign', { examId: id, uids });
      toast.success(res.assigned > 0 ? `Assigned ${pluralize(res.assigned, 'student')}` : 'Already assigned', 'They will see the exam as soon as it is published.');
    } catch (err) {
      toast.error('Could not assign students', describeError(err));
    } finally {
      setAssignBusy(false);
    }
  };

  const unassignStudent = async (studentUid: string, name: string) => {
    const ok = await confirm({
      title: `Remove ${name}?`,
      description: 'They will no longer see this exam in their inbox unless they rejoin through a shared link.',
      confirmLabel: 'Remove student',
      destructive: true,
      icon: UserMinus,
    });
    if (!ok || !examId) return;
    setAssignBusy(true);
    try {
      await apiPost<UnassignResponse>('/api/exams/unassign', { examId, uids: [studentUid] });
      toast.success(`${name} removed`);
    } catch (err) {
      toast.error('Could not remove student', describeError(err));
    } finally {
      setAssignBusy(false);
    }
  };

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
  const liveSettingsProblems = settingsProblems();
  const deadlineProblem = liveSettingsProblems.find((p) => /deadline/i.test(p));
  const subsetProblem = liveSettingsProblems.find((p) => /subset/i.test(p));
  const unassignedRoster = (roster ?? []).filter((r) => !assignedIds.has(r.uid));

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
        onChange={(t) => {
          setTab(t);
          setAlert(null);
        }}
        items={[
          { value: 'details', label: 'Details', icon: FileText },
          { value: 'questions', label: 'Questions', icon: ListChecks, count: topLevel.length },
          { value: 'settings', label: 'Settings', icon: Settings2 },
          { value: 'preview', label: 'Preview', icon: Eye },
        ]}
      />

      {alert && (
        <div role="alert" className="space-y-2 rounded-xl border border-danger/50 bg-danger-soft/60 p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-danger">
            <AlertCircle className="size-4 shrink-0" aria-hidden /> Fix these to continue
          </p>
          <ul className="list-disc space-y-1 pl-5 text-[13px] leading-5 text-danger">
            {alert.messages.map((m, i) => (
              <li key={i}>{m}</li>
            ))}
          </ul>
        </div>
      )}

      {/* ───── Details ───── */}
      {tab === 'details' && (
        <Card className="space-y-5 p-5 sm:p-6">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Exam title" required error={titleMissing && !title.trim() ? 'Add a title to continue.' : undefined}>
              <Input
                id="exam-title"
                value={title}
                invalid={titleMissing && !title.trim()}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setTitleMissing(false);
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

          <Field label="What are you creating?" hint="Exams are graded and scored. Surveys collect ungraded responses (polls, feedback).">
            <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Exam or survey">
              {(
                [
                  { value: 'exam', icon: ListChecks, title: 'Exam / test', desc: 'Graded questions, marks, pass %, leaderboard.' },
                  { value: 'survey', icon: ClipboardList, title: 'Survey / poll', desc: 'Ungraded responses. No right or wrong answers.' },
                ] as const
              ).map((opt) => {
                const active = kind === opt.value;
                const Icon = opt.icon;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      if (kind === opt.value) return;
                      setKind(opt.value);
                      // Surveys are ungraded: switch off scoring-only options so nothing confusing remains.
                      if (opt.value === 'survey') {
                        patchSettings({ showAnswers: 'never', leaderboard: 'off', passPercent: 0, negativeMarks: 0, showScore: false, integrityPledge: false });
                      } else {
                        patchSettings({ showAnswers: 'afterFinish', showScore: true });
                      }
                      setDirty(true);
                    }}
                    className={cn(
                      'flex items-start gap-3 rounded-xl border p-3.5 text-left transition-colors',
                      active ? 'border-foreground bg-surface-2' : 'border-line hover:border-line-strong',
                    )}
                  >
                    <span className={cn('grid size-9 shrink-0 place-items-center rounded-lg', active ? 'bg-foreground text-background' : 'bg-surface-2 text-muted')}>
                      <Icon className="size-4.5" aria-hidden />
                    </span>
                    <span>
                      <span className="block text-sm font-semibold text-foreground">{opt.title}</span>
                      <span className="mt-0.5 block text-xs leading-5 text-muted">{opt.desc}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </Field>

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
                    const qReady = (x: Question) =>
                      isQuestionComplete(x) && (kind === 'survey' || hasCompleteKey(x, keys[x.id] ?? createAnswerKey(x.type)));
                    const ready = q.type === 'passage'
                      ? childrenOf(q.id).length > 0 && childrenOf(q.id).every(qReady)
                      : qReady(q);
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
              topLevel.map((q, idx) => {
                const flagged = highlightIds.has(q.id) && incompleteList.some((i) => i.id === q.id || questions.find((x) => x.id === i.id)?.parentId === q.id);
                return (
                  <div key={q.id} className={cn(flagged && 'rounded-2xl ring-2 ring-danger ring-offset-2 ring-offset-background')}>
                    <QuestionEditor
                      question={q}
                      index={idx}
                      total={topLevel.length}
                      answerKey={keys[q.id] ?? createAnswerKey(q.type)}
                      childQuestions={q.type === 'passage' ? childrenOf(q.id) : undefined}
                      keys={keys}
                      defaultNegative={settings.negativeMarks}
                      hideKey={kind === 'survey'}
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
                  </div>
                );
              })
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
              <Field
                label="Deadline (optional)"
                hint="Leave blank = no deadline. The exam stays available indefinitely."
                error={deadlineProblem}
              >
                <Input
                  type="datetime-local"
                  invalid={!!deadlineProblem}
                  value={settings.deadlineAt ? toLocalInputValue(settings.deadlineAt) : ''}
                  onChange={(e) => {
                    const deadlineAt = fromLocalInputValue(e.target.value);
                    const patch: Partial<ExamSettings> = { deadlineAt };
                    // No deadline = always available: deadline-gated releases would never fire.
                    if (deadlineAt === null) {
                      if (settings.showAnswers === 'afterDeadline') patch.showAnswers = 'afterFinish';
                      if (settings.leaderboard === 'afterDeadline') patch.leaderboard = 'immediate';
                      if (patch.showAnswers || patch.leaderboard) {
                        toast.success('Deadline removed', 'The exam is now always available; answers and the leaderboard no longer wait for a deadline.');
                      }
                    }
                    patchSettings(patch);
                  }}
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
              <Field label="Pass % (0 = off)" htmlFor="exam-pass-percent">
                <Input id="exam-pass-percent" type="number" min={0} max={100} value={settings.passPercent} onChange={(e) => patchSettings({ passPercent: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })} />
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
            <Field label="Random subset of questions per student (blank = all)" error={subsetProblem}>
              <Input
                type="number"
                min={1}
                max={Math.max(1, topLevel.length)}
                invalid={!!subsetProblem}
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

          {/* ───── Guest access (no account needed) ───── */}
          <Card className="space-y-4 p-5 lg:col-span-2">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
                <Globe className="size-4" aria-hidden /> Open to guests (no sign-in)
              </h2>
              <p className="mt-0.5 text-xs text-muted">
                Anyone with the link can take this {kind === 'survey' ? 'survey' : 'exam'} without an account. They type their name first; you can also ask for class, ID or a note.
              </p>
            </div>
            <Switch
              checked={settings.publicAccess === true}
              onChange={(v) => patchSettings({ publicAccess: v, linkSharing: v ? true : settings.linkSharing })}
              label="Allow guests to join with the link"
              description="Guests appear in your results with the name they typed. The link password (above) still applies if set."
            />
            {settings.publicAccess === true && (
              <div className="space-y-2.5 border-t border-line pt-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted">Ask guests for (name is always required)</p>
                <Switch checked={settings.guestFields?.class === true} onChange={(v) => patchSettings({ guestFields: { class: v, studentId: settings.guestFields?.studentId === true, extra: settings.guestFields?.extra === true } })} label="Class / section" />
                <Switch checked={settings.guestFields?.studentId === true} onChange={(v) => patchSettings({ guestFields: { class: settings.guestFields?.class === true, studentId: v, extra: settings.guestFields?.extra === true } })} label="Student ID / roll number" />
                <Switch checked={settings.guestFields?.extra === true} onChange={(v) => patchSettings({ guestFields: { class: settings.guestFields?.class === true, studentId: settings.guestFields?.studentId === true, extra: v } })} label="An extra note (e.g. email or phone)" />
              </div>
            )}
          </Card>

          {/* ───── Anti-cheat / proctoring ───── */}
          {kind === 'exam' && (
            <Card className="space-y-4 p-5 lg:col-span-2">
              <div>
                <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
                  <ShieldCheck className="size-4" aria-hidden /> Anti-cheat & proctoring
                </h2>
                <p className="mt-0.5 text-xs text-muted">Extra deterrents while a student is answering. Tab-switch tracking is always on.</p>
              </div>
              <div className="space-y-3">
                <Switch checked={settings.antiCheat?.fullscreen === true} onChange={(v) => patchSettings({ antiCheat: { fullscreen: v, blockCopyPaste: settings.antiCheat?.blockCopyPaste === true, blockCapture: settings.antiCheat?.blockCapture === true } })} label="Require fullscreen" description="Leaving fullscreen is recorded as a focus loss and the student is asked to return." />
                <Switch checked={settings.antiCheat?.blockCopyPaste === true} onChange={(v) => patchSettings({ antiCheat: { fullscreen: settings.antiCheat?.fullscreen === true, blockCopyPaste: v, blockCapture: settings.antiCheat?.blockCapture === true } })} label="Block copy / paste / right-click" description="Stops copying question text or pasting answers inside the exam." />
                <Switch checked={settings.antiCheat?.blockCapture === true} onChange={(v) => patchSettings({ antiCheat: { fullscreen: settings.antiCheat?.fullscreen === true, blockCopyPaste: settings.antiCheat?.blockCopyPaste === true, blockCapture: v } })} label="Block screen capture" description="Blocks screenshots/recording in the Android app. On the web this is a best-effort deterrent only — browsers cannot fully prevent capture." />
              </div>
            </Card>
          )}

          {/* ───── Assign students (same flow as the Share page) ───── */}
          <Card className="space-y-4 p-5 lg:col-span-2">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
                <Users className="size-4" aria-hidden /> Assign students (optional)
              </h2>
              <p className="mt-0.5 text-xs text-muted">
                Assigned students see the exam in their inbox as soon as it is published. You can also assign later from the Share page.
              </p>
            </div>

            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void runAssignSearch();
              }}
            >
              <SearchInput value={assignSearch} onChange={setAssignSearch} placeholder="Name, @username or ID…" className="flex-1" />
              <Button type="submit" variant="primary" size="md" loading={assignSearching} disabled={assignSearch.trim().length < 2}>
                Search
              </Button>
            </form>

            {assignResults.length > 0 && (
              <div className="divide-y divide-line rounded-lg border border-line">
                {assignResults.map((s) => {
                  const isAssigned = assignedIds.has(s.uid);
                  const inRoster = rosterIds.has(s.uid);
                  return (
                    <div key={s.uid} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                      <StudentCell name={s.name} username={s.username} publicId={s.publicId} photoURL={s.photoURL} />
                      <div className="flex items-center gap-1.5">
                        {!inRoster && (
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={assignBusy}
                            onClick={() => {
                              setAssignBusy(true);
                              void addStudents([s.uid])
                                .then(() => toast.success('Saved to your students list'))
                                .catch((err) => toast.error('Could not save student', describeError(err)))
                                .finally(() => setAssignBusy(false));
                            }}
                          >
                            Save
                          </Button>
                        )}
                        <Button variant={isAssigned ? 'ghost' : 'secondary'} size="sm" disabled={assignBusy || isAssigned} onClick={() => void assignUids([s.uid])}>
                          {isAssigned ? 'Assigned' : 'Assign'}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {unassignedRoster.length > 0 && (
              <div className="border-t border-line pt-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">From your saved roster</h3>
                  <Button variant="secondary" size="sm" disabled={assignBusy} onClick={() => void assignUids(unassignedRoster.map((r) => r.uid))}>
                    <Users aria-hidden /> Assign all ({unassignedRoster.length})
                  </Button>
                </div>
                <div className="max-h-48 divide-y divide-line overflow-y-auto rounded-lg border border-line">
                  {unassignedRoster.map((r) => (
                    <div key={r.uid} className="flex items-center justify-between gap-2 px-3 py-2">
                      <StudentCell name={r.name} username={r.username} publicId={r.publicId} photoURL={r.photoURL} />
                      <Button variant="secondary" size="sm" disabled={assignBusy} onClick={() => void assignUids([r.uid])}>
                        Assign
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {assigned.length > 0 && (
              <div className="border-t border-line pt-3">
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">Assigned ({assigned.length})</h3>
                <div className="max-h-48 divide-y divide-line overflow-y-auto rounded-lg border border-line">
                  {assigned.map((s) => (
                    <div key={s.uid} className="flex items-center justify-between gap-2 px-3 py-2">
                      <StudentCell name={s.name} username={s.username} publicId={s.publicId} photoURL={s.photoURL} />
                      <Button variant="danger-ghost" size="sm" disabled={assignBusy} onClick={() => void unassignStudent(s.uid, s.name)}>
                        <UserMinus aria-hidden /> Remove
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* ───── Preview ───── */}
      {tab === 'preview' && (
        <div className="mx-auto max-w-3xl space-y-5">
          {status === 'published' && examId && (
            <Card className="flex flex-wrap items-center justify-between gap-3 border-success/40 bg-success-soft/40 p-5">
              <div>
                <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
                  <CheckCircle2 className="size-4 text-success" aria-hidden /> This exam is live
                </h2>
                <p className="mt-0.5 text-xs text-muted">Share the link or assign students so they can take it.</p>
              </div>
              <Link to={links.shareExam(examId)} className={buttonLinkClass('primary', 'md')}>
                <Share2 aria-hidden /> Share exam
              </Link>
            </Card>
          )}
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

      {/* ───── Wizard step navigation ───── */}
      <div className="sticky bottom-20 z-30 lg:bottom-4">
        <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface/95 p-3 shadow-sm backdrop-blur">
          <Button variant="secondary" size="md" disabled={tab === 'details'} onClick={goBack}>
            <ArrowLeft aria-hidden /> Back
          </Button>
          <span className="hidden text-xs font-medium text-muted sm:block">
            Step {TAB_ORDER.indexOf(tab) + 1} of {TAB_ORDER.length} · {TAB_LABELS[tab]}
          </span>
          {tab !== 'preview' ? (
            <Button variant="primary" size="md" onClick={goNext}>
              Next <ArrowRight aria-hidden />
            </Button>
          ) : status === 'published' ? (
            <Button
              variant="primary"
              size="md"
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
            <Button variant="primary" size="md" loading={publishing} disabled={topLevel.length === 0} onClick={() => void handlePublish()}>
              <Globe aria-hidden /> Publish exam
            </Button>
          )}
        </div>
      </div>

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
