import { authenticate, requireTeacher } from '../../_lib/auth';
import { requireMethod, withApi } from '../../_lib/http';
import { parseBody } from '../../_lib/validate';
import { reviewSubmission } from '../../_lib/attempts';
import { reviewBody as schema } from '../../../shared/validation';
import type { ReviewResponse } from '../../../shared/api-contract';

/**
 * POST /api/grading/review — saves a teacher's marks for one attempt, recomputes the totals
 * server-side and lets the student know their result is ready.
 */
export default withApi(async (req, res) => {
  requireMethod(req, 'POST');
  const user = requireTeacher(await authenticate(req));
  const { submissionId, review } = await parseBody(req, schema);
  const submission = await reviewSubmission(user, submissionId, review);
  const body: ReviewResponse = {
    ok: true,
    submissionId,
    grading: submission.grading ?? { obtained: 0, total: 0, percent: 0, correct: 0, wrong: 0, unanswered: 0, pending: 0, pendingMarks: 0, perQuestion: {}, passed: null },
  };
  res.status(200).json(body);
});
