import { authenticate, requireAdmin } from '../../_lib/auth.js';
import { requireMethod, withApi } from '../../_lib/http.js';
import { parseBody } from '../../_lib/validate.js';
import { notifyMany } from '../../_lib/notify.js';
import { adminDb } from '../../_lib/firebase.js';
import { logAdminAction } from '../../_lib/admin.js';
import { broadcastBody as schema } from '../../../shared/validation.js';
import type { BroadcastResponse } from '../../../shared/api-contract.js';

/** POST /api/admin/broadcast — send an announcement to every user (or one role). */
export default withApi(async (req, res) => {
  requireMethod(req, 'POST');
  const owner = requireAdmin(await authenticate(req));
  const { title, body: text, audience } = await parseBody(req, schema);

  let query: FirebaseFirestore.Query = adminDb.collection('users');
  if (audience === 'students' || audience === 'teachers') query = query.where('role', '==', audience === 'students' ? 'student' : 'teacher');
  const snap = await query.select().get();
  const uids = snap.docs.map((doc) => doc.id);

  const sent = await notifyMany(uids, {
    type: 'announcement',
    title: title.trim(),
    body: text.trim(),
    data: { path: '/about' },
    from: { uid: owner.uid, name: owner.name },
  });

  await logAdminAction(owner, 'broadcast', title.trim(), `Announcement sent to ${sent} user(s) · audience: ${audience ?? 'all'}`);

  const body: BroadcastResponse = { ok: true, sent };
  res.status(200).json(body);
});
