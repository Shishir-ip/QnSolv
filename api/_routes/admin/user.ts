import { authenticate, requireAdmin } from '../../_lib/auth.js';
import { ApiError, requireMethod, withApi } from '../../_lib/http.js';
import { adminDb } from '../../_lib/firebase.js';
import type { AdminUserDetailResponse } from '../../../shared/api-contract.js';
import type { Role } from '../../../shared/types.js';

async function count(query: FirebaseFirestore.Query): Promise<number> {
  return (await query.count().get()).data().count;
}

/** GET /api/admin/user?uid= — full profile, activity counts and recent content for one account. */
export default withApi(async (req, res) => {
  requireMethod(req, 'GET');
  requireAdmin(await authenticate(req));

  const uid = String(req.query?.uid ?? '');
  if (!uid) throw new ApiError(400, 'bad_request', 'Missing uid.');
  const snap = await adminDb.doc(`users/${uid}`).get();
  if (!snap.exists) throw new ApiError(404, 'not_found', 'That account no longer exists.');
  const doc = snap;

  const user: AdminUserDetailResponse['user'] = {
    uid: doc.id,
    name: String(doc.get('name') ?? ''),
    username: (doc.get('username') as string | null) ?? null,
    usernameDisplay: (doc.get('usernameDisplay') as string | null) ?? null,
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
    provider: String(doc.get('provider') ?? 'password'),
  };

  const ban =
    user.banned
      ? {
          reason: String(doc.get('banReason') ?? ''),
          at: (doc.get('bannedAt') as number) ?? 0,
          byName: String(doc.get('bannedBy') ?? ''),
        }
      : null;

  const examsQuery = adminDb.collection('exams').where('ownerUid', '==', uid);
  const submissionsQuery = adminDb.collection('submissions').where('studentUid', '==', uid);
  const [exams, publishedExams, submissions, roster, bankItems, examsSnap, submissionsSnap] = await Promise.all([
    count(examsQuery),
    count(examsQuery.where('status', '==', 'published')),
    count(submissionsQuery),
    count(adminDb.collection(`users/${uid}/students`)),
    count(adminDb.collection(`bank/${uid}/items`)),
    examsQuery.select('title', 'subject', 'status', 'createdAt', 'questionCount', 'stats').get(),
    submissionsQuery.select('examId', 'status', 'grading', 'submittedAt').get(),
  ]);

  const recentExams = examsSnap.docs
    .map((exam) => ({
      id: exam.id,
      title: String(exam.get('title') ?? ''),
      subject: String(exam.get('subject') ?? ''),
      status: String(exam.get('status') ?? 'draft'),
      createdAt: (exam.get('createdAt') as number) ?? 0,
      questionCount: (exam.get('questionCount') as number) ?? 0,
      attempts: ((exam.get('stats') as { attempts?: number } | undefined)?.attempts) ?? 0,
    }))
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 6);

  const recentSubs = submissionsSnap.docs
    .map((sub) => ({
      id: sub.id,
      examId: String(sub.get('examId') ?? ''),
      status: String(sub.get('status') ?? ''),
      percent: ((sub.get('grading') as { percent?: number } | null)?.percent) ?? null,
      submittedAt: (sub.get('submittedAt') as number | null) ?? null,
    }))
    .sort((a, b) => (b.submittedAt ?? 0) - (a.submittedAt ?? 0))
    .slice(0, 6);

  const examTitles = new Map<string, string>();
  const missing = [...new Set(recentSubs.map((sub) => sub.examId))].filter((id) => id && !examTitles.has(id));
  if (missing.length > 0) {
    const refs = missing.map((id) => adminDb.doc(`exams/${id}`));
    const docs = await adminDb.getAll(...refs);
    for (const exam of docs) if (exam.exists) examTitles.set(exam.id, String(exam.get('title') ?? 'Deleted exam'));
  }

  const body: AdminUserDetailResponse = {
    user,
    ban,
    counts: { exams, publishedExams, submissions, roster, bankItems },
    recentExams,
    recentSubmissions: recentSubs.map((sub) => ({ ...sub, examTitle: examTitles.get(sub.examId) ?? 'Deleted exam' })),
    generatedAt: Date.now(),
  };
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json(body);
});
