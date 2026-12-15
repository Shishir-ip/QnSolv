import { z } from 'zod';
import { authenticate, requireTeacher } from '../../_lib/auth.js';
import { notFound, requireMethod, withApi } from '../../_lib/http.js';
import { parseBody } from '../../_lib/validate.js';
import { notifyMany } from '../../_lib/notify.js';
import { examRef, ownedExam, readException } from '../../_lib/exams.js';
import { examIdSchema, uidSchema } from '../../../shared/validation.js';
import type { ExceptionResponse } from '../../../shared/api-contract.js';

const schema = z.object({
  examId: examIdSchema,
  uid: uidSchema,
  extraAttempts: z.number().int().min(0).max(20).optional(),
  extraTimeSec: z.number().int().min(0).max(24 * 3600).optional(),
  extendedDeadlineAt: z.number().int().nonnegative().nullable().optional(),
  note: z.string().max(300).optional(),
});

/**
 * POST /api/exams/exception — an accommodation for one student: extra attempts, extra time
 * or a later deadline (e.g. for a sick day or a learning plan).
 */
export default withApi(async (req, res) => {
  requireMethod(req, 'POST');
  const user = requireTeacher(await authenticate(req));
  const { examId, uid, note, ...changes } = await parseBody(req, schema);
  const full = await ownedExam(user, examId);
  const access = await examRef(examId).collection('access').doc(uid).get();
  if (!access.exists) throw notFound('That student is not part of this exam.');

  const current = await readException(examId, uid);
  const exception = {
    uid,
    extraAttempts: changes.extraAttempts ?? current.extraAttempts,
    extraTimeSec: changes.extraTimeSec ?? current.extraTimeSec,
    extendedDeadlineAt: changes.extendedDeadlineAt === undefined ? current.extendedDeadlineAt : changes.extendedDeadlineAt,
    grantedBy: user.uid,
    grantedAt: Date.now(),
    note: (note ?? current.note).slice(0, 300),
  };
  await examRef(examId).collection('exceptions').doc(uid).set(exception);

  const parts = [
    exception.extraAttempts > current.extraAttempts ? `${exception.extraAttempts - current.extraAttempts} extra attempt(s)` : '',
    exception.extraTimeSec > current.extraTimeSec ? `+${Math.round((exception.extraTimeSec - current.extraTimeSec) / 60)} minutes` : '',
    (exception.extendedDeadlineAt ?? 0) > (current.extendedDeadlineAt ?? 0) ? 'a later deadline' : '',
  ].filter(Boolean);
  if (parts.length > 0) {
    await notifyMany([uid], {
      type: 'exam_updated',
      title: 'Extra time arranged',
      body: `Your teacher granted you ${parts.join(' and ')} for "${full.exam.title}".`,
      data: { examId, path: `/student/exams/${examId}` },
      from: { uid: user.uid, name: user.name },
    });
  }

  const body: ExceptionResponse = { ok: true, exception };
  res.status(200).json(body);
});
