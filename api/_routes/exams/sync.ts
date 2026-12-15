import { z } from 'zod';
import { authenticate, requireTeacher } from '../../_lib/auth.js';
import { requireMethod, withApi } from '../../_lib/http.js';
import { parseBody } from '../../_lib/validate.js';
import { syncExam } from '../../_lib/publish.js';
import { examIdSchema } from '../../../shared/validation.js';
import type { SyncResponse } from '../../../shared/api-contract.js';

const schema = z.object({ examId: examIdSchema });

/** POST /api/exams/sync — refresh students' copies of a live exam after the teacher edited it. */
export default withApi(async (req, res) => {
  requireMethod(req, 'POST');
  const user = requireTeacher(await authenticate(req));
  const { examId } = await parseBody(req, schema);
  const updated = await syncExam(user, examId);
  const body: SyncResponse = { ok: true, updated };
  res.status(200).json(body);
});
