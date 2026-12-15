import { useEffect, useMemo, useState } from 'react';
import { Archive, ChevronLeft, ChevronRight, FileText, RefreshCw, Trash2 } from 'lucide-react';
import type { AdminExamRow, AdminExamsResponse } from '@shared/api-contract';
import type { ExamStatus } from '@shared/types';
import { apiGet, apiPost } from '@/api/client';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Select } from '@/components/ui/Field';
import { Skeleton } from '@/components/ui/Navigation';
import { PageHeader } from '@/components/kit/PageHeader';
import { formatPercent, formatRelative, pluralize } from '@/lib/format';
import { useAsync, useDocumentTitle } from '@/lib/hooks';
import { confirm } from '@/stores/confirmStore';
import { describeError, toast } from '@/stores/toastStore';
import { DataError, ExamBadge, Loading, ResponsiveTable, SearchInput, SortSelect, type Column } from '@/features/teacher/lib/ui';

const PAGE_SIZE = 20;

type StatusFilter = 'all' | ExamStatus;
type SortKey = 'newest' | 'oldest' | 'title' | 'attempts';

/** Site-wide exam directory with unpublish / delete moderation. */
export function AdminExamsPage() {
  useDocumentTitle('Exams · Admin');

  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [sort, setSort] = useState<SortKey>('newest');
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setTimeout(() => setQ(search.trim()), 300);
    return () => window.clearTimeout(id);
  }, [search]);

  useEffect(() => setPage(0), [q, status, sort]);

  const list = useAsync<AdminExamsResponse>(() => {
    const params = new URLSearchParams({ q, status, sort });
    return apiGet<AdminExamsResponse>(`/api/admin/exams?${params.toString()}`, { timeoutMs: 30_000 });
  }, [q, status, sort]);

  const rows = list.data?.exams ?? [];
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const pageRows = useMemo(() => rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE), [rows, page]);

  const act = async (row: AdminExamRow, action: 'archive' | 'delete') => {
    const ok = await confirm(
      action === 'archive'
        ? {
            title: `Unpublish “${row.title}”?`,
            description: 'Students immediately lose access. The exam and its results are kept and the teacher can publish it again.',
            confirmLabel: 'Unpublish',
            icon: Archive,
          }
        : {
            title: `Delete “${row.title}” forever?`,
            description: `Removes the exam, its questions, answer key, ${pluralize(row.attempts, 'attempt')} and leaderboard. This cannot be undone.`,
            confirmLabel: 'Delete forever',
            destructive: true,
            typedConfirmation: 'DELETE',
            icon: Trash2,
          },
    );
    if (!ok) return;
    setBusy(`${row.id}:${action}`);
    try {
      await apiPost('/api/admin/exam-action', { examId: row.id, action });
      toast.success(action === 'archive' ? 'Exam unpublished' : 'Exam deleted', `“${row.title}” was ${action === 'archive' ? 'archived' : 'removed'}.`);
      await list.refresh();
    } catch (err) {
      toast.error('Action failed', describeError(err));
    } finally {
      setBusy(null);
    }
  };

  const columns: Array<Column<AdminExamRow>> = [
    {
      id: 'exam',
      label: 'Exam',
      render: (row) => (
        <span className="block min-w-0 max-w-64">
          <span className="block truncate text-sm font-medium text-foreground">{row.title}</span>
          <span className="block truncate text-xs text-muted">
            {row.subject || 'No subject'} · {row.questionCount} questions · {row.totalMarks} marks
          </span>
        </span>
      ),
    },
    {
      id: 'owner',
      label: 'Teacher',
      render: (row) => (
        <span className="block min-w-0 max-w-44">
          <span className="block truncate text-sm text-foreground">{row.ownerName}</span>
          <span className="block truncate text-xs text-muted">{row.ownerEmail ?? row.ownerUid}</span>
        </span>
      ),
    },
    { id: 'status', label: 'Status', render: (row) => <ExamBadge status={row.status as ExamStatus} /> },
    {
      id: 'attempts',
      label: 'Attempts',
      numeric: true,
      render: (row) => (
        <span className="text-sm text-foreground tabular">
          {row.attempts}
          <span className="block text-xs text-muted-2">{row.assigned} assigned</span>
        </span>
      ),
    },
    {
      id: 'avg',
      label: 'Avg score',
      numeric: true,
      from: 'lg',
      render: (row) => <span className="text-sm text-foreground tabular">{row.avgPercent === null ? '—' : formatPercent(row.avgPercent)}</span>,
    },
    {
      id: 'created',
      label: 'Created',
      from: 'xl',
      render: (row) => <span className="text-xs text-muted">{formatRelative(row.createdAt)}</span>,
    },
    {
      id: 'actions',
      label: <span className="sr-only">Actions</span>,
      render: (row) => (
        <span className="flex justify-end gap-1.5">
          {row.status === 'published' && (
            <Button variant="secondary" size="sm" onClick={() => void act(row, 'archive')} loading={busy === `${row.id}:archive`}>
              <Archive aria-hidden /> Unpublish
            </Button>
          )}
          <Button variant="danger-ghost" size="sm" onClick={() => void act(row, 'delete')} loading={busy === `${row.id}:delete`}>
            <Trash2 aria-hidden /> Delete
          </Button>
        </span>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Exams"
        description={list.data ? `${pluralize(list.data.total, 'exam')} on the site match the current filters.` : 'Every exam on the site — review, unpublish or remove.'}
        actions={
          <Button variant="secondary" onClick={() => void list.refresh()} loading={list.loading}>
            <RefreshCw aria-hidden /> Refresh
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <SearchInput value={search} onChange={setSearch} placeholder="Search title, subject, teacher…" ariaLabel="Search exams" className="sm:max-w-sm" />
        <Select aria-label="Filter by status" value={status} onChange={(event) => setStatus(event.target.value as StatusFilter)} className="h-10 w-auto">
          <option value="all">Any status</option>
          <option value="published">Published</option>
          <option value="draft">Drafts</option>
          <option value="archived">Archived</option>
        </Select>
        <SortSelect<SortKey>
          value={sort}
          onChange={setSort}
          options={[
            { value: 'newest', label: 'Newest first' },
            { value: 'oldest', label: 'Oldest first' },
            { value: 'title', label: 'Title A–Z' },
            { value: 'attempts', label: 'Most attempts' },
          ]}
        />
      </div>

      {list.error && !list.data && <DataError message={list.error} onRetry={() => void list.refresh()} title="Could not load exams" />}
      {!list.data && !list.error && (
        <Loading label="Loading exams">
          <div className="flex flex-col gap-2">
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-16 rounded-xl" />
            ))}
          </div>
        </Loading>
      )}

      {list.data && rows.length === 0 && (
        <Card className="p-10 text-center">
          <FileText className="mx-auto size-8 text-muted-2" aria-hidden />
          <p className="mt-3 text-sm font-medium text-foreground">No exams match</p>
          <p className="mt-1 text-xs text-muted">Try a different search or clear the filters.</p>
        </Card>
      )}

      {list.data && rows.length > 0 && (
        <>
          <ResponsiveTable
            columns={columns}
            rows={pageRows}
            rowKey={(row) => row.id}
            caption="Exams"
            renderCard={(row) => (
              <div className="flex flex-col gap-2 rounded-xl border border-line bg-surface p-3">
                <span className="flex items-start justify-between gap-2">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-foreground">{row.title}</span>
                    <span className="block truncate text-xs text-muted">
                      {row.ownerName} · {row.questionCount} questions
                    </span>
                  </span>
                  <ExamBadge status={row.status as ExamStatus} />
                </span>
                <span className="flex items-center justify-between gap-2 text-xs text-muted">
                  <span className="tabular">
                    {row.attempts} attempts · {row.avgPercent === null ? 'no scores' : formatPercent(row.avgPercent)}
                  </span>
                  <span className="flex gap-1.5">
                    {row.status === 'published' && (
                      <Button variant="secondary" size="sm" onClick={() => void act(row, 'archive')} loading={busy === `${row.id}:archive`}>
                        <Archive aria-hidden /> Unpublish
                      </Button>
                    )}
                    <Button variant="danger-ghost" size="sm" onClick={() => void act(row, 'delete')} loading={busy === `${row.id}:delete`}>
                      <Trash2 aria-hidden /> Delete
                    </Button>
                  </span>
                </span>
              </div>
            )}
          />

          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-muted tabular">
              Page {page + 1} of {pages} · {pluralize(rows.length, 'exam')}
            </p>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" disabled={page === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>
                <ChevronLeft aria-hidden /> Previous
              </Button>
              <Button variant="secondary" size="sm" disabled={page >= pages - 1} onClick={() => setPage((p) => Math.min(pages - 1, p + 1))}>
                Next <ChevronRight aria-hidden />
              </Button>
            </div>
          </div>
        </>
      )}
    </>
  );
}

export default AdminExamsPage;
