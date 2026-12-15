import { collection, doc } from 'firebase/firestore';
import { db } from '../firebase';

/** Every Firestore path QnSolv uses, in one place. Mirrors firestore.rules. */
export const col = {
  users: () => collection(db, 'users'),
  profiles: () => collection(db, 'profiles'),
  usernames: () => collection(db, 'usernames'),
  publicIds: () => collection(db, 'ids'),
  exams: () => collection(db, 'exams'),
  submissions: () => collection(db, 'submissions'),
  leaderboard: () => collection(db, 'leaderboard'),
  bank: (uid: string) => collection(db, 'bank', uid, 'items'),
  inbox: (uid: string) => collection(db, 'users', uid, 'inbox'),
  tokens: (uid: string) => collection(db, 'users', uid, 'tokens'),
  roster: (uid: string) => collection(db, 'users', uid, 'students'),
  questions: (examId: string) => collection(db, 'exams', examId, 'questions'),
  access: (examId: string) => collection(db, 'exams', examId, 'access'),
  exceptions: (examId: string) => collection(db, 'exams', examId, 'exceptions'),
  notifications: (uid: string) => collection(db, 'notifications', uid, 'items'),
} as const;

export const ref = {
  user: (uid: string) => doc(db, 'users', uid),
  profile: (uid: string) => doc(db, 'profiles', uid),
  username: (usernameLower: string) => doc(db, 'usernames', usernameLower),
  publicId: (id: string) => doc(db, 'ids', id),
  exam: (examId: string) => doc(db, 'exams', examId),
  answerKey: (examId: string) => doc(db, 'exams', examId, 'meta', 'answerKey'),
  board: (examId: string) => doc(db, 'exams', examId, 'meta', 'board'),
  question: (examId: string, questionId: string) => doc(db, 'exams', examId, 'questions', questionId),
  access: (examId: string, uid: string) => doc(db, 'exams', examId, 'access', uid),
  exception: (examId: string, uid: string) => doc(db, 'exams', examId, 'exceptions', uid),
  attempt: (examId: string, uid: string) => doc(db, 'exams', examId, 'attempts', uid),
  submission: (id: string) => doc(db, 'submissions', id),
  inboxEntry: (uid: string, examId: string) => doc(db, 'users', uid, 'inbox', examId),
  token: (uid: string, tokenHash: string) => doc(db, 'users', uid, 'tokens', tokenHash),
  rosterEntry: (teacherUid: string, studentUid: string) => doc(db, 'users', teacherUid, 'students', studentUid),
  notification: (uid: string, id: string) => doc(db, 'notifications', uid, 'items', id),
  leaderboardEntry: (examId: string, uid: string) => doc(db, 'leaderboard', `${examId}_${uid}`),
  bankItem: (uid: string, id: string) => doc(db, 'bank', uid, 'items', id),
} as const;
