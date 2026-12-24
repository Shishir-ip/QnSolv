import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, FileUp, Search, UserMinus, UserPlus, Users, WifiOff } from 'lucide-react';
import type { RosterEntry, Submission } from '@shared/types';
import type { AssignResponse } from '@shared/api-contract';
import { apiPost } from '@/api/client';
import { searchProfiles } from '@/data/onboarding';
import { addStudents, removeStudents, useRoster } from '@/data/roster';
import { confirm } from '@/stores/confirmStore';
import { describeError, toast } from '@/stores/toastStore';
import { useNetwork } from '@/stores/netStore';
import { Badge } from '@/components/ui/Badge';
import { Button, buttonLinkClass } from '@/components/ui/Button';
import { Card, StatCard } from '@/components/ui/Card';
import { Checkbox } from '@/components/ui/Controls';
import { EmptyState, Skeleton } from '@/components/ui/Navigation';
import { Modal } from '@/components/ui/Overlay';
import { PageHeader } from '@/components/kit/PageHeader';
import { formatNumber, formatPercent, formatRelative, pluralize } from '@/lib/format';
import { useDocumentTitle } from '@/lib/hooks';
import { cn } from '@/lib/cn';
import { useTeacherExams, useTeacherSubmissions } from '../lib/hooks';
import { links } from '../lib/links';
import { compareNumbers, compareText, isFinished, matchesQuery, mean, scoreOf, startOfMonth } from '../lib/stats';
import { DataError, FadeUp, Loading, SearchInput, SortSelect, Sparkline, StudentCell } from '../lib/ui';
import { ImportStudentsModal } from './ImportStudentsModal';

type SortKey = 'name' | 'recent' | 'exams' | 'average';

const SORT_OPTIONS: Array<{ value: SortKey; label: string }> = [
  { value: 'name', label: 'Name (A–Z)' },
  { value: 'recent', label: 'Recently added' },
  { value: 'exams', label: 'Most exams assigned' },
  { value: 'average', label: 'Highest average' },
];

interface StudentRow {
  entry: RosterEntry;
  attempts: number;
  finished: number;
  average: number | null;
  /** Recent scored percents, oldest first, for the sparkline. */
  trend: number[];
}

function buildRows(roster: RosterEntry[], subs: Submission[]): StudentRow[] {
  const byStudent = new Map<string, Submission[]>();
  for (const sub of subs) {
    const list = byStudent.get(sub.studentUid) ?? [];
    list.push(sub);
    byStudent.set(sub.studentUid, list);
  }
  return roster.map((entry) => {
    const attempts = byStudent.get(entry.uid) ?? [];
    const scored = attempts
      .filter(isFinished)
      .sort((a, b) => (a.submittedAt ?? a.startedAt) - (b.submittedAt ?? b.startedAt))
      .map(scoreOf)
      .filter((value): value is number => value !== null);
    return {
      entry,
      attempts: attempts.length,
      finished: attempts.filter(isFinished).length,
      average: mean(scored),
      trend: scored.slice(-8),
    };
  });
}

function RosterSkeleton() {
  return (
    <Loading label="Loading your students">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-28 rounded-xl" />
        ))}
      </div>
      <div className="mt-6 space-y-2">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-20 rounded-xl" />
        ))}
      </div>
    </Loading>
  );
}

export function StudentsPage() {
  useDocumentTitle('Students');
  const online = useNetwork((s) => s.online);
  const roster = useRoster();
  const subsLive = useTeacherSubmissions();
  const exams = useTeacherExams();
  const searchCardRef = useRef<HTMLDivElement>(null);

  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortKey>('name');
  const [selected, setSelected] = useState<Set<string>>(() => new Set());

  const [search, setSearch] = useState('');
  const [results, setResults] = useState<RosterEntry[]>([]);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [savingUid, setSavingUid] = useState<string | null>(null);

  const [assignUids, setAssignUids] = useState<string[] | null>(null);
  const [assigningId, setAssigningId] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const subs = subsLive.data;
  const rows = useMemo(() => buildRows(roster ?? [], subs ?? []), [roster, subs]);
  const rosterIds = useMemo(() => new Set((roster ?? []).map((r) => r.uid)), [roster]);

  const visible = useMemo(() => {
    const list = rows.filter((row) => matchesQuery([row.entry.name, row.entry.username, row.entry.publicId, row.entry.email], query));
    return list.sort((a, b) => {
      switch (sort) {
        case 'recent':
          return b.entry.addedAt - a.entry.addedAt;
        case 'exams':
          return b.entry.examsAssigned - a.entry.examsAssigned || compareText(a.entry.name, b.entry.name);
        case 'average':
          return compareNumbers(a.average, b.average, 'desc') || compareText(a.entry.name, b.entry.name);
        default:
          return compareText(a.entry.name, b.entry.name);
      }
    });
  }, [rows, query, sort]);

  const summary = useMemo(() => {
    const monthStart = startOfMonth(Date.now());
    const active = new Set((subs ?? []).filter((s) => (s.submittedAt ?? s.startedAt) >= monthStart).map((s) => s.studentUid));
    const averages = rows.map((r) => r.average).filter((v): v is number => v !== null);
    return {
      total: roster?.length ?? 0,
      activeThisMonth: [...active].filter((id) => rosterIds.has(id)).length,
      overallAverage: mean(averages),
    };
  }, [subs, rows, roster, rosterIds]);

  const toggleSelected = (studentUid: string, checked: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(studentUid);
      else next.delete(studentUid);
      return next;
    });
  };

  const runSearch = async () => {
    const q = search.trim();
    if (q.length < 2) return;
    setSearching(true);
    setSearched(true);
    try {
      const profiles = await searchProfiles(q, 'student', 20);
      setResults(
        profiles.map((p) => ({
          uid: p.uid,
          name: p.name,
          username: p.username,
          publicId: p.publicId,
          photoURL: p.photoURL,
          email: null,
          role: p.role,
          addedAt: 0,
          examsAssigned: 0,
        })),
      );
    } catch (err) {
      toast.error('Search failed', describeError(err));
    } finally {
      setSearching(false);
    }
  };

  const saveStudent = async (studentUid: string) => {
    setSavingUid(studentUid);
    try {
      await addStudents([studentUid]);
      toast.success('Student saved', 'They are now on your roster.');
    } catch (err) {
      toast.error('Could not save the student', describeError(err));
    } finally {
      setSavingUid(null);
    }
  };

  const removeSelected = async (uids: string[]) => {
    const names = (roster ?? []).filter((r) => uids.includes(r.uid)).map((r) => r.name);
    const ok = await confirm({
      title: uids.length === 1 ? `Remove ${names[0] ?? 'this student'}?` : `Remove ${pluralize(uids.length, 'student')}?`,
      description: 'They leave your roster only. Exams they were assigned keep their access and results.',
      confirmLabel: 'Remove',
      destructive: true,
      icon: UserMinus,
    });
    if (!ok) return;
    setRemoving(true);
    try {
      await removeStudents(uids);
      setSelected((prev) => {
        const next = new Set(prev);
        uids.forEach((id) => next.delete(id));
        return next;
      });
      toast.success(uids.length === 1 ? 'Student removed' : `${pluralize(uids.length, 'student')} removed`);
    } catch (err) {
      toast.error('Could not remove students', describeError(err));
    } finally {
      setRemoving(false);
    }
  };

  const assignToExam = async (examId: string) => {
    if (!assignUids || assignUids.length === 0) return;
    setAssigningId(examId);
    try {
      const res = await apiPost<AssignResponse>('/api/exams/assign', { examId, uids: assignUids });
      toast.success(res.assigned > 0 ? `Assigned ${pluralize(res.assigned, 'student')}` : 'Already assigned', 'They get a notification and see the exam right away.');
      setAssignUids(null);
      setSelected(new Set());
    } catch (err) {
      toast.error('Could not assign students', describeError(err));
    } finally {
      setAssigningId(null);
    }
  };

  const ready = roster !== null && subs !== null;
  const error = subsLive.error;
  const selectedList = [...selected];

  return (
    <>
      <PageHeader
        title="Students"
        description={roster ? `${pluralize(roster.length, 'saved student')} on your roster.` : 'Save students once, then assign them to any exam.'}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={() => setImportOpen(true)}>
              <FileUp aria-hidden /> Import list
            </Button>
            <Button
              onClick={() => {
                searchCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                searchCardRef.current?.querySelector('input')?.focus({ preventScroll: true });
              }}
            >
              <UserPlus aria-hidden /> Add students
            </Button>
          </div>
        }
      />

      {!online && (
        <div role="status" className="flex items-center gap-3 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-foreground">
          <WifiOff className="size-4 shrink-0 text-warning" aria-hidden />
          You are offline. The roster refreshes when the connection is back.
        </div>
      )}

      {error && !ready && <DataError message={error} onRetry={subsLive.retry} title="Could not load student results" />}
      {!ready && !error && <RosterSkeleton />}

      {ready && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <StatCard label="Saved students" value={formatNumber(summary.total)} icon={Users} hint="On your roster" />
            <StatCard label="Active this month" value={formatNumber(summary.activeThisMonth)} icon={CalendarClock} hint="Started or submitted an exam" />
            <StatCard label="Average score" value={summary.overallAverage === null ? '—' : formatPercent(summary.overallAverage)} hint="Across marked attempts" />
          </div>

          {/* ───── Find & save ───── */}
          <Card className="space-y-3 p-4 sm:p-5" ref={searchCardRef}>
            <div>
              <h2 className="flex items-center gap-2 text-[15px] font-semibold text-foreground">
                <Search className="size-4" aria-hidden /> Find students
              </h2>
              <p className="mt-0.5 text-xs text-muted">Search by name, @username or student ID, then save them to your roster.</p>
            </div>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void runSearch();
              }}
            >
              <SearchInput value={search} onChange={setSearch} placeholder="Name, @username or ID…" ariaLabel="Search students to add" className="flex-1" autoFocus={false} />
              <Button type="submit" loading={searching} disabled={search.trim().length < 2}>
                Search
              </Button>
            </form>
            {searched && !searching && results.length === 0 && <p className="text-sm text-muted">No students found for “{search.trim()}”. Check the spelling or ask them for their @username or ID.</p>}
            {results.length > 0 && (
              <ul className="divide-y divide-line rounded-lg border border-line">
                {results.map((s) => {
                  const saved = rosterIds.has(s.uid);
                  return (
                    <li key={s.uid} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                      <StudentCell name={s.name} username={s.username} publicId={s.publicId} photoURL={s.photoURL} />
                      {saved ? (
                        <Badge tone="success">On roster</Badge>
                      ) : (
                        <Button variant="secondary" size="sm" loading={savingUid === s.uid} disabled={savingUid !== null} onClick={() => void saveStudent(s.uid)}>
                          <UserPlus aria-hidden /> Save
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          {/* ───── Roster ───── */}
          {(roster ?? []).length === 0 ? (
            <Card>
              <EmptyState
                icon={Users}
                title="No saved students yet"
                description="Search above to add students, or assign them straight from an exam's Share page — they land here automatically."
                action={
                  <Link to={links.exams} className={buttonLinkClass('secondary', 'md')}>
                    Open my exams
                  </Link>
                }
              />
            </Card>
          ) : (
            <>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <SearchInput value={query} onChange={setQuery} placeholder="Filter roster…" ariaLabel="Filter roster" className="flex-1" />
                <SortSelect value={sort} onChange={setSort} options={SORT_OPTIONS} label="Sort students" />
              </div>

              {selectedList.length > 0 && (
                <div role="status" className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface-2 px-4 py-2.5">
                  <p className="text-sm font-medium text-foreground">{pluralize(selectedList.length, 'student')} selected</p>
                  <div className="ml-auto flex items-center gap-2">
                    <Button variant="secondary" size="sm" onClick={() => setAssignUids(selectedList)}>
                      Assign to exam
                    </Button>
                    <Button variant="danger-ghost" size="sm" loading={removing} onClick={() => void removeSelected(selectedList)}>
                      Remove
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())} className="text-muted">
                      Clear
                    </Button>
                  </div>
                </div>
              )}

              {visible.length === 0 ? (
                <Card>
                  <EmptyState compact title="No students match" description={`Nothing found for “${query}”.`} action={<Button variant="secondary" onClick={() => setQuery('')}>Clear search</Button>} />
                </Card>
              ) : (
                <ul className="space-y-2">
                  {visible.map((row, index) => (
                    <FadeUp key={row.entry.uid} index={index} as="li">
                      <Card className={cn('p-4', selected.has(row.entry.uid) && 'border-foreground')}>
                        <div className="flex flex-wrap items-center gap-3">
                          <Checkbox checked={selected.has(row.entry.uid)} onChange={(checked) => toggleSelected(row.entry.uid, checked)} className="shrink-0" />
                          <StudentCell
                            className="min-w-0 flex-1"
                            name={row.entry.name}
                            username={row.entry.username}
                            publicId={row.entry.publicId}
                            photoURL={row.entry.photoURL}
                            sub={row.entry.email ?? undefined}
                          />
                          <div className="flex shrink-0 items-center gap-4">
                            <div className="hidden text-right sm:block">
                              <p className="text-sm font-medium text-foreground tabular">{row.average === null ? '—' : formatPercent(row.average)}</p>
                              <p className="text-xs text-muted">average</p>
                            </div>
                            <div className="hidden md:block">
                              <Sparkline values={row.trend} tone={row.trend.length >= 2 ? (row.trend[row.trend.length - 1]! >= row.trend[0]! ? 'up' : 'down') : 'flat'} label={`Recent scores for ${row.entry.name}`} />
                            </div>
                            <div className="text-right">
                              <p className="text-sm font-medium text-foreground tabular">{row.entry.examsAssigned}</p>
                              <p className="text-xs text-muted">{row.entry.examsAssigned === 1 ? 'exam' : 'exams'}</p>
                            </div>
                          </div>
                        </div>
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                          <p className="text-xs text-muted">
                            {pluralize(row.attempts, 'attempt')} · {row.finished} finished · added {formatRelative(row.entry.addedAt)}
                          </p>
                          <div className="flex items-center gap-1.5">
                            <Button variant="secondary" size="sm" onClick={() => setAssignUids([row.entry.uid])}>
                              Assign to exam
                            </Button>
                            <Button variant="danger-ghost" size="sm" disabled={removing} onClick={() => void removeSelected([row.entry.uid])}>
                              <UserMinus aria-hidden /> Remove
                            </Button>
                          </div>
                        </div>
                      </Card>
                    </FadeUp>
                  ))}
                </ul>
              )}
            </>
          )}
        </>
      )}

      {/* ───── Assign to exam ───── */}
      <Modal
        open={assignUids !== null}
        onClose={() => setAssignUids(null)}
        title={`Assign ${assignUids ? pluralize(assignUids.length, 'student') : ''} to an exam`}
        description="They get a notification and the exam appears in their inbox."
        size="md"
      >
        {exams.error ? (
          <DataError message={exams.error} onRetry={exams.retry} title="Could not load your exams" />
        ) : !exams.data ? (
          <Loading label="Loading your exams">
            <div className="space-y-2">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-14 rounded-lg" />
              ))}
            </div>
          </Loading>
        ) : exams.data.length === 0 ? (
          <EmptyState
            compact
            title="No exams yet"
            description="Create an exam first, then assign students to it."
            action={
              <Link to={links.newExam} className={buttonLinkClass('primary', 'md')}>
                New exam
              </Link>
            }
          />
        ) : (
          <ul className="divide-y divide-line rounded-lg border border-line">
            {exams.data.map((exam) => (
              <li key={exam.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">{exam.title}</p>
                  <p className="text-xs text-muted">
                    {exam.status} · {pluralize(exam.stats.assigned, 'student')} assigned
                  </p>
                </div>
                <Button variant="secondary" size="sm" loading={assigningId === exam.id} disabled={assigningId !== null} onClick={() => void assignToExam(exam.id)}>
                  Assign
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Modal>

      <ImportStudentsModal open={importOpen} onClose={() => setImportOpen(false)} rosterIds={rosterIds} />
    </>
  );
}
