import { useMemo, useState } from 'react';
import { Megaphone, Send } from 'lucide-react';
import type { AdminStatsResponse, BroadcastResponse } from '@shared/api-contract';
import { apiGet, apiPost } from '@/api/client';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Field, Input, Select, Textarea } from '@/components/ui/Field';
import { PageHeader } from '@/components/kit/PageHeader';
import { formatNumber, pluralize } from '@/lib/format';
import { useAsync, useDocumentTitle } from '@/lib/hooks';
import { useAuth } from '@/stores/authStore';
import { confirm } from '@/stores/confirmStore';
import { describeError, toast } from '@/stores/toastStore';

type Audience = 'all' | 'students' | 'teachers';

const AUDIENCE_LABEL: Record<Audience, string> = {
  all: 'Everyone',
  students: 'Students only',
  teachers: 'Teachers only',
};

/** Send an in-app announcement to everyone or one role. */
export function AdminBroadcastPage() {
  useDocumentTitle('Announcements · Admin');
  const me = useAuth((s) => s.record);
  const stats = useAsync<AdminStatsResponse>(() => apiGet<AdminStatsResponse>('/api/admin/stats', { timeoutMs: 30_000 }), []);

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [audience, setAudience] = useState<Audience>('all');
  const [sending, setSending] = useState(false);

  const data = stats.data;
  const audienceCount = useMemo(() => {
    if (!data) return 0;
    if (audience === 'students') return data.users.students;
    if (audience === 'teachers') return data.users.teachers;
    return data.users.total;
  }, [data, audience]);

  const send = async () => {
    const cleanTitle = title.trim();
    const cleanBody = body.trim();
    if (!cleanTitle || !cleanBody) {
      toast.warning('Fill in both fields', 'An announcement needs a title and a message.');
      return;
    }
    const ok = await confirm({
      title: `Send to ${AUDIENCE_LABEL[audience].toLowerCase()}?`,
      description: `“${cleanTitle}” will be delivered to ${pluralize(audienceCount, 'user')} as an in-app notification.`,
      confirmLabel: 'Send announcement',
      icon: Megaphone,
    });
    if (!ok) return;
    setSending(true);
    try {
      const result = await apiPost<BroadcastResponse>('/api/admin/broadcast', { title: cleanTitle, body: cleanBody, audience });
      toast.success(`Sent to ${pluralize(result.sent, 'user')}`);
      setTitle('');
      setBody('');
    } catch (err) {
      toast.error('Could not send the announcement', describeError(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <PageHeader title="Announcements" description="Delivered as in-app notifications. Every send is recorded in the activity log." />

      <Card>
        <div className="border-b border-line p-5 pb-3">
          <h3 className="flex items-center gap-2 text-[15px] font-semibold text-foreground">
            <Megaphone className="size-4" aria-hidden /> Send an announcement
          </h3>
          <p className="mt-0.5 text-[13px] text-muted">
            To {AUDIENCE_LABEL[audience].toLowerCase()} ({formatNumber(audienceCount)} users). Signed as {me?.name ?? 'the owner'}.
          </p>
        </div>
        <div className="space-y-4 p-5 pt-4">
          <Field label="Title" required htmlFor="broadcast-title" hint={`${title.length}/120`}>
            <Input id="broadcast-title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} placeholder="Scheduled maintenance on Sunday" />
          </Field>
          <Field label="Message" required htmlFor="broadcast-body" hint={`${body.length}/1000`}>
            <Textarea id="broadcast-body" value={body} onChange={(event) => setBody(event.target.value)} maxLength={1000} rows={4} placeholder="QnSolv will be briefly unavailable…" />
          </Field>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <Field label="Audience" htmlFor="broadcast-audience" className="w-full sm:w-56">
              <Select id="broadcast-audience" value={audience} onChange={(event) => setAudience(event.target.value as Audience)}>
                <option value="all">Everyone</option>
                <option value="students">Students only</option>
                <option value="teachers">Teachers only</option>
              </Select>
            </Field>
            <Button onClick={() => void send()} loading={sending} disabled={!title.trim() || !body.trim()}>
              <Send aria-hidden /> Send announcement
            </Button>
          </div>
        </div>
      </Card>
    </>
  );
}

export default AdminBroadcastPage;
