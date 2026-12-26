import { authenticate, requireGuest } from '../../_lib/auth.js';
import { ApiError, forbidden, notFound, requireMethod, withApi } from '../../_lib/http.js';
import { parseBody } from '../../_lib/validate.js';
import { rateLimit } from '../../_lib/ratelimit.js';
import { adminDb } from '../../_lib/firebase.js';
import { verifyPassword, type PasswordRecord } from '../../_lib/passwords.js';
import { grantAccess, loadFullExam, type StudentIdentity } from '../../_lib/exams.js';
import { guestJoinBody as schema } from '../../../shared/validation.js';
import type { GuestJoinResponse } from '../../../shared/api-contract.js';

/**
 * POST /api/link/guest-join — anyone with the link takes a public exam without an account.
 * The client signs in anonymously with Firebase first; this route verifies that anonymous
 * token, checks the password server-side when the teacher set one, and grants guest access.
 */
export default withApi(async (req, res) => {
  requireMethod(req, 'POST');
  const user = requireGuest(await authenticate(req));
  const { examId, name, password, class: guestClass, studentId, extra } = await parseBody(req, schema);
  await rateLimit(`guest-join:${user.uid}`, 30, 60_000);

  const full = await loadFullExam(examId);
  if (!full || full.exam.status !== 'published') {
    throw notFound('This exam link is not active. It may have been removed or unpublished.');
  }
  const exam = full.exam;
  if (exam.settings.publicAccess !== true) {
    throw forbidden('This exam is not open to guests. Sign in with a student account to join.', 'public_access_disabled');
  }

  const accessRef = adminDb.doc(`exams/${examId}/access/${user.uid}`);
  const hasAccess = (await accessRef.get()).exists;

  if (!hasAccess) {
    if (exam.settings.requirePassword) {
      // Guessing is throttled per guest and exam, exactly like the signed-in link join.
      await rateLimit(`password:${user.uid}:${examId}`, 8, 10 * 60_000);
      const stored = (await adminDb.doc(`exams/${examId}/private/password`).get()).data() as PasswordRecord | undefined;
      if (!password || !verifyPassword(password, stored ?? null)) {
        throw new ApiError(403, 'wrong_password', 'That password is not correct.');
      }
    }
    const self: StudentIdentity = {
      uid: user.uid,
      name,
      username: '',
      publicId: '',
      photoURL: null,
      email: null,
    };
    await grantAccess(full, new Map([[user.uid, self]]), { uid: exam.ownerUid }, 'guest', {
      class: guestClass ?? '',
      studentId: studentId ?? '',
      extra: extra ?? '',
    });
  }

  const body: GuestJoinResponse = { ok: true, examId };
  res.status(200).json(body);
});
