import { z } from 'zod';
import { authenticate, requireTeacher } from '../../_lib/auth';
import { requireMethod, withApi } from '../../_lib/http';
import { parseBody } from '../../_lib/validate';
import { ownedExam } from '../../_lib/exams';
import { finalizeExpired } from '../../_lib/attempts';
import { examIdSchema } from '../../../shared/validation';
import type { FinalizeResponse } from '../../../shared/api-contract';

const schema = z.object({ examId: examIdSchema });

/** POST /api/exams/finalize — auto-submits attempts whose time ran out while still "open". */
export default withApi(async (req, res) => {
  requireMethod(req, 'POST');
  const user = requireTeacher(await authenticate(req));
  const { examId } = await parseBody(req, schema);
  await ownedExam(user, examId);
  const finalized = await finalizeExpired(examId);
  const body: FinalizeResponse = { ok: true, finalized };
  res.status(200).json(body);
});
