import { authenticate, requireAdmin } from '../../_lib/auth.js';
import { requireMethod, withApi } from '../../_lib/http.js';
import { adminDb } from '../../_lib/firebase.js';
import type { AdminLogResponse } from '../../../shared/api-contract.js';

/** GET /api/admin/log — the most recent moderation actions, newest first. */
export default withApi(async (req, res) => {
  requireMethod(req, 'GET');
  requireAdmin(await authenticate(req));

  const snap = await adminDb.collection('adminLog').orderBy('at', 'desc').limit(100).get();
  const body: AdminLogResponse = {
    entries: snap.docs.map((doc) => ({
      id: doc.id,
      at: (doc.get('at') as number) ?? 0,
      actorUid: String(doc.get('actorUid') ?? ''),
      actorName: String(doc.get('actorName') ?? ''),
      action: String(doc.get('action') ?? ''),
      targetLabel: String(doc.get('targetLabel') ?? ''),
      detail: String(doc.get('detail') ?? ''),
    })),
    generatedAt: Date.now(),
  };
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json(body);
});
