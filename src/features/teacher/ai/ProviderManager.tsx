import { useState } from 'react';
import { KeyRound, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import type { AiModelsResponse, AiProviderMutationResponse, AiProviderRow } from '@shared/api-contract';
import { api, apiPost } from '@/api/client';
import { Button, IconButton } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Field, Input, Select } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Overlay';
import { confirm } from '@/stores/confirmStore';
import { describeError, toast } from '@/stores/toastStore';

type Preset = 'gemini' | 'grok' | 'openrouter' | 'custom';

const PRESETS: Record<Preset, { label: string; baseUrl: string; model: string; steps: string[] }> = {
  gemini: {
    label: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/',
    model: 'gemini-2.0-flash',
    steps: [
      'Open aistudio.google.com/apikey and sign in with your Google account.',
      'Click “Create API key” and copy it.',
      'Keep the base URL below — Gemini understands the OpenAI API format.',
      'Use a model like gemini-2.0-flash, or save and press “Fetch models” to pick from the list.',
    ],
  },
  grok: {
    label: 'Grok (xAI)',
    baseUrl: 'https://api.x.ai/v1',
    model: 'grok-3',
    steps: [
      'Create an account at console.x.ai.',
      'Open API Keys, create a key and copy it.',
      'The base URL is https://api.x.ai/v1.',
      'Use a model like grok-3, or save and press “Fetch models”.',
    ],
  },
  openrouter: {
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'openai/gpt-4o-mini',
    steps: [
      'Sign up at openrouter.ai and open openrouter.ai/keys.',
      'Create a key and copy it.',
      'The base URL is https://openrouter.ai/api/v1.',
      'Any slug from openrouter.ai/models works, e.g. openai/gpt-4o-mini — or save and press “Fetch models”.',
    ],
  },
  custom: {
    label: 'Custom (OpenAI-compatible)',
    baseUrl: '',
    model: '',
    steps: [
      'Use any OpenAI-compatible API: OpenAI, Groq, Together, a local gateway…',
      'Set the base URL to the API root, usually ending in /v1.',
      'Paste the API key and a model slug.',
      'QnSolv calls {baseUrl}/chat/completions and {baseUrl}/models with your key — nothing is called from your browser.',
    ],
  },
};

interface ProviderForm {
  name: string;
  baseUrl: string;
  apiKey: string;
  model: string;
}

const formReady = (f: ProviderForm, keyRequired: boolean) =>
  f.name.trim().length > 0 && f.baseUrl.trim().length > 0 && f.model.trim().length > 0 && (!keyRequired || f.apiKey.trim().length > 0);

export interface ProviderManagerProps {
  open: boolean;
  onClose: () => void;
  providers: AiProviderRow[];
  onChanged: () => Promise<void>;
}

/** Add / edit / remove AI providers. Keys are written to the server and only ever shown masked. */
export function ProviderManager({ open, onClose, providers, onChanged }: ProviderManagerProps) {
  const [preset, setPreset] = useState<Preset>('gemini');
  const [form, setForm] = useState<ProviderForm>({ name: PRESETS.gemini.label, baseUrl: PRESETS.gemini.baseUrl, apiKey: '', model: PRESETS.gemini.model });
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<ProviderForm>({ name: '', baseUrl: '', apiKey: '', model: '' });
  const [busy, setBusy] = useState<string | null>(null);
  const [models, setModels] = useState<string[]>([]);
  const [fetching, setFetching] = useState(false);

  const applyPreset = (p: Preset) => {
    setPreset(p);
    setForm({ name: PRESETS[p].label, baseUrl: PRESETS[p].baseUrl, apiKey: '', model: PRESETS[p].model });
  };

  const add = async () => {
    if (!formReady(form, true)) return;
    setAdding(true);
    try {
      await apiPost<AiProviderMutationResponse>('/api/ai/providers', {
        name: form.name.trim(),
        baseUrl: form.baseUrl.trim(),
        apiKey: form.apiKey.trim(),
        model: form.model.trim(),
      });
      toast.success('Provider added', `“${form.name.trim()}” is ready. Use “Fetch models” in Edit to pick a model from its list.`);
      setForm((f) => ({ ...f, apiKey: '' }));
      await onChanged();
    } catch (err) {
      toast.error('Could not add the provider', describeError(err));
    } finally {
      setAdding(false);
    }
  };

  const startEdit = (row: AiProviderRow) => {
    setEditingId(row.id);
    setEditForm({ name: row.name, baseUrl: row.baseUrl, apiKey: '', model: row.model });
    setModels([]);
  };

  const saveEdit = async () => {
    if (!editingId || !formReady(editForm, false)) return;
    setBusy(`${editingId}:save`);
    try {
      await api<AiProviderMutationResponse>('/api/ai/provider', {
        method: 'PATCH',
        body: {
          id: editingId,
          name: editForm.name.trim(),
          baseUrl: editForm.baseUrl.trim(),
          model: editForm.model.trim(),
          ...(editForm.apiKey.trim() ? { apiKey: editForm.apiKey.trim() } : {}),
        },
      });
      toast.success('Provider updated', `“${editForm.name.trim()}” was saved.`);
      setEditingId(null);
      await onChanged();
    } catch (err) {
      toast.error('Could not update the provider', describeError(err));
    } finally {
      setBusy(null);
    }
  };

  const remove = async (row: AiProviderRow) => {
    const ok = await confirm({
      title: `Remove “${row.name}”?`,
      description: 'The stored API key is deleted from the server. Existing exams are not affected.',
      confirmLabel: 'Remove provider',
      destructive: true,
      icon: Trash2,
    });
    if (!ok) return;
    setBusy(`${row.id}:delete`);
    try {
      await api<AiProviderMutationResponse>('/api/ai/provider', { method: 'DELETE', body: { id: row.id } });
      toast.success('Provider removed', `“${row.name}” was disconnected.`);
      if (editingId === row.id) setEditingId(null);
      await onChanged();
    } catch (err) {
      toast.error('Could not remove the provider', describeError(err));
    } finally {
      setBusy(null);
    }
  };

  const fetchModels = async () => {
    if (!editingId) return;
    setFetching(true);
    try {
      const res = await apiPost<AiModelsResponse>('/api/ai/models', { providerId: editingId }, { timeoutMs: 20_000 });
      setModels(res.models);
      toast.success('Models fetched', `${res.models.length} models available — pick one below or keep typing your own.`);
    } catch (err) {
      toast.error('Could not fetch models', describeError(err));
    } finally {
      setFetching(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="AI providers"
      description="Keys are stored on the QnSolv server, used only for your requests, and never shown to students or other teachers."
      size="lg"
    >
      <div className="space-y-5">
        <div className="divide-y divide-line rounded-lg border border-line">
          {providers.length === 0 && <p className="p-4 text-sm text-muted">No providers yet. Add one below.</p>}
          {providers.map((row) => (
            <div key={row.id} className="space-y-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
                    <span className="truncate">{row.name}</span>
                    <Badge>{row.model}</Badge>
                  </p>
                  <p className="mt-0.5 truncate text-xs text-muted">
                    {row.baseUrl} · key •••• {row.keyLast4}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="secondary" size="sm" onClick={() => (editingId === row.id ? setEditingId(null) : startEdit(row))}>
                    <Pencil aria-hidden /> Edit
                  </Button>
                  <IconButton variant="danger-ghost" size="icon-sm" aria-label={`Remove ${row.name}`} loading={busy === `${row.id}:delete`} onClick={() => void remove(row)}>
                    <Trash2 aria-hidden />
                  </IconButton>
                </div>
              </div>

              {editingId === row.id && (
                <div className="space-y-3 rounded-lg border border-line bg-surface-2/40 p-3" data-testid="provider-edit-form">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Name" htmlFor={`ai-edit-name-${row.id}`}>
                      <Input id={`ai-edit-name-${row.id}`} value={editForm.name} onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))} maxLength={60} />
                    </Field>
                    <Field label="Base URL" htmlFor={`ai-edit-base-${row.id}`}>
                      <Input id={`ai-edit-base-${row.id}`} value={editForm.baseUrl} onChange={(e) => setEditForm((f) => ({ ...f, baseUrl: e.target.value }))} maxLength={300} autoComplete="off" />
                    </Field>
                    <Field label="API key" htmlFor={`ai-edit-key-${row.id}`} hint="Leave blank to keep the current key.">
                      <Input id={`ai-edit-key-${row.id}`} type="password" value={editForm.apiKey} onChange={(e) => setEditForm((f) => ({ ...f, apiKey: e.target.value }))} placeholder="••••••••" autoComplete="off" />
                    </Field>
                    <Field label="Model" htmlFor={`ai-edit-model-${row.id}`}>
                      <div className="flex gap-2">
                        <Input id={`ai-edit-model-${row.id}`} value={editForm.model} onChange={(e) => setEditForm((f) => ({ ...f, model: e.target.value }))} maxLength={120} autoComplete="off" />
                        <Button variant="secondary" loading={fetching} onClick={() => void fetchModels()}>
                          <RefreshCw aria-hidden /> Fetch models
                        </Button>
                      </div>
                    </Field>
                  </div>
                  {models.length > 0 && (
                    <Field label="Available models" htmlFor={`ai-models-${row.id}`}>
                      <Select id={`ai-models-${row.id}`} value="" onChange={(e) => e.target.value && setEditForm((f) => ({ ...f, model: e.target.value }))}>
                        <option value="">Pick a model…</option>
                        {models.map((id) => (
                          <option key={id} value={id}>
                            {id}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  )}
                  <div className="flex justify-end gap-2">
                    <Button variant="secondary" size="sm" onClick={() => setEditingId(null)}>
                      Cancel
                    </Button>
                    <Button size="sm" loading={busy === `${row.id}:save`} disabled={!formReady(editForm, false)} onClick={() => void saveEdit()}>
                      <KeyRound aria-hidden /> Save changes
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="space-y-3" data-testid="provider-add-form">
          <h3 className="flex items-center gap-2 text-[15px] font-semibold text-foreground">
            <Plus className="size-4" aria-hidden /> Add a provider
          </h3>
          <Field label="Preset" htmlFor="ai-preset">
            <Select id="ai-preset" value={preset} onChange={(e) => applyPreset(e.target.value as Preset)}>
              {(Object.keys(PRESETS) as Preset[]).map((p) => (
                <option key={p} value={p}>
                  {PRESETS[p].label}
                </option>
              ))}
            </Select>
          </Field>
          <ol className="list-decimal space-y-1 rounded-lg border border-line bg-surface-2/40 p-4 pl-8 text-[13px] leading-6 text-muted">
            {PRESETS[preset].steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name" htmlFor="ai-add-name">
              <Input id="ai-add-name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} maxLength={60} placeholder="My Gemini" />
            </Field>
            <Field label="Base URL" htmlFor="ai-add-base" hint="OpenAI-compatible API root, e.g. https://api.example.com/v1">
              <Input id="ai-add-base" value={form.baseUrl} onChange={(e) => setForm((f) => ({ ...f, baseUrl: e.target.value }))} maxLength={300} placeholder="https://…/v1" autoComplete="off" />
            </Field>
            <Field label="API key" htmlFor="ai-add-key" hint="Stored server-side only — shown masked after saving.">
              <Input id="ai-add-key" type="password" value={form.apiKey} onChange={(e) => setForm((f) => ({ ...f, apiKey: e.target.value }))} placeholder="Paste your API key" autoComplete="off" />
            </Field>
            <Field label="Model" htmlFor="ai-add-model" hint="Type a slug, or save and use “Fetch models” in Edit.">
              <Input id="ai-add-model" value={form.model} onChange={(e) => setForm((f) => ({ ...f, model: e.target.value }))} maxLength={120} placeholder="e.g. gemini-2.0-flash" autoComplete="off" />
            </Field>
          </div>
          <div className="flex justify-end">
            <Button loading={adding} disabled={!formReady(form, true)} onClick={() => void add()}>
              <Plus aria-hidden /> Add provider
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}