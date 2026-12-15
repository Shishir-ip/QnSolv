import { authenticate, requireStudent } from '../../_lib/auth.js';
import { ApiError, forbidden, notFound, requireMethod, withApi } from '../../_lib/http.js';
import { parseBody } from '../../_lib/validate.js';
import { rateLimit } from '../../_lib/ratelimit.js';
import { adminDb } from '../../_lib/firebase.js';
import { verifyPassword, type PasswordRecord } from '../../_lib/passwords.js';
import { grantAccess, loadFullExam, type StudentIdentity } from '../../_lib/exams.js';
import { linkJoinBody as schema } from '../../../shared/validation.js';
import type { LinkJoinResponse } from '../../../shared/api-contract.js';

/**
 * POST /api/link/join — a student opens a shared link. If the teacher protected the link,
 * the password is checked here (never on the client) before access is granted.
 */
export default withApi(async (req, res) => {
  requireMethod(req, 'POST');
  const user = requireStudent(await authenticate(req));
  const { examId, password } = await parseBody(req, schema);
  await rateLimit(`join:${user.uid}`, 30, 60_000);

  const full = await loadFullExam(examId);
  if (!full || full.exam.status !== 'published') {
    throw notFound('This exam link is not active. It may have been removed or unpublished.');
  }
  const exam = full.exam;
  const accessRef = adminDb.doc(`exams/${examId}/access/${user.uid}`);
  const hasAccess = (await accessRef.get()).exists;

  if (!hasAccess) {
    if (!exam.settings.linkSharing) {
      throw forbidden('This exam is only available to students the teacher has assigned.', 'link_disabled');
    }
    if (exam.settings.requirePassword) {
      // Guessing is throttled per student and exam.
      await rateLimit(`password:${user.uid}:${examId}`, 8, 10 * 60_000);
      const stored = (await adminDb.doc(`exams/${examId}/private/password`).get()).data() as PasswordRecord | undefined;
      if (!password || !verifyPassword(password, stored ?? null)) {
        throw new ApiError(403, 'wrong_password', 'That password is not correct.');
      }
    }
    const self: StudentIdentity = {
      uid: user.uid,
      name: user.name || 'Student',
      username: user.username ?? '',
      publicId: user.publicId ?? '',
      photoURL: user.photoURL ?? null,
      email: user.email,
    };
    await grantAccess(full, new Map([[user.uid, self]]), { uid: exam.ownerUid }, 'link');
  }

  const body: LinkJoinResponse = { ok: true, examId };
  res.status(200).json(body);
});
