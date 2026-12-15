import { authenticate, requireOnboarded } from '../../_lib/auth.js';
import { ApiError, requireMethod, withApi } from '../../_lib/http.js';
import { parseBody } from '../../_lib/validate.js';
import { rateLimit } from '../../_lib/ratelimit.js';
import { adminAuth } from '../../_lib/firebase.js';
import { purgeAccount } from '../../_lib/admin.js';
import { deleteAccountBody as schema } from '../../../shared/validation.js';
import type { DeleteAccountResponse } from '../../../shared/api-contract.js';

const REAUTH_WINDOW_SEC = 15 * 60;

/**
 * POST /api/account/delete — the "right to be forgotten". Removes the account's exams,
 * results, claims and profile, then the sign-in itself. Requires a very recent login.
 */
export default withApi(async (req, res) => {
  requireMethod(req, 'POST');
  const user = requireOnboarded(await authenticate(req));
  await parseBody(req, schema);

  if (Date.now() / 1000 - user.authTime > REAUTH_WINDOW_SEC) {
    throw new ApiError(403, 'reauth_required', 'For your safety, please sign in again right before deleting your account.');
  }
  await rateLimit(`delete:${user.uid}`, 3, 60 * 60_000);

  await purgeAccount(user.uid);
  await adminAuth.deleteUser(user.uid);

  const body: DeleteAccountResponse = { ok: true };
  res.status(200).json(body);
});
