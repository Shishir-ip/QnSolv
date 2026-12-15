import { authenticate, requireStudent } from '../../_lib/auth';
import { requireMethod, withApi } from '../../_lib/http';
import { parseBody } from '../../_lib/validate';
import { startAttempt } from '../../_lib/attempts';
import { startAttemptBody as schema } from '../../../shared/validation';
import type { StartAttemptResponse } from '../../../shared/api-contract';

/** POST /api/attempts/start — opens an attempt. The server starts the clock and builds the question order. */
export default withApi(async (req, res) => {
  requireMethod(req, 'POST');
  const user = requireStudent(await authenticate(req));
  const { examId, pledged } = await parseBody(req, schema);
  const plan = await startAttempt(user, examId, pledged === true);
  const body: StartAttemptResponse = plan;
  res.status(200).json(body);
});
