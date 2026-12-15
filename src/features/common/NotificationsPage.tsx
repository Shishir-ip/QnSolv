import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { limit, onSnapshot, orderBy, query, type QueryDocumentSnapshot } from 'firebase/firestore';
import {
  AlarmClock,
  Bell,
  CheckCheck,
  ClipboardCheck,
  FileText,
  Info,
  Megaphone,
  Pencil,
  Sparkles,
  Trash2,
  WifiOff,
  type LucideIcon,
} from 'lucide-react';
import type { AppNotification, NotificationType } from '@shared/types';
import { col } from '@/data/paths';
import { clearNotifications, markAllRead, markRead, removeNotification } from '@/data/notifications';
import { useAuth } from '@/stores/authStore';
import { confirm } from '@/stores/confirmStore';
import { describeError, toast } from '@/stores/toastStore';
import { useNetwork } from '@/stores/netStore';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState, Skeleton, Tabs } from '@/components/ui/Navigation';
import { PageHeader } from '@/components/kit/PageHeader';
import { formatRelative } from '@/lib/format';
import { useDocumentTitle, useNow } from '@/lib/hooks';
import { cn } from '@/lib/cn';
import { links } from '@/features/teacher/lib/links';
import { DataError, FadeUp, Loading } from '@/features/teacher/lib/ui';

const TYPE_META: Record<NotificationType, { icon: LucideIcon; label: string }> = {
  exam_assigned: { icon: FileText, label: 'New exam' },
  exam_updated: { icon: Pencil, label: 'Exam updated' },
  exam_graded: { icon: ClipboardCheck, label: 'Marked' },
  exam_reminder: { icon: AlarmClock, label: 'Reminder' },
  welcome: { icon: Sparkles, label: 'Welcome' },
  announcement: { icon: Megaphone, label: 'Announcement' },
  system: { icon: Info, label: 'System' },
};

type Tab = 'all' | 'unread';

/** Where a notification leads, based on its payload and the reader's role. */
function targetOf(item: AppNotification, role: 'student' | 'teacher'): string | null {
  if (item.data.path) return item.data.path;
  if (item.data.examId) {
    if (role === 'teacher') return links.results(item.data.examId);
    if (item.data.submissionId) return `/student/exams/${item.data.examId}/result/${item.data.submissionId}`;
    return `/student/exams/${item.data.examId}`;
  }
  return null;
}

function ListSkeleton() {
  return (
    <Loading label="Loading notifications">
      <div className="space-y-2.5">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-20 rounded-xl" />
        ))}
      </div>
    </Loading>
  );
}

export function NotificationsPage() {
  useDocumentTitle('Notifications');
  const uid = useAuth((s) => s.user?.uid);
  const role = useAuth((s) => s.record?.role ?? 'student');
  const online = useNetwork((s) => s.online);
  const navigate = useNavigate();
  const now = useNow(30_000);

  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [tab, setTab] = useState<Tab>('all');
  const [busy, setBusy] = useState<'read' | 'clear' | null>(null);

  useEffect(() => {
    if (!uid) return;
    let active = true;
    setItems(null);
    setError(null);
    const stop = onSnapshot(
      query(col.notifications(uid), orderBy('createdAt', 'desc'), limit(100)),
      (snap) => {
        if (!active) return;
        setItems(snap.docs.map((doc: QueryDocumentSnapshot) => ({ id: doc.id, ...(doc.data() as Omit<AppNotification, 'id'>) })));
        setError(null);
      },
      (err) => {
        if (!active) return;
        setError(err.message || 'Your notifications could not be loaded.');
      },
    );
    return () => {
      active = false;
      stop();
    };
  }, [uid, attempt]);

  const unread = useMemo(() => (items ?? []).filter((item) => !item.read).length, [items]);
  const visible = useMemo(() => (tab === 'unread' ? (items ?? []).filter((item) => !item.read) : (items ?? [])), [items, tab]);

  const open = async (item: AppNotification) => {
    if (!uid) return;
    if (!item.read) {
      markRead(uid, item.id).catch((err) => toast.error('Could not mark as read', describeError(err)));
    }
    const target = targetOf(item, role);
    if (target) navigate(target);
  };

  const markEverythingRead = async () => {
    if (!uid || !items || unread === 0) return;
    setBusy('read');
    try {
      await markAllRead(uid, items);
      toast.success('All caught up', `${unread} notification${unread === 1 ? '' : 's'} marked as read.`);
    } catch (err) {
      toast.error('Could not mark notifications', describeError(err));
    } finally {
      setBusy(null);
    }
  };

  const clearAll = async () => {
    if (!uid || !items || items.length === 0) return;
    const ok = await confirm({
      title: 'Clear all notifications?',
      description: 'Every notification in your inbox will be permanently removed. This cannot be undone.',
      confirmLabel: 'Clear all',
      destructive: true,
      icon: Trash2,
    });
    if (!ok) return;
    setBusy('clear');
    try {
      await clearNotifications(uid, items);
      toast.success('Inbox cleared');
    } catch (err) {
      toast.error('Could not clear notifications', describeError(err));
    } finally {
      setBusy(null);
    }
  };

  const removeOne = async (item: AppNotification) => {
    if (!uid) return;
    try {
      await removeNotification(uid, item.id);
    } catch (err) {
      toast.error('Could not remove notification', describeError(err));
    }
  };

  return (
    <>
      <PageHeader
        title="Notifications"
        description={unread > 0 ? `${unread} unread` : 'Exam assignments, marking results and announcements.'}
        actions={
          items && items.length > 0 ? (
            <>
              <Button variant="secondary" onClick={() => void markEverythingRead()} disabled={unread === 0} loading={busy === 'read'}>
                <CheckCheck aria-hidden /> Mark all read
              </Button>
              <Button variant="ghost" onClick={() => void clearAll()} loading={busy === 'clear'} className="text-muted hover:text-danger">
                <Trash2 aria-hidden /> Clear all
              </Button>
            </>
          ) : undefined
        }
      />

      {!online && (
        <div role="status" className="flex items-center gap-3 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-foreground">
          <WifiOff className="size-4 shrink-0 text-warning" aria-hidden />
          You are offline. New notifications arrive when you reconnect.
        </div>
      )}

      {error && items === null && <DataError message={error} onRetry={() => setAttempt((n) => n + 1)} title="Could not load notifications" />}
      {items === null && !error && <ListSkeleton />}

      {items !== null && (
        <>
          <Tabs<Tab>
            ariaLabel="Notification filter"
            value={tab}
            onChange={setTab}
            items={[
              { value: 'all', label: 'All', count: items.length },
              { value: 'unread', label: 'Unread', count: unread },
            ]}
          />

          {visible.length === 0 ? (
            <Card>
              <EmptyState
                icon={Bell}
                title={tab === 'unread' ? 'No unread notifications' : 'You’re all caught up'}
                description={
                  tab === 'unread'
                    ? 'Everything has been read. Switch to All to see older notifications.'
                    : 'When a teacher assigns an exam or marks your work, it will appear here.'
                }
              />
            </Card>
          ) : (
            <ul className="space-y-2.5" aria-label="Notifications">
              {visible.map((item, index) => {
                const meta = TYPE_META[item.type] ?? TYPE_META.system;
                const Icon = meta.icon;
                const target = targetOf(item, role);
                return (
                  <FadeUp key={item.id} index={index} as="li">
                    <Card
                      className={cn(
                        'group flex items-start gap-3 p-4 transition-colors',
                        !item.read && 'border-foreground/25 bg-surface-2/60',
                        target && 'cursor-pointer hover:border-line-strong',
                      )}
                      onClick={target ? () => void open(item) : undefined}
                      role={target ? 'button' : undefined}
                      tabIndex={target ? 0 : undefined}
                      onKeyDown={
                        target
                          ? (event) => {
                              if (event.key === 'Enter' || event.key === ' ') {
                                event.preventDefault();
                                void open(item);
                              }
                            }
                          : undefined
                      }
                      aria-label={`${item.title}${item.read ? '' : ' (unread)'}`}
                    >
                      <span className={cn('grid size-9 shrink-0 place-items-center rounded-lg [&_svg]:size-4', item.read ? 'bg-surface-3 text-muted' : 'bg-ink text-ink-foreground')}>
                        <Icon aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <p className={cn('text-sm leading-5 text-foreground', !item.read && 'font-semibold')}>{item.title}</p>
                          {!item.read && <Badge tone="info" dot>New</Badge>}
                        </div>
                        {item.body && <p className="mt-0.5 line-clamp-2 text-[13px] leading-5 text-muted">{item.body}</p>}
                        <p className="mt-1 text-xs text-muted-2">
                          {meta.label}
                          {item.from ? ` · ${item.from.name}` : ''} · {formatRelative(item.createdAt, now)}
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-label={`Remove notification: ${item.title}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          void removeOne(item);
                        }}
                        className="grid size-8 shrink-0 place-items-center rounded-md text-muted-2 transition-colors hover:bg-danger-soft hover:text-danger [&_svg]:size-4"
                      >
                        <Trash2 aria-hidden />
                      </button>
                    </Card>
                  </FadeUp>
                );
              })}
            </ul>
          )}
        </>
      )}
    </>
  );
}

export default NotificationsPage;