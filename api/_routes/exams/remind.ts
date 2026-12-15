import { z } from 'zod';
import { authenticate, requireTeacher } from '../../_lib/auth.js';
import { badRequest, requireMethod, withApi } from '../../_lib/http.js';
import { parseBody } from '../../_lib/validate.js';
import { notifyMany } from '../../_lib/notify.js';
import { adminDb } from '../../_lib/firebase.js';
import { examRef, ownedExam } from '../../_lib/exams.js';
import { examIdSchema } from '../../../shared/validation.js';
import type { RemindResponse } from '../../../shared/api-contract.js';
import type { LatestAttempt } from '../../../shared/types.js';

const schema = z.object({ examId: examIdSchema });

/** POST /api/exams/remind — nudge every student who has access but has not finished the exam. */
export default withApi(async (req, res) => {
  requireMethod(req, 'POST');
  const user = requireTeacher(await authenticate(req));
  const { examId } = await parseBody(req, schema);
  const full = await ownedExam(user, examId);
  if (full.exam.status !== 'published') throw badRequest('Publish the exam before reminding students.');

  const access = await examRef(examId).collection('access').get();
  const uids = access.docs.map((doc) => doc.id);
  const pending: string[] = [];
  for (let i = 0; i < uids.length; i += 100) {
    const slice = uids.slice(i, i + 100);
    const pointers = await adminDb.getAll(...slice.map((uid) => adminDb.doc(`exams/${examId}/attempts/${uid}`)));
    pointers.forEach((snap, index) => {
      const status = snap.get('status') as LatestAttempt['status'] | undefined;
      if (status !== 'graded' && status !== 'submitted') pending.push(slice[index]!);
    });
  }

  const reminded = await notifyMany(pending, {
    type: 'exam_reminder',
    title: 'Reminder',
    body: `You still have "${full.exam.title}" to complete${full.exam.settings.deadlineAt ? ' before the deadline' : ''}.`,
    data: { examId, path: `/student/exams/${examId}` },
    from: { uid: user.uid, name: user.name },
  });

  const body: RemindResponse = { ok: true, reminded };
  res.status(200).json(body);
});
