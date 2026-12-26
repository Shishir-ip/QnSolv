import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FilePlus2, FileText, ImageIcon, LoaderCircle, Paperclip, Send, Settings2, SlidersHorizontal, Sparkles, Wand2 } from 'lucide-react';
import type { AiChatResponse, AiDraft, AiProvidersResponse } from '@shared/api-contract';
import { AI_QUESTION_TYPES, type AiQuestionType } from '@shared/validation';
import { QUESTION_TYPE_MAP } from '@shared/questions';
import { randomId } from '@shared/ids';
import { apiGet, apiPost } from '@/api/client';
import { Button, IconButton } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Badge';
import { Field, Input, Select, Textarea } from '@/components/ui/Field';
import { Checkbox, Switch } from '@/components/ui/Controls';
import { PageHeader } from '@/components/kit/PageHeader';
import { useAsync, useDocumentTitle } from '@/lib/hooks';
import { extractPdfText, MAX_PDF_BYTES } from '@/lib/pdfText';
import { createExam, saveQuestions } from '@/data/exams';
import { links } from '../lib/links';
import { useAuth } from '@/stores/authStore';
import { describeError, toast } from '@/stores/toastStore';
import { DraftCard } from './DraftCard';
import { ProviderManager } from './ProviderManager';

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

const TEMPLATES = [
  '10 MCQs from the attached chapter, 1 mark each',
  '5 short questions + 2 long questions with model answers',
  'Generate a 20-mark mixed quiz from this image',
  '10 true/false questions with explanations',
  '5 fill-in-the-blank questions from the attached notes',
];

/** One-click follow-ups that ADD to the existing drafts instead of regenerating them. */
const FOLLOW_UPS = ['Add 5 more MCQs', 'Add 2 short questions', 'Add 2 long questions with model answers', 'Add 5 true/false questions'];

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  /** What the bubble shows. */
  content: string;
  /** What the model receives (includes extracted PDF text). */
  apiContent?: string;
  images?: string[];
  drafts?: AiDraft[];
  dropped?: number;
}

interface Attachment {
  id: string;
  name: string;
  kind: 'pdf' | 'image';
  text?: string;
  dataUrl?: string;
}

type Difficulty = 'easy' | 'medium' | 'hard' | 'mixed';

/** ChatGPT-style studio: chat with the teacher's own AI, review question drafts, create an exam. */
export function AiStudioPage() {
  useDocumentTitle('AI Studio · QnSolv');
  const navigate = useNavigate();
  const uid = useAuth((s) => s.user?.uid);
  const list = useAsync<AiProvidersResponse>(() => apiGet<AiProvidersResponse>('/api/ai/providers'), []);
  const providers = list.data?.providers ?? [];

  const [selectedId, setSelectedId] = useState('');
  const [managerOpen, setManagerOpen] = useState(false);
  const [thread, setThread] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [attaching, setAttaching] = useState(false);
  const [sending, setSending] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showOptions, setShowOptions] = useState(false);
  const [questionMode, setQuestionMode] = useState(true);
  const [difficulty, setDifficulty] = useState<Difficulty>('mixed');
  const [marks, setMarks] = useState(1);
  const [count, setCount] = useState(10);
  const [types, setTypes] = useState<AiQuestionType[]>([...AI_QUESTION_TYPES]);
  const [language, setLanguage] = useState('');
  const [instructions, setInstructions] = useState('');

  const fileRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const lastPayloadRef = useRef<Record<string, unknown> | null>(null);

  useEffect(() => {
    if (!list.data) return;
    const rows = list.data.providers;
    if (rows.length === 0) setSelectedId('');
    else if (!rows.some((p) => p.id === selectedId)) setSelectedId(rows[0]!.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list.data]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [thread, sending]);

  const allDrafts = thread.flatMap((m) => m.drafts ?? []);

  const updateDraft = (msgId: string, index: number, next: AiDraft) =>
    setThread((t) => t.map((m) => (m.id === msgId && m.drafts ? { ...m, drafts: m.drafts.map((d, i) => (i === index ? next : d)) } : m)));

  const deleteDraft = (msgId: string, index: number) =>
    setThread((t) => t.map((m) => (m.id === msgId && m.drafts ? { ...m, drafts: m.drafts.filter((_, i) => i !== index) } : m)));

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setAttaching(true);
    for (const file of Array.from(files)) {
      try {
        if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
          if (file.size > MAX_PDF_BYTES) {
            toast.warning('PDF too large', `${file.name} is over 10 MB.`);
            continue;
          }
          const text = await extractPdfText(file);
          if (!text) {
            toast.warning('No text found', `${file.name} has no extractable text — scanned pages need a vision model instead.`);
            continue;
          }
          setAttachments((a) => [...a, { id: randomId(8), name: file.name, kind: 'pdf', text }]);
        } else if (file.type.startsWith('image/')) {
          if (file.size > MAX_IMAGE_BYTES) {
            toast.warning('Image too large', `${file.name} is over 4 MB.`);
            continue;
          }
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(new Error('Could not read the image.'));
            reader.readAsDataURL(file);
          });
          setAttachments((a) => [...a, { id: randomId(8), name: file.name, kind: 'image', dataUrl }]);
        } else {
          toast.warning('Unsupported file', 'Attach PDFs or images only.');
        }
      } catch (err) {
        toast.error('Could not read the file', describeError(err));
      }
    }
    setAttaching(false);
    if (fileRef.current) fileRef.current.value = '';
  };

  const appendAssistant = (res: AiChatResponse) =>
    setThread((t) => [...t, { id: randomId(8), role: 'assistant', content: res.reply, drafts: res.questions, dropped: res.dropped }]);

  const send = async (text?: string) => {
    const prompt = (text ?? input).trim();
    if ((!prompt && attachments.length === 0) || !selectedId || sending) return;
    const pdfs = attachments.filter((a) => a.kind === 'pdf');
    const images = attachments.filter((a) => a.kind === 'image').map((a) => a.dataUrl!);
    const apiContent =
      (prompt || 'Use the attached material to generate questions.') +
      pdfs.map((a) => `\n\n[Attached PDF: ${a.name}]\n${a.text}`).join('');
    const userMsg: ChatMessage = {
      id: randomId(8),
      role: 'user',
      content: prompt || '(attached files)',
      apiContent,
      images: images.length ? images : undefined,
    };
    const history = [...thread, userMsg].slice(-20).map((m) => ({
      role: m.role,
      content: m.apiContent ?? m.content,
      ...(m.images?.length ? { images: m.images } : {}),
    }));
    setThread((t) => [...t, userMsg]);
    if (text === undefined) setInput('');
    setAttachments([]);
    setError(null);
    setSending(true);
    const payload: Record<string, unknown> = {
      providerId: selectedId,
      messages: history,
      options: {
        difficulty,
        marks,
        count,
        types,
        language: language.trim() || undefined,
        instructions: instructions.trim() || undefined,
      },
      wantQuestions: questionMode,
      // Tell the model what already exists so "add 2 short questions" adds instead of regenerating.
      ...(allDrafts.length
        ? {
            existingQuestions: allDrafts.map((d) => ({
              type: d.question.type as AiQuestionType,
              prompt: d.question.statement.slice(0, 400),
              marks: d.question.marks,
            })),
          }
        : {}),
    };
    lastPayloadRef.current = payload;
    try {
      const res = await apiPost<AiChatResponse>('/api/ai/chat', payload, { timeoutMs: 120_000 });
      appendAssistant(res);
      lastPayloadRef.current = null;
    } catch (err) {
      const message = describeError(err);
      setError(message);
      toast.error('AI request failed', message);
    } finally {
      setSending(false);
    }
  };

  /** Re-sends the exact last request after a failure (no duplicate user bubble). */
  const retry = async () => {
    const payload = lastPayloadRef.current;
    if (!payload || sending) return;
    setSending(true);
    setError(null);
    try {
      const res = await apiPost<AiChatResponse>('/api/ai/chat', payload, { timeoutMs: 120_000 });
      appendAssistant(res);
      lastPayloadRef.current = null;
    } catch (err) {
      const message = describeError(err);
      setError(message);
      toast.error('AI request failed', message);
    } finally {
      setSending(false);
    }
  };

  const createExamFromDrafts = async () => {
    if (!uid || allDrafts.length === 0 || creating) return;
    setCreating(true);
    try {
      const title = `AI draft — ${new Date().toLocaleDateString()}`;
      const examId = await createExam(uid, title);
      await saveQuestions(examId, allDrafts.map((d, i) => ({ question: { ...d.question, order: i }, key: d.key })));
      toast.success('Exam created', `${allDrafts.length} questions added to “${title}”.`);
      navigate(links.editExam(examId));
    } catch (err) {
      toast.error('Could not create the exam', describeError(err));
    } finally {
      setCreating(false);
    }
  };

  return (
    <>
      <PageHeader
        title="AI Question Studio"
        description="Chat with your own AI to draft exam questions. Attach a chapter or a photo, review the drafts, then turn them into an exam."
        actions={
          providers.length > 0 ? (
            <>
              <Select aria-label="AI provider" value={selectedId} onChange={(e) => setSelectedId(e.target.value)} className="w-52">
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {p.model}
                  </option>
                ))}
              </Select>
              <Button variant="secondary" onClick={() => setManagerOpen(true)}>
                <Settings2 aria-hidden /> Manage providers
              </Button>
            </>
          ) : undefined
        }
      />

      {list.loading && <Card className="p-6 text-sm text-muted">Loading your AI providers…</Card>}
      {list.error && (
        <Card className="space-y-3 p-6">
          <p className="text-sm text-danger">{list.error}</p>
          <Button variant="secondary" size="sm" onClick={() => void list.refresh()}>
            Try again
          </Button>
        </Card>
      )}

      {!list.loading && !list.error && providers.length === 0 && (
        <Card className="flex flex-col items-center gap-3 p-10 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-info-soft text-info">
            <Sparkles className="size-6" aria-hidden />
          </span>
          <h2 className="text-lg font-semibold text-foreground">No AI provider yet</h2>
          <p className="max-w-md text-sm leading-6 text-muted">
            Connect Google Gemini, Grok, OpenRouter or any OpenAI-compatible API. Your API key stays private: it is stored on our server,
            used only for your requests, and never visible to students or other teachers.
          </p>
          <Button onClick={() => setManagerOpen(true)}>
            <Sparkles aria-hidden /> Add your first AI provider
          </Button>
        </Card>
      )}

      {providers.length > 0 && (
        <>
          <Card>
            <div className="flex flex-col gap-4 p-4 sm:p-5">
              {thread.length === 0 && (
                <div className="space-y-3">
                  <p className="text-sm text-muted">Start with a template, or write your own request below:</p>
                  <div className="flex flex-wrap gap-2">
                    {TEMPLATES.map((t) => (
                      <Chip key={t} icon={<Wand2 />} onClick={() => setInput(t)}>
                        {t}
                      </Chip>
                    ))}
                  </div>
                </div>
              )}
              {thread.map((m) =>
                m.role === 'assistant' ? (
                  <div key={m.id} className="w-full space-y-3">
                    <div className="max-w-[92%] rounded-xl border border-line bg-surface-2 px-4 py-3 text-sm leading-6 whitespace-pre-wrap text-foreground sm:max-w-[80%]">
                      {m.content}
                    </div>
                    {m.dropped ? <p className="text-xs text-warning">{m.dropped} invalid item{m.dropped === 1 ? '' : 's'} from the model were dropped.</p> : null}
                    {m.drafts?.map((d, i) => (
                      <DraftCard key={d.question.id} draft={d} onChange={(next) => updateDraft(m.id, i, next)} onDelete={() => deleteDraft(m.id, i)} />
                    ))}
                  </div>
                ) : (
                  <div key={m.id} className="flex justify-end">
                    <div className="max-w-[92%] rounded-xl bg-ink px-4 py-3 text-sm leading-6 text-ink-foreground sm:max-w-[80%]">
                      <p className="whitespace-pre-wrap">{m.content}</p>
                      {m.images?.length ? (
                        <div className="mt-2 flex flex-wrap gap-2">
                          {m.images.map((src, i) => (
                            <img key={i} src={src} alt={`Attachment ${i + 1}`} className="size-16 rounded-md object-cover" />
                          ))}
                        </div>
                      ) : null}
                    </div>
                  </div>
                ),
              )}
              {sending && (
                <p className="flex items-center gap-2 text-sm text-muted">
                  <LoaderCircle className="size-4 animate-spin" aria-hidden /> Thinking…
                </p>
              )}
              <div ref={endRef} />
            </div>
          </Card>

          {allDrafts.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface p-4 shadow-card">
              <p className="text-sm text-muted">
                {allDrafts.length} draft question{allDrafts.length === 1 ? '' : 's'} · {allDrafts.reduce((s, d) => s + (d.question.marks || 0), 0)} marks total — edit them above, then create an exam.
              </p>
              <Button loading={creating} onClick={() => void createExamFromDrafts()}>
                <FilePlus2 aria-hidden /> Create exam from {allDrafts.length} drafts
              </Button>
            </div>
          )}

          <Card className="space-y-3 p-3 sm:p-4">
            {error && (
              <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
                <p className="min-w-0 flex-1">{error}</p>
                {lastPayloadRef.current && (
                  <Button variant="secondary" size="sm" loading={sending} onClick={() => void retry()}>
                    Retry
                  </Button>
                )}
              </div>
            )}
            {allDrafts.length > 0 && !sending && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-muted">Quick add:</span>
                {FOLLOW_UPS.map((t) => (
                  <Chip key={t} icon={<Wand2 />} onClick={() => void send(t)}>
                    {t}
                  </Chip>
                ))}
              </div>
            )}
            {attachments.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {attachments.map((a) => (
                  <Chip key={a.id} icon={a.kind === 'pdf' ? <FileText /> : <ImageIcon />} onRemove={() => setAttachments((x) => x.filter((y) => y.id !== a.id))}>
                    {a.name}
                  </Chip>
                ))}
              </div>
            )}
            {showOptions && (
              <div className="grid gap-3 rounded-lg border border-line bg-surface-2/40 p-3 sm:grid-cols-2">
                <Field label="Difficulty" htmlFor="ai-difficulty">
                  <Select id="ai-difficulty" value={difficulty} onChange={(e) => setDifficulty(e.target.value as Difficulty)}>
                    <option value="easy">Easy</option>
                    <option value="medium">Medium</option>
                    <option value="hard">Hard</option>
                    <option value="mixed">Mixed</option>
                  </Select>
                </Field>
                <Field label="Marks per question" htmlFor="ai-marks">
                  <Input id="ai-marks" type="number" min={0} max={1000} value={marks} onChange={(e) => setMarks(Math.max(0, Number(e.target.value) || 0))} />
                </Field>
                <Field label="Total questions" htmlFor="ai-count">
                  <Input id="ai-count" type="number" min={1} max={60} value={count} onChange={(e) => setCount(Math.min(60, Math.max(1, Math.round(Number(e.target.value) || 1))))} />
                </Field>
                <Field label="Language" htmlFor="ai-language">
                  <Input id="ai-language" value={language} onChange={(e) => setLanguage(e.target.value)} maxLength={60} placeholder="English" />
                </Field>
                <div className="sm:col-span-2">
                  <p className="mb-1.5 text-[13px] font-medium text-foreground">Question types</p>
                  <div className="flex flex-wrap gap-x-4 gap-y-2">
                    {AI_QUESTION_TYPES.map((t) => (
                      <Checkbox
                        key={t}
                        checked={types.includes(t)}
                        onChange={(on) => setTypes((x) => (on ? [...x, t] : x.filter((y) => y !== t)))}
                        label={QUESTION_TYPE_MAP[t].label}
                      />
                    ))}
                  </div>
                </div>
                <Field label="Extra instructions" htmlFor="ai-instructions" className="sm:col-span-2">
                  <Textarea
                    id="ai-instructions"
                    rows={2}
                    value={instructions}
                    onChange={(e) => setInstructions(e.target.value)}
                    maxLength={2000}
                    placeholder="Focus on chapter 3, avoid repetition, include worked solutions…"
                    className="min-h-16 text-sm"
                  />
                </Field>
              </div>
            )}
            <Textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
              placeholder="e.g. Make 10 MCQs and 5 short questions with marks from the attached chapter"
              aria-label="Prompt"
              className="min-h-16"
            />
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileRef}
                type="file"
                accept="application/pdf,image/jpeg,image/png,image/gif,image/webp,image/bmp"
                multiple
                className="hidden"
                aria-label="Attach PDF or image files"
                onChange={(e) => void onFiles(e.target.files)}
              />
              <IconButton variant="secondary" aria-label="Attach files" loading={attaching} onClick={() => fileRef.current?.click()}>
                <Paperclip aria-hidden />
              </IconButton>
              <Button variant="ghost" size="sm" aria-expanded={showOptions} onClick={() => setShowOptions((v) => !v)}>
                <SlidersHorizontal aria-hidden /> Options
              </Button>
              <div className="ml-auto flex items-center gap-3">
                <Switch checked={questionMode} onChange={setQuestionMode} label={<span className="text-xs text-muted">Question drafts</span>} />
                <Button loading={sending} disabled={!selectedId || (!input.trim() && attachments.length === 0)} onClick={() => void send()}>
                  <Send aria-hidden /> Send
                </Button>
              </div>
            </div>
          </Card>
        </>
      )}

      <ProviderManager open={managerOpen} onClose={() => setManagerOpen(false)} providers={providers} onChanged={list.refresh} />
    </>
  );
}

export default AiStudioPage;