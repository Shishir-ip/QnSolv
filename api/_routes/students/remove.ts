import { authenticate, requireTeacher } from '../../_lib/auth.js';
import { requireMethod, withApi } from '../../_lib/http.js';
import { parseBody } from '../../_lib/validate.js';
import { adminDb } from '../../_lib/firebase.js';
import { rosterRemoveBody as schema } from '../../../shared/validation.js';
import type { RosterRemoveResponse } from '../../../shared/api-contract.js';

/** POST /api/students/remove — forget saved students. Exam access and results are not affected. */
export default withApi(async (req, res) => {
  requireMethod(req, 'POST');
  const user = requireTeacher(await authenticate(req));
  const { uids } = await parseBody(req, schema);
  const unique = [...new Set(uids)];
  const batch = adminDb.batch();
  for (const uid of unique) batch.delete(adminDb.doc(`users/${user.uid}/students/${uid}`));
  await batch.commit();
  const body: RosterRemoveResponse = { ok: true, removed: unique.length };
  res.status(200).json(body);
});
