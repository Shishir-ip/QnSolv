import { ApiError } from './http.js';
import { notifyMany } from './notify.js';
import { computeTotals, examProblems, examRef, listAccess, ownedExam, refreshInbox } from './exams.js';
import type { AuthedUser } from './auth.js';

/**
 * Publishes (or re-publishes) an exam: validates it, records the totals, makes it visible
 * to the students who have access and tells them about it.
 */
export async function publishExam(user: AuthedUser, examId: string): Promise<{ questionCount: number; totalMarks: number; notified: number }> {
  const full = await ownedExam(user, examId);
  const wasLive = full.exam.status === 'published';

  const problems = examProblems(full);
  if (problems.length > 0) {
    throw new ApiError(422, 'exam_not_ready', 'A few things need fixing before this exam can be published.', { problems });
  }

  const { totalMarks, questionCount } = computeTotals(full.questions);
  const stamp = Date.now();
  const exam = { ...full.exam, status: 'published' as const, publishedAt: full.exam.publishedAt ?? stamp, totalMarks, questionCount, updatedAt: stamp };
  await examRef(examId).update({
    status: 'published',
    publishedAt: exam.publishedAt,
    totalMarks,
    questionCount,
    updatedAt: stamp,
  });

  const notified = await refreshInbox({ ...full, exam });
  if (notified > 0) {
    await notifyMany(
      (await listAccess(examId)).map((a) => a.uid),
      {
        type: wasLive ? 'exam_updated' : 'exam_assigned',
        title: wasLive ? 'Exam updated' : 'New exam assigned',
        body: `"${exam.title}"${wasLive ? ' was just updated by your teacher' : ` by ${user.name} is waiting for you`}.`,
        data: { examId, path: `/student/exams/${examId}` },
        from: { uid: user.uid, name: user.name },
      },
    );
  }
  return { questionCount, totalMarks, notified };
}

/** After a teacher edits a live exam: refresh totals and every student's copy. No validation gate. */
export async function syncExam(user: AuthedUser, examId: string): Promise<number> {
  const full = await ownedExam(user, examId);
  const { totalMarks, questionCount } = computeTotals(full.questions);
  await examRef(examId).update({ totalMarks, questionCount, updatedAt: Date.now() });
  return refreshInbox({ ...full, exam: { ...full.exam, totalMarks, questionCount } });
}
