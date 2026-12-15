import { useMemo, useState } from 'react';
import { Activity, FileText, Megaphone, RefreshCw, Send, Users } from 'lucide-react';
import type { AdminStatsResponse, BroadcastResponse } from '@shared/api-contract';
import { apiGet, apiPost } from '@/api/client';
import { useAuth } from '@/stores/authStore';
import { confirm } from '@/stores/confirmStore';
import { describeError, toast } from '@/stores/toastStore';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, StatCard } from '@/components/ui/Card';
import { Field, Input, Select, Textarea } from '@/components/ui/Field';
import { Skeleton } from '@/components/ui/Navigation';
import { PageHeader } from '@/components/kit/PageHeader';
import { formatDateTime, formatNumber, formatRelative, pluralize } from '@/lib/format';
import { useAsync, useDocumentTitle } from '@/lib/hooks';
import { cn } from '@/lib/cn';
import { DataError, Loading, SectionCard } from '@/features/teacher/lib/ui';

type Audience = 'all' | 'students' | 'teachers';

const AUDIENCE_LABEL: Record<Audience, string> = {
  all: 'Everyone',
  students: 'Students only',
  teachers: 'Teachers only',
};

function SignupsChart({ signups }: { signups: AdminStatsResponse['signups'] }) {
  const peak = Math.max(1, ...signups.map((day) => day.count));
  const total = signups.reduce((sum, day) => sum + day.count, 0);
  return (
    <div>
      <div className="flex h-28 items-end gap-[2px]" role="img" aria-label={`${pluralize(total, 'signup')} in the last 30 days`}>
        {signups.map((day) => (
          <div key={day.day} className="group relative flex-1">
            <div
              className={cn('w-full rounded-t-xs', day.count > 0 ? 'bg-ink group-hover:bg-ink-hover' : 'bg-surface-3')}
              style={{ height: `${Math.max(day.count > 0 ? 5 : 2, (day.count / peak) * 112)}px` }}
            />
            <span className="pointer-events-none absolute -top-7 left-1/2 z-10 -translate-x-1/2 rounded-md bg-ink px-1.5 py-0.5 text-[11px] whitespace-nowrap text-ink-foreground opacity-0 shadow-float transition-opacity group-hover:opacity-100">
              {day.count} · {day.day.slice(5)}
            </span>
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-[11px] text-muted-2">
        <span>{signups[0]?.day ?? ''}</span>
        <span>{signups[signups.length - 1]?.day ?? ''}</span>
      </div>
    </div>
  );
}

function AdminSkeleton() {
  return (
    <Loading label="Loading admin statistics">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <Skeleton key={i} className="h-28 rounded-xl" />
        ))}
      </div>
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-56 rounded-xl" />
        <Skeleton className="h-56 rounded-xl" />
      </div>
    </Loading>
  );
}

export function AdminPage() {
  useDocumentTitle('Admin');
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
      <PageHeader
        title="Admin"
        description={data ? `Owner dashboard · generated ${formatDateTime(data.generatedAt)}` : 'Owner dashboard — usage, content and announcements.'}
        actions={
          <Button variant="secondary" onClick={() => void stats.refresh()} loading={stats.loading}>
            <RefreshCw aria-hidden /> Refresh
          </Button>
        }
      />

      {stats.error && !data && <DataError message={stats.error} onRetry={() => void stats.refresh()} title="Could not load statistics" />}
      {!data && !stats.error && <AdminSkeleton />}

      {data && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatCard label="Users" value={formatNumber(data.users.total)} hint={`${formatNumber(data.users.students)} students · ${formatNumber(data.users.teachers)} teachers`} icon={Users} />
            <StatCard label="Active today" value={formatNumber(data.active.today)} hint={`${formatNumber(data.active.week)} this week · ${formatNumber(data.active.month)} this month`} icon={Activity} tone="info" />
            <StatCard label="Exams" value={formatNumber(data.content.exams)} hint={`${formatNumber(data.content.publishedExams)} published`} icon={FileText} />
            <StatCard label="Attempts" value={formatNumber(data.content.submissions)} hint={`${formatNumber(data.content.questions)} questions in banks/exams`} />
            <StatCard label="Unverified emails" value={formatNumber(data.users.unverified)} hint="Accounts that never confirmed their email" tone={data.users.unverified > 0 ? 'warning' : 'neutral'} />
            <StatCard label="Signups (30 days)" value={formatNumber(data.signups.reduce((sum, day) => sum + day.count, 0))} hint="New accounts per day below" />
            <StatCard label="Published share" value={data.content.exams > 0 ? `${Math.round((data.content.publishedExams / data.content.exams) * 100)}%` : '—'} hint="Exams that made it to students" tone="success" />
            <StatCard label="Attempts per exam" value={data.content.exams > 0 ? (data.content.submissions / data.content.exams).toFixed(1) : '—'} hint="Average across all exams" />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <SectionCard title="Signups" description="New accounts per day · last 30 days">
              <SignupsChart signups={data.signups} />
            </SectionCard>

            <SectionCard title="App versions" description="What your users are running (last 3,000 active accounts)">
              {data.versions.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted">No version data yet.</p>
              ) : (
                <ul className="space-y-2.5">
                  {data.versions.map((row) => {
                    const total = data.versions.reduce((sum, item) => sum + item.count, 0);
                    const pct = total > 0 ? Math.round((row.count / total) * 100) : 0;
                    return (
                      <li key={row.version} className="flex items-center gap-3">
                        <span className="w-20 shrink-0 truncate text-xs font-medium text-foreground tabular">v{row.version}</span>
                        <div className="h-3 flex-1 overflow-hidden rounded-xs bg-surface-3">
                          <div className="h-full rounded-xs bg-ink" style={{ width: `${pct}%` }} />
                        </div>
                        <span className="w-16 shrink-0 text-right text-xs text-muted tabular">
                          {formatNumber(row.count)} · {pct}%
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </SectionCard>
          </div>

          <SectionCard title="Newest accounts" description="The last 8 signups">
            {data.recentUsers.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted">No accounts yet.</p>
            ) : (
              <ul className="divide-y divide-line">
                {data.recentUsers.map((row) => (
                  <li key={row.uid} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
                    <Avatar name={row.name || row.email || '?'} size="sm" />
                    <div className="min-w-0 flex-1 basis-40">
                      <p className="truncate text-sm font-medium text-foreground">{row.name || 'Unnamed account'}</p>
                      <p className="truncate text-xs text-muted">{row.email ?? 'No email'}</p>
                    </div>
                    <Badge tone={row.role === 'teacher' ? 'info' : 'neutral'}>{row.role ?? 'no role'}</Badge>
                    <span className="w-24 shrink-0 text-right text-xs text-muted-2">{formatRelative(row.createdAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>

          <Card>
            <div className="border-b border-line p-5 pb-3">
              <h3 className="flex items-center gap-2 text-[15px] font-semibold text-foreground">
                <Megaphone className="size-4" aria-hidden /> Send an announcement
              </h3>
              <p className="mt-0.5 text-[13px] text-muted">
                Delivered as an in-app notification to {AUDIENCE_LABEL[audience].toLowerCase()} ({formatNumber(audienceCount)} users). Signed as {me?.name ?? 'the owner'}.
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
      )}
    </>
  );
}

export default AdminPage;