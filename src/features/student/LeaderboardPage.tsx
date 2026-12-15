import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Lock, Medal, Trophy } from 'lucide-react';
import type { LeaderboardEntry } from '@shared/types';
import { subscribeLeaderboard } from '@/data/submissions';
import { useAuth } from '@/stores/authStore';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { buttonLinkClass } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState, Skeleton } from '@/components/ui/Navigation';
import { PageHeader } from '@/components/kit/PageHeader';
import { formatMarks, formatPercent, ordinal } from '@/lib/format';
import { DataError, SearchInput } from '@/features/teacher/lib/ui';
import { useInbox } from './hooks';
import { studentHomePath } from './paths';
import { leaderboardVisible } from './visibility';

export function LeaderboardPage() {
  const uid = useAuth((s) => s.user?.uid);
  const [params, setParams] = useSearchParams();
  const inbox = useInbox(uid);
  const [search, setSearch] = useState('');
  const [entries, setEntries] = useState<LeaderboardEntry[] | null>(null);
  const [denied, setDenied] = useState(false);
  const [now] = useState(() => Date.now());

  const eligible = useMemo(
    () => (inbox.data ?? []).filter((e) => e.leaderboard !== 'off' && e.status === 'published'),
    [inbox.data],
  );

  const selectedId = params.get('exam') || eligible[0]?.examId || '';
  const selectedExam = eligible.find((e) => e.examId === selectedId) ?? null;

  useEffect(() => {
    if (!selectedId) {
      setEntries([]);
      setDenied(false);
      return;
    }
    setEntries(null);
    setDenied(false);
    return subscribeLeaderboard(
      selectedId,
      (list) => {
        setEntries(list);
        setDenied(false);
      },
      () => {
        setDenied(true);
        setEntries([]);
      },
    );
  }, [selectedId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (entries ?? []).filter((e) => !q || e.name.toLowerCase().includes(q) || e.username.toLowerCase().includes(q));
  }, [entries, search]);

  const myRow = useMemo(() => (entries ?? []).find((e) => e.studentUid === uid) ?? null, [entries, uid]);

  return (
    <div className="space-y-6">
      <PageHeader
        back={studentHomePath}
        title="Leaderboard"
        description={selectedExam ? `${selectedExam.title} · Ranked by best graded score.` : 'See how you rank across your exams.'}
      />

      {inbox.failed ? (
        <DataError message="Your exam list could not be loaded. Check your connection and try again." onRetry={inbox.retry} />
      ) : inbox.data === undefined ? (
        <Skeleton className="h-64 rounded-xl" />
      ) : eligible.length === 0 ? (
        <Card>
          <EmptyState
            icon={Trophy}
            title="No leaderboards yet"
            description="Leaderboards appear here once one of your exams has ranking enabled."
            action={<Link to={studentHomePath} className={buttonLinkClass('secondary', 'md')}>Back to exams</Link>}
          />
        </Card>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {eligible.map((e) => (
              <button
                key={e.examId}
                type="button"
                onClick={() => setParams({ exam: e.examId })}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                  e.examId === selectedId
                    ? 'border-ink bg-ink text-ink-foreground'
                    : 'border-line bg-surface text-muted hover:border-line-strong hover:text-foreground'
                }`}
              >
                {e.title}
              </button>
            ))}
          </div>

          {selectedExam && !leaderboardVisible(selectedExam.leaderboard, selectedExam.deadlineAt, now) ? (
            <Card>
              <EmptyState
                icon={Lock}
                title="Leaderboard opens after the deadline"
                description="Your teacher chose to reveal rankings once the exam deadline has passed."
              />
            </Card>
          ) : denied ? (
            <Card>
              <EmptyState
                icon={Lock}
                title="Leaderboard is not open yet"
                description="Check back once the exam deadline passes."
              />
            </Card>
          ) : entries === null ? (
            <div className="space-y-2.5">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-16 rounded-xl" />
              ))}
            </div>
          ) : entries.length === 0 ? (
            <Card>
              <EmptyState icon={Trophy} title="No ranked attempts yet" description="Be the first to finish this exam and claim #1." />
            </Card>
          ) : (
            <>
              {myRow && (
                <Card className="flex flex-wrap items-center justify-between gap-3 border-foreground/30 bg-surface-2 p-4">
                  <div className="flex items-center gap-3">
                    <span className="grid size-10 place-items-center rounded-xl bg-ink text-sm font-bold text-ink-foreground">
                      #{myRow.rank}
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-foreground">Your rank: {ordinal(myRow.rank)}</p>
                      <p className="text-xs text-muted">
                        {formatMarks(myRow.obtained)} / {formatMarks(myRow.total)} ({formatPercent(myRow.percent)})
                      </p>
                    </div>
                  </div>
                  <SearchInput value={search} onChange={setSearch} placeholder="Find a student…" className="w-full sm:w-56" />
                </Card>
              )}

              <div className="space-y-2">
                {filtered.map((e) => {
                  const isMe = e.studentUid === uid;
                  return (
                    <Card
                      key={`${e.studentUid}-${e.attempt}`}
                      className={`flex items-center justify-between gap-3 p-3.5 sm:px-5 ${isMe ? 'border-foreground bg-surface-2' : ''}`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className={`grid size-9 shrink-0 place-items-center rounded-lg text-sm font-bold tabular-nums ${
                            e.rank === 1
                              ? 'bg-ink text-ink-foreground'
                              : e.rank <= 3
                                ? 'border border-line-strong bg-surface-2 text-foreground'
                                : 'text-muted'
                          }`}
                        >
                          {e.rank <= 3 ? <Medal className="size-4" aria-hidden /> : e.rank}
                        </span>
                        <Avatar name={e.name} src={e.photoURL} size="sm" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-foreground">
                            {e.name} {isMe && <Badge className="ml-1">You</Badge>}
                          </p>
                          <p className="truncate text-xs text-muted">@{e.username}</p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="text-base font-semibold tabular-nums text-foreground">{formatPercent(e.percent)}</p>
                        <p className="text-xs text-muted">
                          {formatMarks(e.obtained)} / {formatMarks(e.total)}
                        </p>
                      </div>
                    </Card>
                  );
                })}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
