import { Link } from 'react-router-dom';
import { Activity, FileText, Megaphone, RefreshCw, ShieldBan, Users } from 'lucide-react';
import type { AdminStatsResponse } from '@shared/api-contract';
import { apiGet } from '@/api/client';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { StatCard } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Navigation';
import { PageHeader } from '@/components/kit/PageHeader';
import { formatDateTime, formatNumber, formatRelative, pluralize } from '@/lib/format';
import { useAsync, useDocumentTitle } from '@/lib/hooks';
import { cn } from '@/lib/cn';
import { DataError, Loading, SectionCard } from '@/features/teacher/lib/ui';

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

/** Admin console overview: site health at a glance, with doors into every management section. */
export function AdminPage() {
  useDocumentTitle('Admin overview');
  const stats = useAsync<AdminStatsResponse>(() => apiGet<AdminStatsResponse>('/api/admin/stats', { timeoutMs: 30_000 }), []);
  const data = stats.data;

  return (
    <>
      <PageHeader
        title="Overview"
        description={data ? `Site health · generated ${formatDateTime(data.generatedAt)}` : 'Site health — users, content and activity.'}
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
            <StatCard label="Suspended" value={formatNumber(data.users.banned)} hint="Banned accounts" icon={ShieldBan} tone={data.users.banned > 0 ? 'danger' : 'neutral'} />
            <StatCard label="Unverified emails" value={formatNumber(data.users.unverified)} hint="Accounts that never confirmed their email" tone={data.users.unverified > 0 ? 'warning' : 'neutral'} />
            <StatCard label="Signups (30 days)" value={formatNumber(data.signups.reduce((sum, day) => sum + day.count, 0))} hint="New accounts per day below" />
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

          <SectionCard
            title="Newest accounts"
            description="The last 8 signups — open a profile to inspect or moderate it"
            action={
              <Link
                to="/admin/users"
                className="hidden h-8 items-center rounded-md border border-line bg-surface px-3 text-[13px] font-medium text-foreground transition-colors hover:bg-surface-2 sm:inline-flex"
              >
                All users
              </Link>
            }
          >
            {data.recentUsers.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted">No accounts yet.</p>
            ) : (
              <ul className="divide-y divide-line">
                {data.recentUsers.map((row) => (
                  <li key={row.uid}>
                    <Link
                      to={`/admin/users/${row.uid}`}
                      className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md px-1 py-2.5 transition-colors hover:bg-surface-2"
                    >
                      <Avatar name={row.name || row.email || '?'} src={row.photoURL} size="sm" />
                      <div className="min-w-0 flex-1 basis-40">
                        <p className="truncate text-sm font-medium text-foreground">{row.name || 'Unnamed account'}</p>
                        <p className="truncate text-xs text-muted">{row.email ?? 'No email'}</p>
                      </div>
                      <Badge tone={row.role === 'teacher' ? 'info' : 'neutral'}>{row.role ?? 'no role'}</Badge>
                      <span className="w-24 shrink-0 text-right text-xs text-muted-2">{formatRelative(row.createdAt)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>

          <div className="grid gap-3 sm:grid-cols-3">
            {[
              { to: '/admin/users', label: 'Manage users', hint: 'Search, inspect, suspend or remove accounts', icon: Users },
              { to: '/admin/exams', label: 'Manage exams', hint: 'Review, unpublish or delete any exam', icon: FileText },
              { to: '/admin/announcements', label: 'Announcements', hint: 'Send an in-app message to everyone', icon: Megaphone },
            ].map(({ to, label, hint, icon: Icon }) => (
              <Link
                key={to}
                to={to}
                className="group rounded-xl border border-line bg-surface p-4 transition-colors hover:border-line-strong hover:bg-surface-2"
              >
                <Icon className="size-5 text-muted transition-colors group-hover:text-foreground" aria-hidden />
                <p className="mt-2 text-sm font-semibold text-foreground">{label}</p>
                <p className="mt-0.5 text-xs leading-5 text-muted">{hint}</p>
              </Link>
            ))}
          </div>
        </>
      )}
    </>
  );
}

export default AdminPage;
