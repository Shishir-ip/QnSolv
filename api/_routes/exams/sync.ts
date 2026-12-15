import { z } from 'zod';
import { authenticate, requireTeacher } from '../../_lib/auth';
import { requireMethod, withApi } from '../../_lib/http';
import { parseBody } from '../../_lib/validate';
import { syncExam } from '../../_lib/publish';
import { examIdSchema } from '../../../shared/validation';
import type { SyncResponse } from '../../../shared/api-contract';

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
