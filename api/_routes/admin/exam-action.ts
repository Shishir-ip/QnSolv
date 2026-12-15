import { authenticate, requireAdmin } from '../../_lib/auth.js';
import { ApiError, requireMethod, withApi } from '../../_lib/http.js';
import { parseBody } from '../../_lib/validate.js';
import { adminDb } from '../../_lib/firebase.js';
import { deleteExamData } from '../../_lib/exams.js';
import { logAdminAction } from '../../_lib/admin.js';
import { adminExamActionBody as schema } from '../../../shared/validation.js';
import type { AdminExamActionResponse } from '../../../shared/api-contract.js';

/**
 * POST /api/admin/exam-action — site-wide content moderation.
 * archive: unpublish an exam (students lose access, data is kept).
 * delete: remove the exam and everything attached to it.
 */
export default withApi(async (req, res) => {
  requireMethod(req, 'POST');
  const actor = requireAdmin(await authenticate(req));
  const { examId, action } = await parseBody(req, schema);

  const ref = adminDb.doc(`exams/${examId}`);
  const snap = await ref.get();
  if (!snap.exists) throw new ApiError(404, 'not_found', 'That exam no longer exists.');
  const title = String(snap.get('title') ?? examId);

  if (action === 'archive') {
    await ref.update({ status: 'archived', updatedAt: Date.now() });
    await logAdminAction(actor, 'exam_archive', title, 'Unpublished by the owner');
  } else {
    await deleteExamData(examId);
    await logAdminAction(actor, 'exam_delete', title, 'Exam and all attached data removed');
  }

  const body: AdminExamActionResponse = { ok: true, action };
  res.status(200).json(body);
});
