import { authenticate, requireTeacher } from '../../_lib/auth';
import { requireMethod, withApi } from '../../_lib/http';
import { parseBody } from '../../_lib/validate';
import { adminDb } from '../../_lib/firebase';
import { rosterRemoveBody as schema } from '../../../shared/validation';
import type { RosterRemoveResponse } from '../../../shared/api-contract';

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
