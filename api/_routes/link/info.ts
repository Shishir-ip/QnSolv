import { header, notFound, requireMethod, withApi } from '../../_lib/http.js';
import { parseBody } from '../../_lib/validate.js';
import { rateLimit } from '../../_lib/ratelimit.js';
import { loadFullExam } from '../../_lib/exams.js';
import { examIdSchema } from '../../../shared/validation.js';
import type { LinkInfoResponse } from '../../../shared/api-contract.js';
import { z } from 'zod';

/**
 * POST /api/link/info — public metadata for a share link (no auth).
 * Lets the guest join form show the exam title, password requirement and which
 * optional details the teacher asks for, before any account exists.
 */
export default withApi(async (req, res) => {
  requireMethod(req, 'POST');
  const { examId } = await parseBody(req, z.object({ examId: examIdSchema }));
  await rateLimit(`link-info:${header(req, 'x-forwarded-for') ?? 'unknown'}`, 60, 60_000);

  const full = await loadFullExam(examId);
  if (!full) throw notFound('This exam link is not active.');
  const exam = full.exam;
  const body: LinkInfoResponse = {
    title: exam.title,
    published: exam.status === 'published',
    publicAccess: exam.settings.publicAccess === true,
    requirePassword: exam.settings.requirePassword === true,
    guestFields: exam.settings.guestFields ?? { class: false, studentId: false, extra: false },
    kind: exam.kind === 'survey' ? 'survey' : 'exam',
  };
  res.status(200).json(body);
});