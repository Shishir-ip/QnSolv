import { Archive, Ban, CircleCheck, History, KeyRound, Megaphone, RefreshCw, Trash2, type LucideIcon } from 'lucide-react';
import type { AdminLogResponse } from '@shared/api-contract';
import { apiGet } from '@/api/client';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Navigation';
import { PageHeader } from '@/components/kit/PageHeader';
import { formatDateTime, formatRelative } from '@/lib/format';
import { useAsync, useDocumentTitle } from '@/lib/hooks';
import { DataError, FadeUp, Loading } from '@/features/teacher/lib/ui';

const ACTION_META: Record<string, { label: string; icon: LucideIcon; tone: string }> = {
  ban: { label: 'Suspended an account', icon: Ban, tone: 'text-danger' },
  unban: { label: 'Lifted a suspension', icon: CircleCheck, tone: 'text-success' },
  revoke: { label: 'Ended all sessions', icon: KeyRound, tone: 'text-warning' },
  delete: { label: 'Deleted an account', icon: Trash2, tone: 'text-danger' },
  exam_archive: { label: 'Unpublished an exam', icon: Archive, tone: 'text-warning' },
  exam_delete: { label: 'Deleted an exam', icon: Trash2, tone: 'text-danger' },
  broadcast: { label: 'Sent an announcement', icon: Megaphone, tone: 'text-info' },
};

/** The admin audit trail — who did what, when. */
export function AdminLogPage() {
  useDocumentTitle('Activity log · Admin');
  const log = useAsync<AdminLogResponse>(() => apiGet<AdminLogResponse>('/api/admin/log', { timeoutMs: 30_000 }), []);
  const entries = log.data?.entries ?? [];

  return (
    <>
      <PageHeader
        title="Activity log"
        description="Every moderation action, newest first. Entries are written by the server and cannot be edited."
        actions={
          <Button variant="secondary" onClick={() => void log.refresh()} loading={log.loading}>
            <RefreshCw aria-hidden /> Refresh
          </Button>
        }
      />

      {log.error && !log.data && <DataError message={log.error} onRetry={() => void log.refresh()} title="Could not load the activity log" />}
      {!log.data && !log.error && (
        <Loading label="Loading activity log">
          <div className="flex flex-col gap-2">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-16 rounded-xl" />
            ))}
          </div>
        </Loading>
      )}

      {log.data && entries.length === 0 && (
        <Card className="p-10 text-center">
          <History className="mx-auto size-8 text-muted-2" aria-hidden />
          <p className="mt-3 text-sm font-medium text-foreground">No admin actions yet</p>
          <p className="mt-1 text-xs text-muted">Suspensions, deletions, exam moderation and announcements will appear here.</p>
        </Card>
      )}

      {entries.length > 0 && (
        <ul className="flex flex-col gap-2">
          {entries.map((entry, index) => {
            const meta = ACTION_META[entry.action] ?? { label: entry.action, icon: History, tone: 'text-muted' };
            const Icon = meta.icon;
            return (
              <FadeUp key={entry.id} index={index} as="li">
                <Card className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3.5">
                  <span className={`grid size-9 shrink-0 place-items-center rounded-lg bg-surface-2 [&_svg]:size-4 ${meta.tone}`}>
                    <Icon aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1 basis-52">
                    <span className="block text-sm font-medium text-foreground">
                      {meta.label} · <span className="font-semibold">{entry.targetLabel}</span>
                    </span>
                    <span className="block truncate text-xs text-muted">{entry.detail}</span>
                  </span>
                  <span className="shrink-0 text-right text-xs text-muted-2">
                    <span className="block">{formatRelative(entry.at)}</span>
                    <span className="block">{formatDateTime(entry.at)} · {entry.actorName}</span>
                  </span>
                </Card>
              </FadeUp>
            );
          })}
        </ul>
      )}
    </>
  );
}

export default AdminLogPage;
