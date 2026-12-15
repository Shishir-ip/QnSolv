import { authenticate, requireAdmin } from '../../_lib/auth.js';
import { requireMethod, withApi } from '../../_lib/http.js';
import { adminDb } from '../../_lib/firebase.js';
import type { AdminExamRow, AdminExamsResponse } from '../../../shared/api-contract.js';

const MAX_ROWS = 1000;

/**
 * GET /api/admin/exams?q=&status=&sort= — every exam on the site with its owner.
 * status: all | draft | published | archived · sort: newest | oldest | title | attempts.
 */
export default withApi(async (req, res) => {
  requireMethod(req, 'GET');
  requireAdmin(await authenticate(req));

  const q = String(req.query?.q ?? '').trim().toLowerCase();
  const status = String(req.query?.status ?? 'all');
  const sort = String(req.query?.sort ?? 'newest');

  const snap = await adminDb.collection('exams').limit(MAX_ROWS).get();
  const ownerIds = [...new Set(snap.docs.map((doc) => String(doc.get('ownerUid') ?? '')).filter(Boolean))];
  const owners = new Map<string, { name: string; email: string | null }>();
  if (ownerIds.length > 0) {
    const docs = await adminDb.getAll(...ownerIds.map((uid) => adminDb.doc(`users/${uid}`)));
    for (const doc of docs) {
      owners.set(doc.id, {
        name: String(doc.get('name') ?? '') || 'Deleted account',
        email: (doc.get('email') as string | null) ?? null,
      });
    }
  }

  let rows: AdminExamRow[] = snap.docs.map((doc) => {
    const ownerUid = String(doc.get('ownerUid') ?? '');
    const owner = owners.get(ownerUid);
    const stats = (doc.get('stats') as { assigned?: number; attempts?: number; avgPercent?: number | null } | undefined) ?? {};
    return {
      id: doc.id,
      title: String(doc.get('title') ?? ''),
      subject: String(doc.get('subject') ?? ''),
      status: String(doc.get('status') ?? 'draft'),
      ownerUid,
      ownerName: owner?.name ?? 'Deleted account',
      ownerEmail: owner?.email ?? null,
      createdAt: (doc.get('createdAt') as number) ?? 0,
      updatedAt: (doc.get('updatedAt') as number) ?? 0,
      publishedAt: (doc.get('publishedAt') as number | null) ?? null,
      questionCount: (doc.get('questionCount') as number) ?? 0,
      totalMarks: (doc.get('totalMarks') as number) ?? 0,
      assigned: stats.assigned ?? 0,
      attempts: stats.attempts ?? 0,
      avgPercent: stats.avgPercent ?? null,
    };
  });

  if (status === 'draft' || status === 'published' || status === 'archived') rows = rows.filter((row) => row.status === status);
  if (q) {
    rows = rows.filter(
      (row) =>
        row.title.toLowerCase().includes(q) ||
        row.subject.toLowerCase().includes(q) ||
        row.ownerName.toLowerCase().includes(q) ||
        (row.ownerEmail ?? '').toLowerCase().includes(q) ||
        row.id.includes(q),
    );
  }

  rows.sort((a, b) => {
    if (sort === 'oldest') return a.createdAt - b.createdAt;
    if (sort === 'title') return a.title.localeCompare(b.title);
    if (sort === 'attempts') return b.attempts - a.attempts;
    return b.createdAt - a.createdAt;
  });

  const body: AdminExamsResponse = { exams: rows, total: rows.length, generatedAt: Date.now() };
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json(body);
});
