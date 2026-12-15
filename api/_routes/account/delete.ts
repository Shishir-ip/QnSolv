import { authenticate, requireOnboarded } from '../../_lib/auth.js';
import { ApiError, requireMethod, withApi } from '../../_lib/http.js';
import { parseBody } from '../../_lib/validate.js';
import { rateLimit } from '../../_lib/ratelimit.js';
import { adminAuth, adminDb } from '../../_lib/firebase.js';
import { deleteExamData } from '../../_lib/exams.js';
import { removeStudentFromBoard } from '../../_lib/attempts.js';
import { deleteAccountBody as schema } from '../../../shared/validation.js';
import type { DeleteAccountResponse } from '../../../shared/api-contract.js';

const REAUTH_WINDOW_SEC = 15 * 60;

/** Deletes every document a query matches, in batches (Firestore caps one batch at 500 writes). */
async function deleteWhere(query: FirebaseFirestore.Query): Promise<number> {
  let deleted = 0;
  for (;;) {
    const snap = await query.limit(300).get();
    if (snap.empty) return deleted;
    const batch = adminDb.batch();
    snap.docs.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
    deleted += snap.size;
  }
}

/**
 * POST /api/account/delete — the "right to be forgotten". Removes the account's exams,
 * results, claims and profile, then the sign-in itself. Requires a very recent login.
 */
export default withApi(async (req, res) => {
  requireMethod(req, 'POST');
  const user = requireOnboarded(await authenticate(req));
  await parseBody(req, schema);

  if (Date.now() / 1000 - user.authTime > REAUTH_WINDOW_SEC) {
    throw new ApiError(403, 'reauth_required', 'For your safety, please sign in again right before deleting your account.');
  }
  await rateLimit(`delete:${user.uid}`, 3, 60 * 60_000);

  const { uid } = user;
  const profile = (await adminDb.doc(`users/${uid}`).get()).data() ?? {};

  // Exams this user teaches, with everything hanging off them.
  const owned = await adminDb.collection('exams').where('ownerUid', '==', uid).select().get();
  for (const doc of owned.docs) await deleteExamData(doc.id);

  // Everything this user did as a student, including their rows on exam leaderboards.
  const attempts = adminDb.collection('submissions').where('studentUid', '==', uid);
  const examIds = new Set((await attempts.select('examId').get()).docs.map((doc) => doc.get('examId') as string));
  await deleteWhere(attempts);
  for (const examId of examIds) await removeStudentFromBoard(examId, uid);

  const inbox = await adminDb.collection(`users/${uid}/inbox`).select().get();
  for (const doc of inbox.docs) {
    const examId = doc.id;
    const batch = adminDb.batch();
    batch.delete(adminDb.doc(`exams/${examId}/access/${uid}`));
    batch.delete(adminDb.doc(`exams/${examId}/attempts/${uid}`));
    batch.delete(adminDb.doc(`exams/${examId}/exceptions/${uid}`));
    batch.delete(doc.ref);
    await batch.commit();
  }

  for (const path of [`notifications/${uid}/items`, `users/${uid}/tokens`, `users/${uid}/students`, `bank/${uid}/items`]) {
    await deleteWhere(adminDb.collection(path));
  }
  if (typeof profile.username === 'string') await adminDb.doc(`usernames/${profile.username}`).delete();
  if (typeof profile.publicId === 'string') await adminDb.doc(`ids/${profile.publicId}`).delete();
  await adminDb.doc(`profiles/${uid}`).delete();
  await adminDb.doc(`users/${uid}`).delete();

  await adminAuth.deleteUser(uid);

  const body: DeleteAccountResponse = { ok: true };
  res.status(200).json(body);
});
