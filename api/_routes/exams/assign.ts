import { z } from 'zod';
import { authenticate, requireTeacher } from '../../_lib/auth.js';
import { badRequest, requireMethod, withApi } from '../../_lib/http.js';
import { parseBody } from '../../_lib/validate.js';
import { notifyMany } from '../../_lib/notify.js';
import { grantAccess, ownedExam, resolveStudents } from '../../_lib/exams.js';
import { examIdSchema, uidSchema } from '../../../shared/validation.js';
import type { AssignResponse } from '../../../shared/api-contract.js';

const schema = z.object({ examId: examIdSchema, uids: z.array(uidSchema).min(1).max(500) });

/** POST /api/exams/assign — give students access, add them to the roster and notify them. */
export default withApi(async (req, res) => {
  requireMethod(req, 'POST');
  const user = requireTeacher(await authenticate(req));
  const { examId, uids } = await parseBody(req, schema);
  const full = await ownedExam(user, examId);
  const students = await resolveStudents(uids);
  if (students.size === 0) throw badRequest('None of those students could be found. Check the usernames or IDs.');

  await grantAccess(full, students, user, 'assign');

  // Drafts stay quiet: students hear about an exam when it is published.
  const live = full.exam.status === 'published';
  if (live) {
    await notifyMany([...students.keys()], {
      type: 'exam_assigned',
      title: 'New exam assigned',
      body: `"${full.exam.title}" by ${user.name} is waiting for you.`,
      data: { examId, path: `/student/exams/${examId}` },
      from: { uid: user.uid, name: user.name },
    });
  }

  const body: AssignResponse = { ok: true, assigned: students.size, notified: live ? students.size : 0 };
  res.status(200).json(body);
});
