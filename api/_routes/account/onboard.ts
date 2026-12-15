import { authenticate } from '../../_lib/auth.js';
import { clientInfo, onboardAccount } from '../../_lib/account.js';
import { ApiError, requireMethod, withApi } from '../../_lib/http.js';
import { parseBody } from '../../_lib/validate.js';
import { rateLimit } from '../../_lib/ratelimit.js';
import { onboardBody as schema } from '../../../shared/validation.js';
import type { OnboardResponse } from '../../../shared/api-contract.js';

/** POST /api/account/onboard — sets up the identity after the very first sign-in. */
export default withApi(async (req, res) => {
  requireMethod(req, 'POST');
  const user = await authenticate(req);
  if (user.onboarded) throw new ApiError(409, 'already_onboarded', 'Your profile is already set up.');
  await rateLimit(`onboard:${user.uid}`, 6, 60 * 60_000);
  const record = await onboardAccount(user.uid, await parseBody(req, schema), clientInfo(req));
  const body: OnboardResponse = { ok: true, user: record };
  res.status(200).json(body);
});
