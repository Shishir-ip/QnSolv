import { authenticate, requireAdmin } from '../../_lib/auth.js';
import { requireMethod, withApi } from '../../_lib/http.js';
import { adminDb } from '../../_lib/firebase.js';
import type { AdminUserRow, AdminUsersResponse } from '../../../shared/api-contract.js';
import type { Role } from '../../../shared/types.js';

const MAX_ROWS = 1000;

function rowOf(doc: FirebaseFirestore.QueryDocumentSnapshot): AdminUserRow {
  return {
    uid: doc.id,
    name: String(doc.get('name') ?? ''),
    username: (doc.get('username') as string | null) ?? null,
    email: (doc.get('email') as string | null) ?? null,
    role: (doc.get('role') as Role | null) ?? null,
    photoURL: (doc.get('photoURL') as string | null) ?? null,
    publicId: (doc.get('publicId') as string | null) ?? null,
    createdAt: (doc.get('createdAt') as number) ?? 0,
    lastActiveAt: (doc.get('lastActiveAt') as number) ?? 0,
    emailVerified: doc.get('emailVerified') === true,
    onboarded: doc.get('onboarded') === true,
    banned: doc.get('banned') === true,
    platform: String(doc.get('platform') ?? 'web'),
    appVersion: String(doc.get('appVersion') ?? ''),
  };
}

/**
 * GET /api/admin/users?q=&role=&status=&sort= — the user directory.
 * role: all | teacher | student · status: all | active | banned | unverified | incomplete
 * sort: newest | oldest | name | active. Filtering/sorting happen here so the client
 * can paginate a stable list; the directory is capped at 1,000 accounts.
 */
export default withApi(async (req, res) => {
  requireMethod(req, 'GET');
  requireAdmin(await authenticate(req));

  const q = String(req.query?.q ?? '').trim().toLowerCase();
  const role = String(req.query?.role ?? 'all');
  const status = String(req.query?.status ?? 'all');
  const sort = String(req.query?.sort ?? 'newest');

  const snap = await adminDb.collection('users').limit(MAX_ROWS).get();
  let rows = snap.docs.map(rowOf);

  if (role === 'teacher' || role === 'student') rows = rows.filter((row) => row.role === role);
  if (status === 'banned') rows = rows.filter((row) => row.banned);
  else if (status === 'active') rows = rows.filter((row) => !row.banned);
  else if (status === 'unverified') rows = rows.filter((row) => !row.emailVerified);
  else if (status === 'incomplete') rows = rows.filter((row) => !row.onboarded);

  if (q) {
    rows = rows.filter(
      (row) =>
        row.name.toLowerCase().includes(q) ||
        (row.email ?? '').toLowerCase().includes(q) ||
        (row.username ?? '').toLowerCase().includes(q) ||
        (row.publicId ?? '').toLowerCase().includes(q) ||
        row.uid.toLowerCase().includes(q),
    );
  }

  rows.sort((a, b) => {
    if (sort === 'oldest') return a.createdAt - b.createdAt;
    if (sort === 'name') return a.name.localeCompare(b.name);
    if (sort === 'active') return b.lastActiveAt - a.lastActiveAt;
    return b.createdAt - a.createdAt;
  });

  const body: AdminUsersResponse = { users: rows, total: rows.length, generatedAt: Date.now() };
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json(body);
});
