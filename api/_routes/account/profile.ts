import { authenticate, requireOnboarded } from '../../_lib/auth';
import { updateProfile } from '../../_lib/account';
import { requireMethod, withApi } from '../../_lib/http';
import { parseBody } from '../../_lib/validate';
import { profileBody as schema } from '../../../shared/validation';
import type { ProfileResponse } from '../../../shared/api-contract';

/** POST /api/account/profile — edits the name / photo other users see. */
export default withApi(async (req, res) => {
  requireMethod(req, 'POST');
  const user = requireOnboarded(await authenticate(req));
  const record = await updateProfile(user.uid, await parseBody(req, schema));
  const body: ProfileResponse = { ok: true, user: record };
  res.status(200).json(body);
});
