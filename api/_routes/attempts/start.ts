import { authenticate, requireStudentOrGuest } from '../../_lib/auth.js';
import { requireMethod, withApi } from '../../_lib/http.js';
import { parseBody } from '../../_lib/validate.js';
import { startAttempt } from '../../_lib/attempts.js';
import { startAttemptBody as schema } from '../../../shared/validation.js';
import type { StartAttemptResponse } from '../../../shared/api-contract.js';

/** POST /api/attempts/start — opens an attempt. The server starts the clock and builds the question order. */
export default withApi(async (req, res) => {
  requireMethod(req, 'POST');
  const user = requireStudentOrGuest(await authenticate(req));
  const { examId, pledged } = await parseBody(req, schema);
  const plan = await startAttempt(user, examId, pledged === true);
  const body: StartAttemptResponse = plan;
  res.status(200).json(body);
});
