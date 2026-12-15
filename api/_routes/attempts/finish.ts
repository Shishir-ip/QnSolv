import { authenticate } from '../../_lib/auth';
import { requireMethod, withApi } from '../../_lib/http';
import { parseBody } from '../../_lib/validate';
import { finishAttemptBody as schema } from '../../../shared/validation';
import { finishAttempt } from '../../_lib/attempts';
import type { FinishAttemptResponse } from '../../../shared/api-contract';

/** POST /api/attempts/finish — closes the attempt, marks it on the server and returns the result. */
export default withApi(async (req, res) => {
  requireMethod(req, 'POST');
  const user = await authenticate(req);
  const { submissionId } = await parseBody(req, schema);
  const result = await finishAttempt(user, req, submissionId);
  const body: FinishAttemptResponse = { ok: true, ...result };
  res.status(200).json(body);
});
