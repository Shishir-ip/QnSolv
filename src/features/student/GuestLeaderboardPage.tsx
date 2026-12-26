import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Lock, Medal, Trophy } from 'lucide-react';
import type { LeaderboardEntry } from '@shared/types';
import { getInboxEntry } from '@/data/exams';
import { subscribeLeaderboard } from '@/data/submissions';
import { useAuth } from '@/stores/authStore';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { buttonLinkClass } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState, Skeleton } from '@/components/ui/Navigation';
import { PageHeader } from '@/components/kit/PageHeader';
import { formatMarks, formatPercent, ordinal } from '@/lib/format';
import { useAsync } from '@/lib/hooks';
import { examPath } from './paths';
import { leaderboardVisible } from './visibility';

/** Single-exam ranking for guest takers (no account, no global leaderboard). */
export function GuestLeaderboardPage() {
  const { examId = '' } = useParams();
  const uid = useAuth((s) => s.user?.uid);
  const [entries, setEntries] = useState<LeaderboardEntry[] | null>(null);
  const [denied, setDenied] = useState(false);
  const [now] = useState(() => Date.now());

  const entry = useAsync(async () => {
    if (!uid) throw new Error('You are signed out.');
    return getInboxEntry(uid, examId);
  }, [uid, examId]);

  useEffect(() => {
    if (!examId) return;
    setEntries(null);
    setDenied(false);
    return subscribeLeaderboard(
      examId,
      (list) => {
        setEntries(list);
        setDenied(false);
      },
      () => {
        setDenied(true);
        setEntries([]);
      },
    );
  }, [examId]);

  const myRow = useMemo(() => (entries ?? []).find((e) => e.studentUid === uid) ?? null, [entries, uid]);
  const visible = entry.data ? leaderboardVisible(entry.data.leaderboard, entry.data.deadlineAt, now) : false;

  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 py-8">
      <PageHeader
        back={examPath(examId)}
        title="Leaderboard"
        description={entry.data ? `${entry.data.title} · Ranked by best graded score.` : 'See how you rank in this exam.'}
      />

      {entry.loading ? (
        <Skeleton className="h-64 rounded-xl" />
      ) : !entry.data ? (
        <Card>
          <EmptyState
            icon={Lock}
            title="Exam not found"
            description="This exam link is no longer active."
            action={<Link to="/" className={buttonLinkClass('secondary', 'md')}>Go home</Link>}
          />
        </Card>
      ) : !visible ? (
        <Card>
          <EmptyState
            icon={Lock}
            title="Leaderboard opens after the deadline"
            description="Your teacher chose to reveal rankings once the exam deadline has passed."
          />
        </Card>
      ) : denied ? (
        <Card>
          <EmptyState icon={Lock} title="Leaderboard is not open yet" description="Check back once the exam deadline passes." />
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
            </Card>
          )}

          <div className="space-y-2">
            {entries.map((e) => {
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
                      {e.username && <p className="truncate text-xs text-muted">@{e.username}</p>}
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
    </div>
  );
}