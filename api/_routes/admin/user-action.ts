import { authenticate, requireAdmin } from '../../_lib/auth.js';
import { ApiError, requireMethod, withApi } from '../../_lib/http.js';
import { parseBody } from '../../_lib/validate.js';
import { adminAuth, adminDb } from '../../_lib/firebase.js';
import { logAdminAction, purgeAccount, setBanned } from '../../_lib/admin.js';
import { adminUserActionBody as schema } from '../../../shared/validation.js';
import type { AdminUserActionResponse } from '../../../shared/api-contract.js';

/**
 * POST /api/admin/user-action — moderation: ban / unban / revoke sessions / delete.
 * The owner account and the acting admin itself can never be targeted.
 */
export default withApi(async (req, res) => {
  requireMethod(req, 'POST');
  const actor = requireAdmin(await authenticate(req));
  const { uid, action, reason } = await parseBody(req, schema);

  if (uid === actor.uid) throw new ApiError(400, 'self_target', 'You cannot moderate your own account from here.');
  const adminEmail = (process.env.ADMIN_EMAIL ?? '').trim().toLowerCase();

  const targetSnap = await adminDb.doc(`users/${uid}`).get();
  if (!targetSnap.exists) throw new ApiError(404, 'not_found', 'That account no longer exists.');
  const targetEmail = String(targetSnap.get('email') ?? '').toLowerCase();
  if (adminEmail && targetEmail === adminEmail) {
    throw new ApiError(403, 'protected_account', 'The owner account cannot be moderated.');
  }
  const label = String(targetSnap.get('name') ?? '') || targetEmail || uid;

  if (action === 'ban') {
    await setBanned(uid, true, actor, (reason ?? '').trim() || 'No reason provided');
    await logAdminAction(actor, 'ban', label, (reason ?? '').trim() || 'Suspended without a note');
  } else if (action === 'unban') {
    await setBanned(uid, false, actor, '');
    await logAdminAction(actor, 'unban', label, 'Suspension lifted');
  } else if (action === 'revoke') {
    await adminAuth.revokeRefreshTokens(uid);
    await logAdminAction(actor, 'revoke', label, 'Signed out of all devices');
  } else {
    await purgeAccount(uid);
    await adminAuth.deleteUser(uid);
    await logAdminAction(actor, 'delete', label, 'Account and all its data removed');
  }

  const body: AdminUserActionResponse = { ok: true, action };
  res.status(200).json(body);
});
