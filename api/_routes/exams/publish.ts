import { z } from 'zod';
import { authenticate, requireTeacher } from '../../_lib/auth';
import { requireMethod, withApi } from '../../_lib/http';
import { parseBody } from '../../_lib/validate';
import { publishExam } from '../../_lib/publish';
import { examIdSchema } from '../../../shared/validation';
import type { PublishResponse } from '../../../shared/api-contract';

const schema = z.object({ examId: examIdSchema });

/** POST /api/exams/publish — validates the exam, makes it visible to assigned students, notifies them. */
export default withApi(async (req, res) => {
  requireMethod(req, 'POST');
  const user = requireTeacher(await authenticate(req));
  const { examId } = await parseBody(req, schema);
  const result = await publishExam(user, examId);
  const body: PublishResponse = { ok: true, ...result };
  res.status(200).json(body);
});
