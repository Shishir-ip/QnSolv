import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Ban, CircleCheck, FileText, KeyRound, LibraryBig, LogOut, RefreshCw, ShieldBan, Trash2, Users } from 'lucide-react';
import type { AdminUserDetailResponse } from '@shared/api-contract';
import { apiGet, apiPost } from '@/api/client';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, StatCard } from '@/components/ui/Card';
import { Field, Textarea } from '@/components/ui/Field';
import { Skeleton } from '@/components/ui/Navigation';
import { PageHeader } from '@/components/kit/PageHeader';
import { formatDateTime, formatPercent, formatRelative } from '@/lib/format';
import { useAsync, useDocumentTitle } from '@/lib/hooks';
import { useAuth } from '@/stores/authStore';
import { confirm } from '@/stores/confirmStore';
import { describeError, toast } from '@/stores/toastStore';
import { DataError, ExamBadge, Loading, Metric, SectionCard, SubmissionBadge } from '@/features/teacher/lib/ui';
import type { ExamStatus, SubmissionStatus } from '@shared/types';

/** Full profile + activity + moderation controls for one account. */
export function AdminUserDetailPage() {
  const { uid = '' } = useParams();
  const navigate = useNavigate();
  const me = useAuth((s) => s.record);
  useDocumentTitle('User · Admin');

  const detail = useAsync<AdminUserDetailResponse>(
    () => apiGet<AdminUserDetailResponse>(`/api/admin/user?uid=${encodeURIComponent(uid)}`, { timeoutMs: 30_000 }),
    [uid],
  );
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const data = detail.data;
  const isSelf = me?.uid === uid;

  const run = async (action: 'ban' | 'unban' | 'revoke' | 'delete') => {
    if (!data) return;
    const label = data.user.name || data.user.email || uid;
    if (action === 'ban') {
      const ok = await confirm({
        title: `Suspend ${label}?`,
        description: 'They are signed out of every device and lose all access until you lift the suspension. Their data is kept.',
        confirmLabel: 'Suspend account',
        destructive: true,
        icon: ShieldBan,
      });
      if (!ok) return;
    } else if (action === 'revoke') {
      const ok = await confirm({
        title: `Sign ${label} out everywhere?`,
        description: 'Every active session ends immediately. They can sign in again with their password or Google account.',
        confirmLabel: 'End all sessions',
        icon: KeyRound,
      });
      if (!ok) return;
    } else if (action === 'delete') {
      const ok = await confirm({
        title: `Permanently delete ${label}?`,
        description: 'Removes the sign-in, profile, exams they teach, their attempts, results, roster and bank. This cannot be undone.',
        confirmLabel: 'Delete forever',
        destructive: true,
        typedConfirmation: 'DELETE',
        icon: Trash2,
      });
      if (!ok) return;
    }

    setBusy(action);
    try {
      await apiPost('/api/admin/user-action', { uid, action, reason: reason.trim() || undefined });
      if (action === 'delete') {
        toast.success('Account deleted', `${label} and all their data were removed.`);
        navigate('/admin/users');
        return;
      }
      toast.success(
        action === 'ban' ? 'Account suspended' : action === 'unban' ? 'Suspension lifted' : 'Sessions ended',
        action === 'ban' ? `${label} can no longer use QnSolv.` : action === 'unban' ? `${label} can sign in again.` : `${label} was signed out of all devices.`,
      );
      setReason('');
      await detail.refresh();
    } catch (err) {
      toast.error('Action failed', describeError(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <PageHeader
        title={data?.user.name || 'User profile'}
        description={
          <Link to="/admin/users" className="inline-flex items-center gap-1 text-muted transition-colors hover:text-foreground">
            <ArrowLeft className="size-3.5" aria-hidden /> All users
          </Link>
        }
        actions={
          <Button variant="secondary" onClick={() => void detail.refresh()} loading={detail.loading}>
            <RefreshCw aria-hidden /> Refresh
          </Button>
        }
      />

      {detail.error && !data && <DataError message={detail.error} onRetry={() => void detail.refresh()} title="Could not load this profile" />}
      {!data && !detail.error && (
        <Loading label="Loading profile">
          <Skeleton className="h-40 rounded-xl" />
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-24 rounded-xl" />
            ))}
          </div>
        </Loading>
      )}

      {data && (
        <>
          <Card className="p-5">
            <div className="flex flex-wrap items-center gap-4">
              <Avatar name={data.user.name || data.user.email || '?'} src={data.user.photoURL} size="xl" />
              <div className="min-w-0 flex-1 basis-52">
                <p className="truncate text-lg font-semibold text-foreground">{data.user.name || 'Unnamed account'}</p>
                <p className="truncate text-sm text-muted">
                  {data.user.username ? `@${data.user.username}` : 'No username'} · {data.user.email ?? 'No email'}
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Badge tone={data.user.role === 'teacher' ? 'info' : 'neutral'}>{data.user.role ?? 'no role'}</Badge>
                  {data.user.banned && (
                    <Badge tone="danger" dot>
                      Banned
                    </Badge>
                  )}
                  {!data.user.emailVerified && (
                    <Badge tone="warning" dot>
                      Unverified email
                    </Badge>
                  )}
                  {!data.user.onboarded && <Badge tone="neutral">Incomplete signup</Badge>}
                </div>
              </div>
            </div>
            <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4 border-t border-line pt-4 sm:grid-cols-4">
              <Metric label="Public ID">{data.user.publicId ? `#${data.user.publicId}` : '—'}</Metric>
              <Metric label="Sign-in method">{data.user.provider}</Metric>
              <Metric label="Platform">{data.user.platform}</Metric>
              <Metric label="App version">{data.user.appVersion ? `v${data.user.appVersion}` : '—'}</Metric>
              <Metric label="Joined">{formatDateTime(data.user.createdAt)}</Metric>
              <Metric label="Last active">{data.user.lastActiveAt ? formatRelative(data.user.lastActiveAt) : 'Never'}</Metric>
              <Metric label="Email verified">{data.user.emailVerified ? 'Yes' : 'No'}</Metric>
              <Metric label="Account ID">
                <span className="block max-w-40 truncate font-mono text-xs" title={data.user.uid}>
                  {data.user.uid}
                </span>
              </Metric>
            </dl>
          </Card>

          {data.ban && (
            <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3">
              <ShieldBan className="size-5 shrink-0 text-danger" aria-hidden />
              <div className="min-w-0 flex-1 basis-52">
                <p className="text-sm font-semibold text-danger">Suspended {data.ban.at ? formatRelative(data.ban.at) : ''}</p>
                <p className="mt-0.5 text-[13px] leading-5 text-muted">
                  {data.ban.reason || 'No reason recorded'} · by {data.ban.byName || 'the owner'}
                </p>
              </div>
              {!isSelf && (
                <Button variant="secondary" size="sm" onClick={() => void run('unban')} loading={busy === 'unban'}>
                  <CircleCheck aria-hidden /> Lift suspension
                </Button>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <StatCard label="Exams" value={data.counts.exams} hint={`${data.counts.publishedExams} published`} icon={FileText} />
            <StatCard label="Attempts" value={data.counts.submissions} hint="As a student" />
            <StatCard label="Roster" value={data.counts.roster} hint="Saved students" icon={Users} />
            <StatCard label="Bank" value={data.counts.bankItems} hint="Saved questions" icon={LibraryBig} />
            <StatCard label="Status" value={data.user.banned ? 'Banned' : 'Active'} tone={data.user.banned ? 'danger' : 'success'} icon={data.user.banned ? ShieldBan : CircleCheck} />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <SectionCard title="Recent exams" description="Exams this account teaches">
              {data.recentExams.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted">No exams yet.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {data.recentExams.map((exam) => (
                    <li key={exam.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
                      <div className="min-w-0 flex-1 basis-40">
                        <p className="truncate text-sm font-medium text-foreground">{exam.title}</p>
                        <p className="truncate text-xs text-muted">
                          {exam.subject || 'No subject'} · {exam.questionCount} questions · {exam.attempts} attempts
                        </p>
                      </div>
                      <ExamBadge status={exam.status as ExamStatus} />
                      <span className="w-24 shrink-0 text-right text-xs text-muted-2">{formatRelative(exam.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </SectionCard>

            <SectionCard title="Recent attempts" description="Exams this account took as a student">
              {data.recentSubmissions.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted">No attempts yet.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {data.recentSubmissions.map((sub) => (
                    <li key={sub.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
                      <div className="min-w-0 flex-1 basis-40">
                        <p className="truncate text-sm font-medium text-foreground">{sub.examTitle}</p>
                        <p className="truncate text-xs text-muted">{sub.submittedAt ? formatRelative(sub.submittedAt) : 'Not submitted'}</p>
                      </div>
                      <span className="text-sm font-medium text-foreground tabular">{sub.percent === null ? '—' : formatPercent(sub.percent)}</span>
                      <SubmissionBadge status={sub.status as SubmissionStatus} />
                    </li>
                  ))}
                </ul>
              )}
            </SectionCard>
          </div>

          {!isSelf && (
            <Card>
              <div className="border-b border-line p-5 pb-3">
                <h3 className="flex items-center gap-2 text-[15px] font-semibold text-foreground">
                  <ShieldBan className="size-4" aria-hidden /> Moderation
                </h3>
                <p className="mt-0.5 text-[13px] text-muted">Actions here are recorded in the activity log. The owner account cannot be moderated.</p>
              </div>
              <div className="space-y-4 p-5 pt-4">
                {!data.user.banned && (
                  <Field label="Suspension reason" htmlFor="ban-reason" hint={`${reason.length}/300 · shown in the audit log`}>
                    <Textarea
                      id="ban-reason"
                      value={reason}
                      onChange={(event) => setReason(event.target.value)}
                      maxLength={300}
                      rows={2}
                      placeholder="Cheating on the mid-term exam…"
                    />
                  </Field>
                )}
                <div className="flex flex-wrap gap-2">
                  {data.user.banned ? (
                    <Button variant="secondary" onClick={() => void run('unban')} loading={busy === 'unban'}>
                      <CircleCheck aria-hidden /> Lift suspension
                    </Button>
                  ) : (
                    <Button variant="danger" onClick={() => void run('ban')} loading={busy === 'ban'}>
                      <Ban aria-hidden /> Suspend account
                    </Button>
                  )}
                  <Button variant="secondary" onClick={() => void run('revoke')} loading={busy === 'revoke'}>
                    <LogOut aria-hidden /> Sign out all devices
                  </Button>
                  <Button variant="danger-ghost" onClick={() => void run('delete')} loading={busy === 'delete'} className="ml-auto">
                    <Trash2 aria-hidden /> Delete account…
                  </Button>
                </div>
              </div>
            </Card>
          )}
        </>
      )}
    </>
  );
}

export default AdminUserDetailPage;
