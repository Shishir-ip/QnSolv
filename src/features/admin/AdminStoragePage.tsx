import { useState } from 'react';
import { FlaskConical, HardDrive, KeyRound, Plus, RefreshCw, Trash2 } from 'lucide-react';
import type { StorageActionResponse, StorageListResponse, StorageProviderRow } from '@shared/api-contract';
import { apiGet, apiPost } from '@/api/client';
import { Button, IconButton } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Field, Input, Select } from '@/components/ui/Field';
import { Switch } from '@/components/ui/Controls';
import { PageHeader } from '@/components/kit/PageHeader';
import { formatRelative } from '@/lib/format';
import { useAsync, useDocumentTitle } from '@/lib/hooks';
import { confirm } from '@/stores/confirmStore';
import { describeError, toast } from '@/stores/toastStore';

type Preset = 'b2' | 'r2' | 'custom';

const PRESET_LABEL: Record<Preset, string> = { b2: 'Backblaze B2', r2: 'Cloudflare R2', custom: 'Custom S3' };

const SETUP_STEPS: Record<Preset, string[]> = {
  b2: [
    'Create a free account at backblaze.com (no card needed) and open B2 Cloud Storage.',
    'Create a bucket — Private is fine (no card or fee needed; QnSolv signs every playback link). Note the bucket name and region (e.g. us-west-004).',
    'Under Application Keys, add a key with readFiles + writeFiles + deleteFiles access to that bucket. Copy the keyID and applicationKey.',
    'Paste them below. QnSolv runs a write/read/delete probe before saving, so you know it works.',
  ],
  r2: [
    'In the Cloudflare dashboard open R2 (free tier, card required) and create a bucket.',
    'Bucket → Settings → Public access: copy the r2.dev URL (https://pub-….r2.dev) — it identifies the bucket; files can stay private.',
    'R2 → Manage R2 API Tokens: create a token with Object Read & Write. Copy the Access Key ID and Secret Access Key.',
    'Paste the account endpoint (https://<account-id>.r2.cloudflarestorage.com), region "auto", and the r2.dev URL below.',
  ],
  custom: [
    'Use any S3-compatible service (MinIO, Wasabi, …). The bucket can be private — QnSolv signs every playback link.',
    'Create a key with object read/write/delete access to the bucket.',
    'Paste the https endpoint, region, bucket and keys below. The playback base must be a B2 or R2 host — those are the hosts students are allowed to play media from.',
  ],
};

interface FormState {
  name: string;
  preset: Preset;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  endpoint: string;
  publicBase: string;
}

const EMPTY_FORM: FormState = {
  name: '',
  preset: 'b2',
  region: 'us-west-004',
  bucket: '',
  accessKeyId: '',
  secretAccessKey: '',
  endpoint: '',
  publicBase: '',
};

/** Connect S3-compatible buckets (Backblaze B2 / Cloudflare R2) that host question audio/video. */
export function AdminStoragePage() {
  useDocumentTitle('Storage · Admin');
  const list = useAsync<StorageListResponse>(() => apiGet<StorageListResponse>('/api/admin/storage', { timeoutMs: 30_000 }), []);

  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [editKeys, setEditKeys] = useState({ accessKeyId: '', secretAccessKey: '' });

  const providers = list.data?.providers ?? [];
  const max = list.data?.maxProviders ?? 10;
  const set = (patch: Partial<FormState>) => setForm((f) => ({ ...f, ...patch }));

  const add = async () => {
    if (!form.name.trim() || !form.bucket.trim() || !form.accessKeyId.trim() || !form.secretAccessKey.trim()) {
      toast.warning('Fill in the required fields', 'Name, bucket, Key ID and Secret are required.');
      return;
    }
    setAdding(true);
    try {
      await apiPost<StorageActionResponse>('/api/admin/storage', {
        action: 'add',
        name: form.name.trim(),
        preset: form.preset,
        region: form.region.trim(),
        bucket: form.bucket.trim(),
        accessKeyId: form.accessKeyId.trim(),
        secretAccessKey: form.secretAccessKey.trim(),
        ...(form.endpoint.trim() ? { endpoint: form.endpoint.trim() } : {}),
        ...(form.publicBase.trim() ? { publicBase: form.publicBase.trim() } : {}),
      });
      toast.success('Storage bucket connected', `“${form.name.trim()}” passed the connection test and is ready for audio/video.`);
      setForm(EMPTY_FORM);
      await list.refresh();
    } catch (err) {
      toast.error('Could not connect the bucket', describeError(err));
    } finally {
      setAdding(false);
    }
  };

  const toggle = async (row: StorageProviderRow, enabled: boolean) => {
    setBusy(`${row.id}:toggle`);
    try {
      await apiPost<StorageActionResponse>('/api/admin/storage', { action: 'toggle', id: row.id, enabled });
      if (enabled) toast.success('Active storage switched', `New uploads now go to “${row.name}”.`);
      await list.refresh();
    } catch (err) {
      toast.error('Could not update the bucket', describeError(err));
    } finally {
      setBusy(null);
    }
  };

  const test = async (row: StorageProviderRow) => {
    setBusy(`${row.id}:test`);
    try {
      await apiPost<StorageActionResponse>('/api/admin/storage', { action: 'test', id: row.id });
      toast.success('Connection OK', `“${row.name}” passed the write/read/delete probe.`);
    } catch (err) {
      toast.error('Connection test failed', describeError(err));
    } finally {
      setBusy(null);
    }
  };

  const saveKeys = async (row: StorageProviderRow) => {
    if (!editKeys.accessKeyId.trim() || !editKeys.secretAccessKey.trim()) {
      toast.warning('Paste both keys', 'Enter the new Key ID and Secret to replace the current ones.');
      return;
    }
    setBusy(`${row.id}:update`);
    try {
      await apiPost<StorageActionResponse>('/api/admin/storage', {
        action: 'update',
        id: row.id,
        accessKeyId: editKeys.accessKeyId.trim(),
        secretAccessKey: editKeys.secretAccessKey.trim(),
      });
      toast.success('Keys replaced', `“${row.name}” re-tested successfully with the new keys.`);
      setEditing(null);
      setEditKeys({ accessKeyId: '', secretAccessKey: '' });
      await list.refresh();
    } catch (err) {
      toast.error('Could not replace the keys', describeError(err));
    } finally {
      setBusy(null);
    }
  };

  const remove = async (row: StorageProviderRow) => {
    const ok = await confirm({
      title: `Remove “${row.name}”?`,
      description: 'New uploads stop using this bucket. Clips already attached to questions keep playing.',
      confirmLabel: 'Remove bucket',
      destructive: true,
      icon: Trash2,
    });
    if (!ok) return;
    setBusy(`${row.id}:delete`);
    try {
      await apiPost<StorageActionResponse>('/api/admin/storage', { action: 'delete', id: row.id });
      toast.success('Storage bucket removed', `“${row.name}” was disconnected.`);
      await list.refresh();
    } catch (err) {
      toast.error('Could not remove the bucket', describeError(err));
    } finally {
      setBusy(null);
    }
  };

  const needsEndpoint = form.preset !== 'b2';

  return (
    <>
      <PageHeader
        title="Storage"
        description="S3-compatible buckets (Backblaze B2 or Cloudflare R2) that host audio and video clips attached to exam questions. The enabled bucket is used for uploads — switch any time."
        actions={
          <Button variant="secondary" onClick={() => void list.refresh()} loading={list.loading}>
            <RefreshCw aria-hidden /> Refresh
          </Button>
        }
      />

      <Card>
        <div className="border-b border-line p-5 pb-3">
          <h3 className="flex items-center gap-2 text-[15px] font-semibold text-foreground">
            <HardDrive className="size-4" aria-hidden /> Connected buckets
          </h3>
          <p className="mt-0.5 text-[13px] text-muted">{providers.length} of {max} buckets connected.</p>
        </div>
        <div className="divide-y divide-line">
          {providers.length === 0 && (
            <p className="p-5 text-sm text-muted">No storage bucket yet. Connect one below so teachers can attach audio and video.</p>
          )}
          {providers.map((row) => (
            <div key={row.id} className="flex flex-col gap-3 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
                    <span className="truncate">{row.name}</span>
                    <Badge>{PRESET_LABEL[row.preset]}</Badge>
                    {row.enabled ? <Badge tone="success" dot>Active</Badge> : <Badge>Standby</Badge>}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-muted">
                    {row.bucket} · {row.region} · {row.endpointHost} · key •••• {row.keyIdLast4} · added {formatRelative(row.createdAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Switch
                    checked={row.enabled}
                    disabled={busy === `${row.id}:toggle`}
                    onChange={(enabled) => void toggle(row, enabled)}
                    label={<span className="sr-only">Use {row.name} for uploads</span>}
                  />
                  <Button variant="secondary" size="sm" loading={busy === `${row.id}:test`} onClick={() => void test(row)}>
                    <FlaskConical aria-hidden /> Test
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setEditing(editing === row.id ? null : row.id);
                      setEditKeys({ accessKeyId: '', secretAccessKey: '' });
                    }}
                  >
                    <KeyRound aria-hidden /> Edit keys
                  </Button>
                  <IconButton
                    variant="danger-ghost"
                    size="icon-sm"
                    aria-label={`Remove ${row.name}`}
                    loading={busy === `${row.id}:delete`}
                    onClick={() => void remove(row)}
                  >
                    <Trash2 aria-hidden />
                  </IconButton>
                </div>
              </div>
              {editing === row.id && (
                <div className="flex flex-wrap items-end gap-3 rounded-lg border border-line bg-surface-2/40 p-3">
                  <Field label="New Key ID" htmlFor={`keyid-${row.id}`} className="min-w-48 flex-1">
                    <Input
                      id={`keyid-${row.id}`}
                      value={editKeys.accessKeyId}
                      onChange={(e) => setEditKeys((k) => ({ ...k, accessKeyId: e.target.value }))}
                      placeholder="Paste the new Key ID"
                      autoComplete="off"
                    />
                  </Field>
                  <Field label="New Secret" htmlFor={`secret-${row.id}`} className="min-w-48 flex-1">
                    <Input
                      id={`secret-${row.id}`}
                      type="password"
                      value={editKeys.secretAccessKey}
                      onChange={(e) => setEditKeys((k) => ({ ...k, secretAccessKey: e.target.value }))}
                      placeholder="Paste the new Secret"
                      autoComplete="off"
                    />
                  </Field>
                  <Button size="sm" loading={busy === `${row.id}:update`} onClick={() => void saveKeys(row)}>
                    Save keys
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <div className="border-b border-line p-5 pb-3">
          <h3 className="flex items-center gap-2 text-[15px] font-semibold text-foreground">
            <Plus className="size-4" aria-hidden /> Connect a storage bucket
          </h3>
        </div>
        <div className="space-y-4 p-5 pt-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Provider" required htmlFor="storage-preset">
              <Select
                id="storage-preset"
                value={form.preset}
                onChange={(e) => {
                  const preset = e.target.value as Preset;
                  set({ preset, region: preset === 'r2' ? 'auto' : preset === 'b2' ? 'us-west-004' : '' });
                }}
              >
                <option value="b2">Backblaze B2 — free 10 GB, no card</option>
                <option value="r2">Cloudflare R2 — free 10 GB, zero egress fees</option>
                <option value="custom">Custom S3-compatible</option>
              </Select>
            </Field>
            <Field label="Bucket name" required htmlFor="storage-name" hint="A label for your reference, e.g. “Main media store”.">
              <Input id="storage-name" value={form.name} onChange={(e) => set({ name: e.target.value })} maxLength={60} placeholder="Main media store" />
            </Field>
          </div>

          <ol className="list-decimal space-y-1 rounded-lg border border-line bg-surface-2/40 p-4 pl-8 text-[13px] leading-6 text-muted">
            {SETUP_STEPS[form.preset].map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Bucket" required htmlFor="storage-bucket" hint="The exact bucket name in your provider.">
              <Input id="storage-bucket" value={form.bucket} onChange={(e) => set({ bucket: e.target.value })} maxLength={63} placeholder="qnsolv-media" autoComplete="off" />
            </Field>
            <Field label="Region" required htmlFor="storage-region" hint={form.preset === 'r2' ? 'Always "auto" for R2.' : 'e.g. us-west-004 (B2) or us-east-1.'}>
              <Input id="storage-region" value={form.region} onChange={(e) => set({ region: e.target.value })} maxLength={40} placeholder={form.preset === 'r2' ? 'auto' : 'us-west-004'} autoComplete="off" />
            </Field>
            <Field label="Key ID / Access Key ID" required htmlFor="storage-keyid">
              <Input id="storage-keyid" value={form.accessKeyId} onChange={(e) => set({ accessKeyId: e.target.value })} maxLength={200} placeholder="Paste the Key ID" autoComplete="off" />
            </Field>
            <Field label="Secret / Application Key" required htmlFor="storage-secret" hint="Stored server-side only — never shown again after saving.">
              <Input id="storage-secret" type="password" value={form.secretAccessKey} onChange={(e) => set({ secretAccessKey: e.target.value })} maxLength={200} placeholder="Paste the Secret" autoComplete="off" />
            </Field>
            <Field
              label={needsEndpoint ? 'Endpoint URL (required)' : 'Endpoint URL (optional)'}
              htmlFor="storage-endpoint"
              hint={form.preset === 'b2' ? 'Leave empty to use s3.<region>.backblazeb2.com automatically.' : 'https://<account-id>.r2.cloudflarestorage.com or your service endpoint.'}
            >
              <Input id="storage-endpoint" value={form.endpoint} onChange={(e) => set({ endpoint: e.target.value })} maxLength={300} placeholder="https://…" autoComplete="off" />
            </Field>
            <Field
              label={needsEndpoint ? 'Playback base (required)' : 'Playback base (optional)'}
              htmlFor="storage-public"
              hint={form.preset === 'b2' ? 'Leave empty to use the bucket URL automatically.' : 'The r2.dev URL (https://pub-….r2.dev). Files can stay private — playback links are signed.'}
            >
              <Input id="storage-public" value={form.publicBase} onChange={(e) => set({ publicBase: e.target.value })} maxLength={300} placeholder="https://…" autoComplete="off" />
            </Field>
          </div>
          <div className="flex justify-end">
            <Button
              onClick={() => void add()}
              loading={adding}
              disabled={!form.name.trim() || !form.bucket.trim() || !form.accessKeyId.trim() || !form.secretAccessKey.trim() || providers.length >= max}
            >
              <Plus aria-hidden /> Test &amp; connect bucket
            </Button>
          </div>
        </div>
      </Card>
    </>
  );
}

export default AdminStoragePage;