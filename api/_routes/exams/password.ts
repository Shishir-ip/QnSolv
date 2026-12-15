import { z } from 'zod';
import { authenticate, requireTeacher } from '../../_lib/auth.js';
import { requireMethod, withApi } from '../../_lib/http.js';
import { parseBody } from '../../_lib/validate.js';
import { adminDb } from '../../_lib/firebase.js';
import { hashPassword } from '../../_lib/passwords.js';
import { examRef, ownedExam } from '../../_lib/exams.js';
import { examIdSchema } from '../../../shared/validation.js';
import { LIMITS } from '../../../shared/constants.js';
import type { PasswordResponse } from '../../../shared/api-contract.js';

const schema = z.object({
  examId: examIdSchema,
  password: z.string().min(LIMITS.minPasswordLength).max(LIMITS.maxPasswordLength).nullable(),
});

/**
 * POST /api/exams/password — set (string) or remove (null) the password students need to join
 * through a shared link. Only a salted hash is stored, in a document no client can read.
 */
export default withApi(async (req, res) => {
  requireMethod(req, 'POST');
  const user = requireTeacher(await authenticate(req));
  const { examId, password } = await parseBody(req, schema);
  await ownedExam(user, examId);

  const secretRef = examRef(examId).collection('private').doc('password');
  const batch = adminDb.batch();
  if (password === null) {
    batch.delete(secretRef);
    batch.update(examRef(examId), { 'settings.requirePassword': false, updatedAt: Date.now() });
  } else {
    batch.set(secretRef, { ...hashPassword(password), updatedAt: Date.now(), setBy: user.uid });
    batch.update(examRef(examId), { 'settings.requirePassword': true, updatedAt: Date.now() });
  }
  await batch.commit();

  const body: PasswordResponse = { ok: true, hasPassword: password !== null };
  res.status(200).json(body);
});
