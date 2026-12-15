import { authenticate, requireTeacher } from '../../_lib/auth.js';
import { requireMethod, withApi } from '../../_lib/http.js';
import { parseBody } from '../../_lib/validate.js';
import { adminDb } from '../../_lib/firebase.js';
import { resolveStudents } from '../../_lib/exams.js';
import { rosterAddBody as schema } from '../../../shared/validation.js';
import type { RosterResponse } from '../../../shared/api-contract.js';

/** POST /api/students/add — save students to the teacher's roster for quick assigning later. */
export default withApi(async (req, res) => {
  requireMethod(req, 'POST');
  const user = requireTeacher(await authenticate(req));
  const { uids } = await parseBody(req, schema);
  const students = await resolveStudents(uids);
  const refs = [...students.keys()].map((uid) => adminDb.doc(`users/${user.uid}/students/${uid}`));
  const existing = refs.length > 0 ? await adminDb.getAll(...refs) : [];
  const already = new Set(existing.filter((snap) => snap.exists).map((snap) => snap.id));

  const batch = adminDb.batch();
  for (const student of students.values()) {
    batch.set(
      adminDb.doc(`users/${user.uid}/students/${student.uid}`),
      {
        uid: student.uid,
        name: student.name,
        username: student.username,
        publicId: student.publicId,
        photoURL: student.photoURL,
        email: student.email,
        role: 'student',
        addedAt: Date.now(),
      },
      { merge: true },
    );
  }
  await batch.commit();

  const body: RosterResponse = { ok: true, added: students.size - already.size };
  res.status(200).json(body);
});
