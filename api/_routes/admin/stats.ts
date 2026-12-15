import { authenticate, requireAdmin } from '../../_lib/auth.js';
import { requireMethod, withApi } from '../../_lib/http.js';
import { adminDb } from '../../_lib/firebase.js';
import type { AdminStatsResponse } from '../../../shared/api-contract.js';
import type { Role } from '../../../shared/types.js';

const DAY = 86_400_000;

async function count(query: FirebaseFirestore.Query): Promise<number> {
  return (await query.count().get()).data().count;
}

/** GET /api/admin/stats — owner-only dashboard: who uses the app, how much, and on which version. */
export default withApi(async (req, res) => {
  requireMethod(req, 'GET');
  requireAdmin(await authenticate(req));

  const users = adminDb.collection('users');
  const exams = adminDb.collection('exams');
  const now = Date.now();

  const [total, students, teachers, unverified, banned, examCount, publishedExams, submissions, questions, today, week, month, recentSnap, signupsSnap, versionsSnap] =
    await Promise.all([
      count(users),
      count(users.where('role', '==', 'student')),
      count(users.where('role', '==', 'teacher')),
      count(users.where('emailVerified', '==', false)),
      count(users.where('banned', '==', true)),
      count(exams),
      count(exams.where('status', '==', 'published')),
      count(adminDb.collection('submissions')),
      count(adminDb.collectionGroup('questions')),
      count(users.where('lastActiveAt', '>=', now - DAY)),
      count(users.where('lastActiveAt', '>=', now - 7 * DAY)),
      count(users.where('lastActiveAt', '>=', now - 30 * DAY)),
      users.orderBy('createdAt', 'desc').limit(8).get(),
      users.orderBy('createdAt').where('createdAt', '>=', now - 30 * DAY).select('createdAt').get(),
      users.select('appVersion').limit(3000).get(),
    ]);

  const buckets = new Map<string, number>();
  for (let i = 29; i >= 0; i--) buckets.set(dayKey(now - i * DAY), 0);
  for (const doc of signupsSnap.docs) {
    const createdAt = doc.get('createdAt') as number | undefined;
    if (typeof createdAt !== 'number') continue;
    const key = dayKey(createdAt);
    buckets.set(key, (buckets.get(key) ?? 0) + 1);
  }

  const versionCounts = new Map<string, number>();
  for (const doc of versionsSnap.docs) {
    const version = (doc.get('appVersion') as string | undefined) || 'unknown';
    versionCounts.set(version, (versionCounts.get(version) ?? 0) + 1);
  }

  const body: AdminStatsResponse = {
    users: { total, students, teachers, unverified, banned },
    active: { today, week, month },
    content: { exams: examCount, publishedExams, submissions, questions },
    signups: [...buckets].map(([day, value]) => ({ day, count: value })),
    versions: [...versionCounts].map(([version, value]) => ({ version, count: value })).sort((a, b) => b.count - a.count).slice(0, 8),
    recentUsers: recentSnap.docs.map((doc) => ({
      uid: doc.id,
      name: String(doc.get('name') ?? ''),
      email: (doc.get('email') as string | null) ?? null,
      role: (doc.get('role') as Role | null) ?? null,
      photoURL: (doc.get('photoURL') as string | null) ?? null,
      createdAt: (doc.get('createdAt') as number) ?? 0,
    })),
    generatedAt: now,
  };
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json(body);
});

function dayKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}
