import { adminAuth, adminDb } from './firebase.js';
import { deleteExamData } from './exams.js';
import { removeStudentFromBoard } from './attempts.js';
import type { AuthedUser } from './auth.js';

/** Appends one entry to the server-only admin audit trail (`adminLog`). */
export async function logAdminAction(actor: AuthedUser, action: string, targetLabel: string, detail: string): Promise<void> {
  await adminDb.collection('adminLog').add({
    at: Date.now(),
    actorUid: actor.uid,
    actorName: actor.name || actor.email || 'Owner',
    action,
    targetLabel,
    detail,
  });
}

/** Deletes every document a query matches, in batches (Firestore caps one batch at 500 writes). */
async function deleteWhere(query: FirebaseFirestore.Query): Promise<number> {
  let deleted = 0;
  for (;;) {
    const snap = await query.limit(300).get();
    if (snap.empty) return deleted;
    const batch = adminDb.batch();
    snap.docs.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
    deleted += snap.size;
  }
}

/**
 * Removes everything an account owns or produced: exams, attempts, leaderboard rows,
 * inbox copies, notifications, tokens, roster, bank, identity claims and the profile.
 * Shared by self-service deletion and admin moderation. Does NOT delete the sign-in.
 */
export async function purgeAccount(uid: string): Promise<void> {
  const profile = (await adminDb.doc(`users/${uid}`).get()).data() ?? {};

  // Exams this user teaches, with everything hanging off them.
  const owned = await adminDb.collection('exams').where('ownerUid', '==', uid).select().get();
  for (const doc of owned.docs) await deleteExamData(doc.id);

  // Everything this user did as a student, including their rows on exam leaderboards.
  const attempts = adminDb.collection('submissions').where('studentUid', '==', uid);
  const examIds = new Set((await attempts.select('examId').get()).docs.map((doc) => doc.get('examId') as string));
  await deleteWhere(attempts);
  for (const examId of examIds) await removeStudentFromBoard(examId, uid);

  const inbox = await adminDb.collection(`users/${uid}/inbox`).select().get();
  for (const doc of inbox.docs) {
    const examId = doc.id;
    const batch = adminDb.batch();
    batch.delete(adminDb.doc(`exams/${examId}/access/${uid}`));
    batch.delete(adminDb.doc(`exams/${examId}/attempts/${uid}`));
    batch.delete(adminDb.doc(`exams/${examId}/exceptions/${uid}`));
    batch.delete(doc.ref);
    await batch.commit();
  }

  for (const path of [`notifications/${uid}/items`, `users/${uid}/tokens`, `users/${uid}/students`, `bank/${uid}/items`]) {
    await deleteWhere(adminDb.collection(path));
  }
  if (typeof profile.username === 'string') await adminDb.doc(`usernames/${profile.username}`).delete();
  if (typeof profile.publicId === 'string') await adminDb.doc(`ids/${profile.publicId}`).delete();
  await adminDb.doc(`profiles/${uid}`).delete();
  await adminDb.doc(`users/${uid}`).delete();
}

/**
 * Suspends or restores an account. The `banned` custom claim blocks Firestore access
 * (see firestore.rules) and revoking refresh tokens ends every active session; the
 * API rejects banned accounts immediately via the profile flag.
 */
export async function setBanned(uid: string, banned: boolean, actor: AuthedUser, reason: string): Promise<void> {
  const user = await adminAuth.getUser(uid);
  const claims = { ...(user.customClaims ?? {}) } as Record<string, unknown>;
  if (banned) claims.banned = true;
  else delete claims.banned;
  await adminAuth.setCustomUserClaims(uid, claims);
  await adminDb.doc(`users/${uid}`).set(
    banned
      ? { banned: true, banReason: reason, bannedAt: Date.now(), bannedBy: actor.name || actor.email || 'Owner' }
      : { banned: false, banReason: '', bannedAt: 0, bannedBy: '' },
    { merge: true },
  );
  if (banned) await adminAuth.revokeRefreshTokens(uid);
}
