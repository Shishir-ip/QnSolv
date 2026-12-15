import { authenticate, requireOnboarded } from '../../_lib/auth.js';
import { updateProfile } from '../../_lib/account.js';
import { requireMethod, withApi } from '../../_lib/http.js';
import { parseBody } from '../../_lib/validate.js';
import { profileBody as schema } from '../../../shared/validation.js';
import type { ProfileResponse } from '../../../shared/api-contract.js';

/** POST /api/account/profile — edits the name / photo other users see. */
export default withApi(async (req, res) => {
  requireMethod(req, 'POST');
  const user = requireOnboarded(await authenticate(req));
  const record = await updateProfile(user.uid, await parseBody(req, schema));
  const body: ProfileResponse = { ok: true, user: record };
  res.status(200).json(body);
});
