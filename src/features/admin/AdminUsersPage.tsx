import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, RefreshCw, ShieldBan, UserSearch } from 'lucide-react';
import type { AdminUserRow, AdminUsersResponse } from '@shared/api-contract';
import { apiGet } from '@/api/client';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Select } from '@/components/ui/Field';
import { Skeleton } from '@/components/ui/Navigation';
import { PageHeader } from '@/components/kit/PageHeader';
import { formatRelative, pluralize } from '@/lib/format';
import { useAsync, useDocumentTitle } from '@/lib/hooks';
import { DataError, Loading, ResponsiveTable, SearchInput, SortSelect, StudentCell, type Column } from '@/features/teacher/lib/ui';

const PAGE_SIZE = 20;

type RoleFilter = 'all' | 'teacher' | 'student';
type StatusFilter = 'all' | 'active' | 'banned' | 'unverified' | 'incomplete';
type SortKey = 'newest' | 'oldest' | 'name' | 'active';

function StatusBadges({ row }: { row: AdminUserRow }) {
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {row.banned && (
        <Badge tone="danger" dot>
          Banned
        </Badge>
      )}
      {!row.emailVerified && (
        <Badge tone="warning" dot>
          Unverified
        </Badge>
      )}
      {!row.onboarded && <Badge tone="neutral">Incomplete</Badge>}
      {row.emailVerified && row.onboarded && !row.banned && <Badge tone="success">Active</Badge>}
    </span>
  );
}

/** Admin user directory: search, role/status filters, sorting and pagination. */
export function AdminUsersPage() {
  useDocumentTitle('Users · Admin');
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [role, setRole] = useState<RoleFilter>('all');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [sort, setSort] = useState<SortKey>('newest');
  const [page, setPage] = useState(0);

  useEffect(() => {
    const id = window.setTimeout(() => setQ(search.trim()), 300);
    return () => window.clearTimeout(id);
  }, [search]);

  useEffect(() => setPage(0), [q, role, status, sort]);

  const list = useAsync<AdminUsersResponse>(() => {
    const params = new URLSearchParams({ q, role, status, sort });
    return apiGet<AdminUsersResponse>(`/api/admin/users?${params.toString()}`, { timeoutMs: 30_000 });
  }, [q, role, status, sort]);

  const rows = list.data?.users ?? [];
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const pageRows = useMemo(() => rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE), [rows, page]);

  const open = (row: AdminUserRow) => navigate(`/admin/users/${row.uid}`);

  const columns: Array<Column<AdminUserRow>> = [
    {
      id: 'user',
      label: 'User',
      render: (row) => (
        <StudentCell
          name={row.name || 'Unnamed account'}
          username={row.username ?? '—'}
          publicId={row.publicId ?? '—'}
          photoURL={row.photoURL}
          sub={row.email ?? undefined}
          to={`/admin/users/${row.uid}`}
          ariaLabel={`Open profile of ${row.name || row.email || row.uid}`}
        />
      ),
    },
    {
      id: 'role',
      label: 'Role',
      render: (row) => <Badge tone={row.role === 'teacher' ? 'info' : 'neutral'}>{row.role ?? 'no role'}</Badge>,
    },
    { id: 'status', label: 'Status', render: (row) => <StatusBadges row={row} /> },
    {
      id: 'active',
      label: 'Last active',
      from: 'lg',
      render: (row) => <span className="text-xs text-muted">{row.lastActiveAt ? formatRelative(row.lastActiveAt) : 'Never'}</span>,
    },
    {
      id: 'joined',
      label: 'Joined',
      from: 'xl',
      render: (row) => <span className="text-xs text-muted">{formatRelative(row.createdAt)}</span>,
    },
    {
      id: 'actions',
      label: <span className="sr-only">Actions</span>,
      render: (row) => (
        <Button variant="secondary" size="sm" onClick={() => open(row)}>
          <UserSearch aria-hidden /> Inspect
        </Button>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Users"
        description={list.data ? `${pluralize(list.data.total, 'account')} match the current filters.` : 'Every account on the site — inspect, suspend or remove.'}
        actions={
          <Button variant="secondary" onClick={() => void list.refresh()} loading={list.loading}>
            <RefreshCw aria-hidden /> Refresh
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <SearchInput value={search} onChange={setSearch} placeholder="Search name, email, username…" ariaLabel="Search users" className="sm:max-w-sm" />
        <Select aria-label="Filter by role" value={role} onChange={(event) => setRole(event.target.value as RoleFilter)} className="h-10 w-auto">
          <option value="all">All roles</option>
          <option value="teacher">Teachers</option>
          <option value="student">Students</option>
        </Select>
        <Select aria-label="Filter by status" value={status} onChange={(event) => setStatus(event.target.value as StatusFilter)} className="h-10 w-auto">
          <option value="all">Any status</option>
          <option value="active">Active</option>
          <option value="banned">Banned</option>
          <option value="unverified">Unverified email</option>
          <option value="incomplete">Incomplete signup</option>
        </Select>
        <SortSelect<SortKey>
          value={sort}
          onChange={setSort}
          options={[
            { value: 'newest', label: 'Newest first' },
            { value: 'oldest', label: 'Oldest first' },
            { value: 'name', label: 'Name A–Z' },
            { value: 'active', label: 'Recently active' },
          ]}
        />
      </div>

      {list.error && !list.data && <DataError message={list.error} onRetry={() => void list.refresh()} title="Could not load users" />}
      {!list.data && !list.error && (
        <Loading label="Loading users">
          <div className="flex flex-col gap-2">
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-16 rounded-xl" />
            ))}
          </div>
        </Loading>
      )}

      {list.data && rows.length === 0 && (
        <Card className="p-10 text-center">
          <ShieldBan className="mx-auto size-8 text-muted-2" aria-hidden />
          <p className="mt-3 text-sm font-medium text-foreground">No accounts match</p>
          <p className="mt-1 text-xs text-muted">Try a different search or clear the filters.</p>
        </Card>
      )}

      {list.data && rows.length > 0 && (
        <>
          <ResponsiveTable
            columns={columns}
            rows={pageRows}
            rowKey={(row) => row.uid}
            onRowClick={open}
            caption="User accounts"
            renderCard={(row) => (
              <button
                type="button"
                onClick={() => open(row)}
                className="flex w-full flex-col gap-2 rounded-xl border border-line bg-surface p-3 text-left transition-colors hover:bg-surface-2"
              >
                <span className="flex items-center gap-3">
                  <StudentCell
                    name={row.name || 'Unnamed account'}
                    username={row.username ?? '—'}
                    publicId={row.publicId ?? '—'}
                    photoURL={row.photoURL}
                    sub={row.email ?? undefined}
                  />
                  <span className="ml-auto">
                    <Badge tone={row.role === 'teacher' ? 'info' : 'neutral'}>{row.role ?? 'no role'}</Badge>
                  </span>
                </span>
                <span className="flex items-center justify-between gap-2">
                  <StatusBadges row={row} />
                  <span className="text-[11px] text-muted-2">{row.lastActiveAt ? formatRelative(row.lastActiveAt) : 'Never active'}</span>
                </span>
              </button>
            )}
          />

          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-muted tabular">
              Page {page + 1} of {pages} · {pluralize(rows.length, 'account')}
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

export default AdminUsersPage;
