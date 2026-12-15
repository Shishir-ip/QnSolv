import { z } from 'zod';
import { authenticate, requireTeacher } from '../../_lib/auth.js';
import { requireMethod, withApi } from '../../_lib/http.js';
import { parseBody } from '../../_lib/validate.js';
import { deleteExamData, loadFullExam } from '../../_lib/exams.js';
import { examIdSchema } from '../../../shared/validation.js';
import type { DeleteExamResponse } from '../../../shared/api-contract.js';

const schema = z.object({ examId: examIdSchema });

/** POST /api/exams/delete — removes the exam with its questions, results and students' list entries. */
export default withApi(async (req, res) => {
  requireMethod(req, 'POST');
  const user = requireTeacher(await authenticate(req));
  const { examId } = await parseBody(req, schema);
  const full = await loadFullExam(examId);
  if (!full || full.exam.ownerUid !== user.uid) {
    // Not the owner: answer as if the exam did not exist so ids can't be probed.
    res.status(200).json({ ok: true } satisfies DeleteExamResponse);
    return;
  }
  await deleteExamData(examId);
  res.status(200).json({ ok: true } satisfies DeleteExamResponse);
});
