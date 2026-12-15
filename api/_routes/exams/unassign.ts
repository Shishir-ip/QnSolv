import { z } from 'zod';
import { authenticate, requireTeacher } from '../../_lib/auth.js';
import { requireMethod, withApi } from '../../_lib/http.js';
import { parseBody } from '../../_lib/validate.js';
import { ownedExam, revokeAccess } from '../../_lib/exams.js';
import { examIdSchema, uidSchema } from '../../../shared/validation.js';
import type { UnassignResponse } from '../../../shared/api-contract.js';

const schema = z.object({ examId: examIdSchema, uids: z.array(uidSchema).min(1).max(500) });

/** POST /api/exams/unassign — remove students' access and their list entry. */
export default withApi(async (req, res) => {
  requireMethod(req, 'POST');
  const user = requireTeacher(await authenticate(req));
  const { examId, uids } = await parseBody(req, schema);
  await ownedExam(user, examId);
  const removed = await revokeAccess(examId, uids);
  const body: UnassignResponse = { ok: true, removed };
  res.status(200).json(body);
});
