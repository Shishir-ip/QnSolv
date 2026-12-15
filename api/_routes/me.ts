import { authenticate, requireOnboarded } from '../_lib/auth.js';
import { requireMethod, withApi } from '../_lib/http.js';
import { adminDb } from '../_lib/firebase.js';
import type { MeResponse } from '../../shared/api-contract.js';

/** Facts about the signed-in account that only the server can vouch for (admin flag, verification). */
export default withApi(async (req, res) => {
  requireMethod(req, 'GET');
  const user = requireOnboarded(await authenticate(req));

  // Clients may not edit their record's identity fields, so the verification flag is synced here.
  if (user.record && user.record.emailVerified !== user.emailVerified) {
    await adminDb.doc(`users/${user.uid}`).update({ emailVerified: user.emailVerified }).catch(() => {});
  }

  const body: MeResponse = {
    uid: user.uid,
    email: user.email,
    emailVerified: user.emailVerified,
    role: user.role,
    name: user.name,
    username: user.username,
    isAdmin: user.isAdmin,
    onboarded: user.onboarded,
  };
  res.status(200).json(body);
});
