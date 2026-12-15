import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { History } from 'lucide-react';
import { useAuth } from '@/stores/authStore';
import { Badge } from '@/components/ui/Badge';
import { buttonLinkClass } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState, Skeleton, Tabs } from '@/components/ui/Navigation';
import { PageHeader } from '@/components/kit/PageHeader';
import { formatDateTime, formatDuration, formatMarks, formatPercent } from '@/lib/format';
import { DataError, SearchInput } from '@/features/teacher/lib/ui';
import { LoadFailed } from './common';
import { useInbox, useStudentSubmissions } from './hooks';
import { useExamSettings } from './settingsCache';
import { resultPath, studentHomePath } from './paths';
import { visiblePercent } from './visibility';

type FilterTab = 'all' | 'graded' | 'pending' | 'submitted' | 'expired';

export function HistoryPage() {
  const uid = useAuth((s) => s.user?.uid);
  const inbox = useInbox(uid);
  const subs = useStudentSubmissions(uid);
  const examIds = useMemo(() => [...new Set((subs.data ?? []).map((s) => s.examId))], [subs.data]);
  const { settings } = useExamSettings(examIds);

  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<FilterTab>('all');
  const [now] = useState(() => Date.now());

  const inboxMap = useMemo(() => new Map((inbox.data ?? []).map((e) => [e.examId, e])), [inbox.data]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (subs.data ?? [])
      .filter((s) => {
        if (tab === 'graded' && s.status !== 'graded') return false;
        if (tab === 'pending' && !(s.status === 'submitted' || (s.grading && s.grading.pending > 0))) return false;
        if (tab === 'submitted' && s.status !== 'submitted' && s.status !== 'graded') return false;
        if (tab === 'expired' && s.status !== 'expired') return false;
        if (!q) return true;
        const entry = inboxMap.get(s.examId);
        return (entry?.title ?? '').toLowerCase().includes(q) || (entry?.subject ?? '').toLowerCase().includes(q);
      })
      .sort((a, b) => (b.submittedAt ?? b.startedAt) - (a.submittedAt ?? a.startedAt));
  }, [inboxMap, query, subs.data, tab]);

  if (subs.failed) {
    return <LoadFailed title="Could not load your history" message="Your attempts could not be loaded. Check your connection and try again." onRetry={subs.retry} />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        back={studentHomePath}
        title="Exam history"
        description="Every attempt you have submitted, along with scores and review links."
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs<FilterTab>
          value={tab}
          onChange={setTab}
          items={[
            { value: 'all', label: 'All' },
            { value: 'graded', label: 'Graded' },
            { value: 'pending', label: 'Pending' },
            { value: 'submitted', label: 'Submitted' },
            { value: 'expired', label: 'Expired' },
          ]}
        />
        <SearchInput value={query} onChange={setQuery} placeholder="Search by exam or subject…" className="w-full sm:w-64" />
      </div>

      {subs.data === undefined ? (
        <div className="space-y-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-20 rounded-xl" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={History}
            title={(subs.data ?? []).length === 0 ? 'No finished exams yet' : 'No matching attempts'}
            description={(subs.data ?? []).length === 0 ? 'Your submitted exams and marks will appear here.' : 'Try another search term or filter.'}
            action={
              <Link to={studentHomePath} className={buttonLinkClass('secondary', 'md')}>
                Go to my exams
              </Link>
            }
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map((sub) => {
            const entry = inboxMap.get(sub.examId);
            const examSettings = settings[sub.examId];
            const pct = visiblePercent(
              sub,
              {
                showAnswers: examSettings?.showAnswers ?? entry?.showAnswers ?? 'never',
                deadlineAt: examSettings?.deadlineAt ?? entry?.deadlineAt ?? null,
                showScore: examSettings?.showScore ?? true,
              },
              now,
            );
            const tookSec = sub.submittedAt ? Math.max(1, Math.round((sub.submittedAt - sub.startedAt) / 1000)) : null;
            return (
              <Link key={sub.id} to={resultPath(sub.examId, sub.id)} className="block">
                <Card interactive className="flex flex-wrap items-center justify-between gap-4 p-4 sm:px-5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate text-base font-semibold text-foreground">{entry?.title ?? 'Exam'}</h2>
                      <Badge>Attempt #{sub.attempt}</Badge>
                      {sub.status === 'submitted' && <Badge tone="warning">Pending review</Badge>}
                      {sub.status === 'graded' && <Badge tone="success">Graded</Badge>}
                      {sub.status === 'expired' && <Badge tone="danger">Expired</Badge>}
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      {entry?.subject ? `${entry.subject} · ` : ''}
                      {formatDateTime(sub.submittedAt ?? sub.startedAt)}
                      {tookSec ? ` · ${formatDuration(tookSec)}` : ''}
                    </p>
                  </div>
                  <div className="text-right">
                    {pct !== null && sub.grading ? (
                      <>
                        <p className="text-lg font-semibold tabular-nums text-foreground">{formatPercent(pct)}</p>
                        <p className="text-xs text-muted">
                          {formatMarks(sub.grading.obtained)} / {formatMarks(sub.grading.total)}
                        </p>
                      </>
                    ) : (
                      <p className="text-sm font-medium text-muted">{sub.status === 'submitted' ? 'Awaiting marks' : '—'}</p>
                    )}
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
      )}

      {inbox.failed && <DataError message="Your exam list could not be loaded. Check your connection and try again." onRetry={inbox.retry} />}
    </div>
  );
}
