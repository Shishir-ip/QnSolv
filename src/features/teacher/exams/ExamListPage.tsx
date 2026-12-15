import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Archive,
  BarChart3,
  Copy,
  Edit3,
  MoreVertical,
  Plus,
  RotateCcw,
  Share2,
  Trash2,
} from 'lucide-react';
import type { Exam, ExamStatus } from '@shared/types';
import type { DeleteExamResponse } from '@shared/api-contract';
import { apiPost } from '@/api/client';
import { duplicateExam, setExamStatus } from '@/data/exams';
import { useAuth } from '@/stores/authStore';
import { confirm } from '@/stores/confirmStore';
import { describeError, toast } from '@/stores/toastStore';
import { Badge } from '@/components/ui/Badge';
import { Button, buttonLinkClass } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState, Menu, Skeleton } from '@/components/ui/Navigation';
import { PageHeader } from '@/components/kit/PageHeader';
import { formatDate, formatMarks, formatPercent, pluralize } from '@/lib/format';
import { DataError, ExamBadge, FadeUp, SearchInput, SortSelect } from '../lib/ui';
import { useTeacherExams } from '../lib/hooks';
import { links } from '../lib/links';

type StatusFilter = 'all' | ExamStatus;
type SortKey = 'updated' | 'title' | 'attempts' | 'avg';

const STATUS_OPTIONS: Array<{ value: StatusFilter; label: string }> = [
  { value: 'all', label: 'All statuses' },
  { value: 'published', label: 'Published' },
  { value: 'draft', label: 'Drafts' },
  { value: 'archived', label: 'Archived' },
];

const SORT_OPTIONS = [
  { value: 'updated' as const, label: 'Recently updated' },
  { value: 'title' as const, label: 'Title (A–Z)' },
  { value: 'attempts' as const, label: 'Most attempts' },
  { value: 'avg' as const, label: 'Highest average' },
];

export function ExamListPage() {
  const uid = useAuth((s) => s.user?.uid);
  const navigate = useNavigate();
  const exams = useTeacherExams();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [subject, setSubject] = useState('all');
  const [sort, setSort] = useState<SortKey>('updated');
  const [busyId, setBusyId] = useState<string | null>(null);

  const subjects = useMemo(() => {
    const set = new Set<string>();
    for (const e of exams.data ?? []) if (e.subject.trim()) set.add(e.subject.trim());
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [exams.data]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (exams.data ?? [])
      .filter((e) => {
        if (status !== 'all' && e.status !== status) return false;
        if (subject !== 'all' && e.subject.trim() !== subject) return false;
        if (!q) return true;
        return e.title.toLowerCase().includes(q) || e.subject.toLowerCase().includes(q) || e.description.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        if (sort === 'title') return a.title.localeCompare(b.title);
        if (sort === 'attempts') return b.stats.attempts - a.stats.attempts;
        if (sort === 'avg') return (b.stats.avgPercent ?? -1) - (a.stats.avgPercent ?? -1);
        return b.updatedAt - a.updatedAt;
      });
  }, [exams.data, query, sort, status, subject]);

  const handleDuplicate = async (exam: Exam) => {
    if (!uid) return;
    setBusyId(exam.id);
    try {
      const copyId = await duplicateExam(exam.id, uid, true);
      toast.success('Exam duplicated', `"${exam.title}" was copied as a draft.`);
      navigate(`/teacher/exams/${copyId}/edit`);
    } catch (err) {
      toast.error('Could not duplicate exam', describeError(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleArchive = async (exam: Exam) => {
    const next: ExamStatus = exam.status === 'archived' ? 'published' : 'archived';
    setBusyId(exam.id);
    try {
      await setExamStatus(exam.id, next);
      toast.success(next === 'archived' ? 'Exam archived' : 'Exam restored');
    } catch (err) {
      toast.error('Could not update status', describeError(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (exam: Exam) => {
    const ok = await confirm({
      title: `Delete "${exam.title}"?`,
      description: 'This permanently deletes the exam, all questions, student submissions and results. This cannot be undone.',
      confirmLabel: 'Delete permanently',
      destructive: true,
      icon: Trash2,
    });
    if (!ok) return;
    setBusyId(exam.id);
    try {
      await apiPost<DeleteExamResponse>('/api/exams/delete', { examId: exam.id });
      toast.success('Exam deleted');
    } catch (err) {
      toast.error('Could not delete exam', describeError(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Exams"
        description={exams.data ? `${pluralize(exams.data.length, 'exam')} in your workspace` : 'Create, publish and manage your exams.'}
        actions={
          <Link to="/teacher/exams/new" className={buttonLinkClass('primary', 'md')}>
            <Plus aria-hidden /> New exam
          </Link>
        }
      />

      {exams.error ? (
        <DataError message={exams.error} onRetry={exams.retry} />
      ) : exams.data === null ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-48 rounded-xl" />
          ))}
        </div>
      ) : (exams.data ?? []).length === 0 ? (
        <Card>
          <EmptyState
            icon={Plus}
            title="Create your first exam"
            description="Build an exam with 13 question types, set a timer and password if needed, then assign students or share a link."
            action={
              <Link to="/teacher/exams/new" className={buttonLinkClass('primary', 'lg')}>
                <Plus aria-hidden /> New exam
              </Link>
            }
          />
        </Card>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2.5">
            <SearchInput value={query} onChange={setQuery} placeholder="Search exams by title or subject…" className="min-w-56 flex-1" />
            <SortSelect value={status} onChange={setStatus} options={STATUS_OPTIONS} label="Status" />
            {subjects.length > 0 && (
              <SortSelect
                value={subject}
                onChange={setSubject}
                options={[{ value: 'all', label: 'All subjects' }, ...subjects.map((s) => ({ value: s, label: s }))]}
                label="Subject"
              />
            )}
            <SortSelect value={sort} onChange={setSort} options={SORT_OPTIONS} label="Sort" />
          </div>

          {filtered.length === 0 ? (
            <Card>
              <EmptyState
                compact
                title="No matching exams"
                description="Try clearing your search or changing the filters."
                action={
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setQuery('');
                      setStatus('all');
                      setSubject('all');
                    }}
                  >
                    Reset filters
                  </Button>
                }
              />
            </Card>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filtered.map((exam, index) => (
                <FadeUp key={exam.id} index={index} className="min-w-0">
                <Card className="flex h-full flex-col overflow-hidden transition-colors hover:border-line-strong">
                  {exam.coverImage && <img src={exam.coverImage} alt="" className="aspect-[16/7] w-full border-b border-line object-cover" />}
                  <div className="flex flex-1 flex-col p-4 sm:p-5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <ExamBadge status={exam.status} />
                        {exam.subject.trim() && <Badge>{exam.subject.trim()}</Badge>}
                      </div>
                      <Menu
                        trigger={({ toggle }) => (
                          <button
                            type="button"
                            aria-label={`Actions for ${exam.title}`}
                            onClick={toggle}
                            className="grid size-8 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
                          >
                            <MoreVertical className="size-4" aria-hidden />
                          </button>
                        )}
                        items={[
                          { label: 'Edit exam', icon: Edit3, onSelect: () => navigate(`/teacher/exams/${exam.id}/edit`) },
                          { label: 'Share & assign', icon: Share2, onSelect: () => navigate(`/teacher/exams/${exam.id}/share`) },
                          { label: 'Results', icon: BarChart3, onSelect: () => navigate(`/teacher/exams/${exam.id}/results`) },
                          { label: 'Duplicate', icon: Copy, disabled: busyId === exam.id, onSelect: () => void handleDuplicate(exam) },
                          {
                            label: exam.status === 'archived' ? 'Restore' : 'Archive',
                            icon: exam.status === 'archived' ? RotateCcw : Archive,
                            disabled: busyId === exam.id,
                            onSelect: () => void handleToggleArchive(exam),
                          },
                          { label: 'Delete', icon: Trash2, danger: true, disabled: busyId === exam.id, onSelect: () => void handleDelete(exam) },
                        ]}
                      />
                    </div>

                    <Link to={`/teacher/exams/${exam.id}/edit`} className="mt-3 block">
                      <h2 className="line-clamp-2 text-base font-semibold leading-snug text-foreground hover:underline">{exam.title}</h2>
                    </Link>

                    <div className="mt-4 grid grid-cols-3 gap-2 rounded-lg border border-line bg-surface-2/60 p-2.5 text-center">
                      <div>
                        <p className="text-[11px] text-muted">Questions</p>
                        <p className="text-sm font-semibold tabular-nums text-foreground">{exam.questionCount}</p>
                      </div>
                      <div>
                        <p className="text-[11px] text-muted">Marks</p>
                        <p className="text-sm font-semibold tabular-nums text-foreground">{formatMarks(exam.totalMarks)}</p>
                      </div>
                      <div>
                        <p className="text-[11px] text-muted">Avg</p>
                        <p className="text-sm font-semibold tabular-nums text-foreground">
                          {exam.stats.avgPercent !== null ? formatPercent(exam.stats.avgPercent) : '—'}
                        </p>
                      </div>
                    </div>

                    <div className="mt-auto flex items-center justify-between gap-2 pt-4 text-xs text-muted">
                      <span>
                        {exam.stats.assigned} assigned · {exam.stats.attempts} {exam.stats.attempts === 1 ? 'attempt' : 'attempts'}
                      </span>
                      <span>{formatDate(exam.updatedAt)}</span>
                    </div>

                    <div className="mt-3.5 flex items-center gap-2 border-t border-line pt-3.5">
                      <Link to={`/teacher/exams/${exam.id}/edit`} className={buttonLinkClass('secondary', 'sm', 'flex-1')}>
                        <Edit3 aria-hidden /> Edit
                      </Link>
                      <Link to={`/teacher/exams/${exam.id}/share`} className={buttonLinkClass('secondary', 'sm', 'flex-1')}>
                        <Share2 aria-hidden /> Share
                      </Link>
                      <Link to={links.results(exam.id)} className={buttonLinkClass('ghost', 'sm')}>
                        <BarChart3 aria-hidden /> Results
                      </Link>
                    </div>
                  </div>
                </Card>
                </FadeUp>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
