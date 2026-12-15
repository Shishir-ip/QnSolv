/**
 * Security rules test suite. Runs against the real Firestore emulator:
 *
 *   npm run rules:test        (firebase emulators:exec --only firestore "tsx scripts/rules-test.ts")
 *
 * Each case exercises firestore.rules from a signed-in client's point of view.
 * If a case here fails, the rules changed behaviour — never "fix" the test to make it pass
 * without understanding what a real attacker would gain.
 */
import { initializeTestEnvironment, type RulesTestContext, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, limit, orderBy, query, setDoc, where, updateDoc, writeBatch, type Firestore } from 'firebase/firestore';

/**
 * The test environment types its Firestore handle with the compat namespace, but at runtime
 * it returns the very same modular instance the client SDK functions accept. The two type
 * declarations do not overlap, so the bridge through `unknown` is confined to this one
 * adapter and every call site stays fully typed.
 */
function testFirestore(ctx: RulesTestContext): Firestore {
  const handle: unknown = ctx.firestore();
  return handle as Firestore;
}

const PROJECT = 'demo-qnsolv';
const T = 'Tteacher0000000000000000000'; // teacher, owns exam1
const T2 = 'Tteacher200000000000000000'; // another teacher
const S = 'Sstudent0000000000000000000'; // student with access to exam1
const S2 = 'Sstudent2000000000000000000'; // student without access
const EXAM = 'exam1exam1exam1exam1';
const EXAM2 = 'exam2exam2exam2exam2';
const NOW = Date.now();

const settings = (overrides: Record<string, unknown>) => ({
  durationSec: 600,
  startsAt: null,
  deadlineAt: null,
  showAnswers: 'afterFinish',
  shuffleQuestions: false,
  shuffleOptions: false,
  attempts: 1,
  negativeMarks: 0,
  showScore: true,
  leaderboard: 'immediate',
  requirePassword: false,
  linkSharing: true,
  confirmSubmit: true,
  showQuestionMarks: true,
  instructions: '',
  passPercent: 0,
  randomSubset: null,
  integrityPledge: false,
  ...overrides,
});

async function seed(admin: Firestore): Promise<void> {
  const user = (uid: string, role: string, username: string | null, publicId: string | null) => ({
    uid,
    role,
    email: `${uid.toLowerCase()}@example.com`,
    emailVerified: true,
    provider: 'password',
    name: `Name ${uid.slice(0, 4)}`,
    username,
    usernameDisplay: username,
    photoURL: null,
    publicId,
    createdAt: NOW,
    lastActiveAt: NOW,
    onboarded: true,
    settings: { theme: 'system', pushNotifications: true, haptics: true, reduceMotion: false },
    platform: 'web',
    appVersion: '1.0.0',
  });
  const batch = writeBatch(admin);
  batch.set(doc(admin, 'users', T), user(T, 'teacher', 'teacher1', '10000001'));
  batch.set(doc(admin, 'users', T2), user(T2, 'teacher', 'teacher2', '10000002'));
  batch.set(doc(admin, 'users', S), user(S, 'student', 'student1', '20000001'));
  batch.set(doc(admin, 'users', S2), user(S2, 'student', 'student2', '20000002'));
  for (const exam of [
    { id: EXAM, owner: T, status: 'published', overrides: {} },
    { id: EXAM2, owner: T, status: 'draft', overrides: {} },
  ]) {
    batch.set(doc(admin, 'exams', exam.id), {
      id: exam.id,
      ownerUid: exam.owner,
      title: 'Physics midterm',
      subject: 'Physics',
      description: '',
      status: exam.status,
      createdAt: NOW,
      updatedAt: NOW,
      publishedAt: exam.status === 'published' ? NOW : null,
      settings: settings(exam.overrides),
      totalMarks: 2,
      questionCount: 1,
      coverImage: null,
      stats: { assigned: 1, attempts: 0, graded: 0, avgPercent: null, highestPercent: null },
    });
    batch.set(doc(admin, 'exams', exam.id, 'meta', 'answerKey'), {
      ownerUid: exam.owner,
      answers: { q1: { kind: 'choice', optionIds: ['a'], explanation: '' } },
      updatedAt: NOW,
    });
    batch.set(doc(admin, 'exams', exam.id, 'questions', 'q1'), {
      id: 'q1',
      type: 'mcq',
      statement: 'Which is a vector?',
      images: [],
      marks: 2,
      negativeMarks: null,
      required: true,
      parentId: null,
      order: 0,
      createdAt: NOW,
      updatedAt: NOW,
      options: [
        { id: 'a', text: 'Velocity', image: null },
        { id: 'b', text: 'Mass', image: null },
      ],
      display: 'list',
      columns: 1,
    });
  }
  batch.set(doc(admin, 'exams', EXAM, 'access', S), { uid: S, name: 'Student', username: 'student1', via: 'assign', at: NOW });
  batch.set(doc(admin, 'exams', EXAM, 'meta', 'board'), { examId: EXAM, ownerUid: T, updatedAt: NOW, entries: [] });
  batch.set(doc(admin, 'exams', EXAM, 'private', 'password'), { salt: 'x', hash: 'y' });
  batch.set(doc(admin, 'notifications', S, 'items', 'n1'), { type: 'exam_assigned', title: 'Hi', body: 'There', createdAt: NOW, read: false, data: {}, from: null });
  batch.set(doc(admin, 'users', S, 'inbox', EXAM), { examId: EXAM, title: 'Physics midterm', assignedAt: NOW });
  batch.set(doc(admin, 'bank', S, 'items', 'b1'), { id: 'b1', tags: [] });
  await batch.commit();
}

async function seedSubmission(admin: Firestore, overrides: Record<string, unknown> = {}): Promise<void> {
  await setDoc(doc(admin, 'submissions', `${EXAM}_${S}_1`), {
    id: `${EXAM}_${S}_1`,
    examId: EXAM,
    ownerUid: T,
    studentUid: S,
    attempt: 1,
    status: 'inProgress',
    startedAt: NOW - 60_000,
    endsAt: NOW + 600_000,
    submittedAt: null,
    durationSec: 600,
    order: ['q1'],
    optionOrders: {},
    answers: {},
    grading: null,
    review: null,
    flagged: [],
    visibilityChanges: 0,
    autoSubmitted: false,
    pledged: true,
    ...overrides,
  });
}

let passed = 0;
let failed = 0;
const failures: string[] = [];

async function check(name: string, run: () => Promise<unknown>, expect: 'pass' | 'fail'): Promise<void> {
  try {
    await run();
    if (expect === 'pass') passed++;
    else {
      failed++;
      failures.push(`ALLOWED (should be denied): ${name}`);
    }
  } catch (err) {
    const code = (err as { code?: string })?.code ?? 'error';
    if (expect === 'fail') passed++;
    else {
      failed++;
      failures.push(`DENIED (should be allowed): ${name} — ${code}: ${(err as { message?: string })?.message?.slice(0, 420) ?? ''}`);
    }
  }
}

async function main(): Promise<void> {
  let env: RulesTestEnvironment;
  try {
    env = await initializeTestEnvironment({ projectId: PROJECT });
  } catch (err) {
    console.error('Could not reach the Firestore emulator. Run this through `npm run rules:test`.\n', err);
    process.exit(2);
  }

  const fresh = async (extra?: (admin: Firestore) => Promise<void>) => {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async (ctx) => {
      await seed(testFirestore(ctx));
      await extra?.(testFirestore(ctx));
    });
  };
  const db = (uid: string | null) => testFirestore(uid ? env.authenticatedContext(uid) : env.unauthenticatedContext());
  const teacher = () => db(T);
  const student = () => db(S);
  const outsider = () => db(S2);
  const key = (f: Firestore) => doc(f, 'exams', EXAM, 'meta', 'answerKey');
  const exam = (f: Firestore, id = EXAM) => doc(f, 'exams', id);
  const submission = (f: Firestore) => doc(f, 'submissions', `${EXAM}_${S}_1`);
  const answer = { kind: 'choice', optionIds: ['a'] };

  /* ───────── unauthenticated ───────── */
  await fresh();
  await check('anonymous cannot read an exam', () => getDoc(exam(db(null))), 'fail');
  await check('anonymous cannot read questions', () => getDocs(collection(db(null), 'exams', EXAM, 'questions')), 'fail');
  await check('anonymous cannot read the answer key', () => getDoc(key(db(null))), 'fail');
  await check('anonymous cannot write anything', () => setDoc(doc(db(null), 'users', 'x'), { a: 1 }), 'fail');

  /* ───────── exam visibility ───────── */
  await fresh();
  await check('teacher reads own published exam', () => getDoc(exam(teacher())), 'pass');
  await check('teacher reads own draft exam', () => getDoc(exam(teacher(), EXAM2)), 'pass');
  await check('other teacher cannot read the exam', () => getDoc(exam(db(T2))), 'fail');
  await check('student with access reads the published exam', () => getDoc(exam(student())), 'pass');
  await check('student with access reads the questions', () => getDocs(collection(student(), 'exams', EXAM, 'questions')), 'pass');
  await check('student cannot read a draft exam', () => getDoc(exam(student(), EXAM2)), 'fail');
  await check('student without access cannot read the exam', () => getDoc(exam(outsider())), 'fail');
  await check('student without access cannot read the questions', () => getDocs(collection(outsider(), 'exams', EXAM, 'questions')), 'fail');
  await check('teacher lists only their own exams', () => getDocs(query(collection(teacher(), 'exams'), where('ownerUid', '==', T))), 'pass');
  await check('teacher cannot list everyone\'s exams', () => getDocs(collection(teacher(), 'exams')), 'fail');
  await check('student cannot list exams', () => getDocs(collection(student(), 'exams')), 'fail');

  /* ───────── answer key secrecy ───────── */
  await fresh();
  await check('teacher reads the answer key', () => getDoc(key(teacher())), 'pass');
  await check('student CANNOT read the answer key before finishing', () => getDoc(key(student())), 'fail');
  await check('student without access cannot read the answer key', () => getDoc(key(outsider())), 'fail');
  await check('student cannot overwrite the answer key', () => setDoc(key(student()), { ownerUid: T, answers: {} }), 'fail');
  await check('other teacher cannot overwrite the answer key', () => setDoc(key(db(T2)), { ownerUid: T, answers: {} }), 'fail');
  await check('other teacher cannot create an answer key on someone else\'s exam', () => setDoc(doc(db(T2), 'exams', 'exam9exam9exam9exam9', 'meta', 'answerKey'), { ownerUid: T2, answers: {} }), 'fail');
  await check('teacher cannot put someone else\'s uid on the answer key', () => setDoc(key(teacher()), { ownerUid: T2, answers: {} }), 'fail');

  await fresh(async (admin) => {
    await setDoc(doc(admin, 'exams', EXAM, 'attempts', S), { submissionId: `${EXAM}_${S}_1`, status: 'inProgress', attempt: 1 });
  });
  await check('student with an OPEN attempt still cannot read the answer key', () => getDoc(key(student())), 'fail');

  await fresh(async (admin) => {
    await setDoc(doc(admin, 'exams', EXAM, 'attempts', S), { submissionId: `${EXAM}_${S}_1`, status: 'submitted', attempt: 1 });
  });
  await check('policy "after finishing": submitted student reads the answer key', () => getDoc(key(student())), 'pass');

  await fresh(async (admin) => {
    await updateDoc(exam(admin), { settings: settings({ showAnswers: 'never' }) });
    await setDoc(doc(admin, 'exams', EXAM, 'attempts', S), { submissionId: `${EXAM}_${S}_1`, status: 'graded', attempt: 1 });
  });
  await check('policy "never": graded student still cannot read the answer key', () => getDoc(key(student())), 'fail');

  await fresh(async (admin) => {
    await updateDoc(exam(admin), { settings: settings({ showAnswers: 'afterDeadline', deadlineAt: NOW + 86_400_000 }) });
    await setDoc(doc(admin, 'exams', EXAM, 'attempts', S), { submissionId: `${EXAM}_${S}_1`, status: 'graded', attempt: 1 });
  });
  await check('policy "after deadline": denied before the deadline', () => getDoc(key(student())), 'fail');

  await fresh(async (admin) => {
    await updateDoc(exam(admin), { settings: settings({ showAnswers: 'afterDeadline', deadlineAt: NOW - 1000 }) });
    await setDoc(doc(admin, 'exams', EXAM, 'attempts', S), { submissionId: `${EXAM}_${S}_1`, status: 'graded', attempt: 1 });
  });
  await check('policy "after deadline": allowed once the deadline passed', () => getDoc(key(student())), 'pass');

  await fresh(async (admin) => {
    await updateDoc(exam(admin), { settings: settings({ showAnswers: 'afterReview' }) });
    await setDoc(doc(admin, 'exams', EXAM, 'attempts', S), { submissionId: `${EXAM}_${S}_1`, status: 'submitted', attempt: 1 });
  });
  await check('policy "after review": denied while awaiting marking', () => getDoc(key(student())), 'fail');
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(testFirestore(ctx), 'exams', EXAM, 'attempts', S), { submissionId: `${EXAM}_${S}_1`, status: 'graded', attempt: 1 });
  });
  await check('policy "after review": allowed once graded', () => getDoc(key(student())), 'pass');

  /* ───────── question documents ───────── */
  await fresh();
  const question = (f: Firestore) => doc(f, 'exams', EXAM, 'questions', 'q1');
  await check('teacher updates a question', () => updateDoc(question(teacher()), { statement: 'Edited' }), 'pass');
  await check('teacher creates a question', () => setDoc(doc(teacher(), 'exams', EXAM, 'questions', 'q2'), { id: 'q2', type: 'short', statement: 'Why?', marks: 1, parentId: null }), 'pass');
  await check('teacher deletes a question', () => deleteDoc(question(teacher())), 'pass');
  await check('student cannot edit a question', () => updateDoc(question(student()), { statement: 'Hacked' }), 'fail');
  await check('student cannot delete a question', () => deleteDoc(question(student())), 'fail');
  await check('other teacher cannot edit the question', () => updateDoc(question(db(T2)), { statement: 'Hacked' }), 'fail');
  await check('other teacher cannot inject a question into someone else\'s exam', () =>
    setDoc(doc(db(T2), 'exams', EXAM, 'questions', 'evil'), { id: 'evil', type: 'short', statement: 'x', marks: 1, parentId: null }), 'fail');
  await check('teacher cannot store the answer on the question itself', () =>
    setDoc(doc(teacher(), 'exams', EXAM, 'questions', 'leaky'), { id: 'leaky', type: 'mcq', statement: 'x', marks: 1, parentId: null, correct: 'a' }), 'fail');
  await check('teacher cannot change a question\'s id from its path', () =>
    setDoc(doc(teacher(), 'exams', EXAM, 'questions', 'misaligned'), { id: 'other', type: 'short', statement: 'x', marks: 1, parentId: null }), 'fail');
  await check('student cannot create an exam unless a teacher', () => setDoc(exam(student(), 'exam7exam7exam7exam7'), { id: 'exam7exam7exam7exam7', ownerUid: S, status: 'draft', title: 'x', subject: '', description: '', settings: settings({}), totalMarks: 0, questionCount: 0, publishedAt: null, createdAt: NOW, updatedAt: NOW }), 'fail');
  await check('teacher creates a draft exam for themselves', () =>
    setDoc(exam(teacher(), 'exam7exam7exam7exam7'), { id: 'exam7exam7exam7exam7', ownerUid: T, status: 'draft', title: 'x', subject: '', description: '', settings: settings({}), totalMarks: 0, questionCount: 0, publishedAt: null, createdAt: NOW, updatedAt: NOW }), 'pass');
  await check('teacher cannot publish an exam as someone else', () =>
    setDoc(exam(teacher(), 'exam8exam8exam8exam8'), { id: 'exam8exam8exam8exam8', ownerUid: T2, status: 'draft', title: 'x', subject: '', description: '', settings: settings({}), totalMarks: 0, questionCount: 0, publishedAt: null, createdAt: NOW, updatedAt: NOW }), 'fail');
  await check('teacher cannot delete an exam directly', () => deleteDoc(exam(teacher())), 'fail');
  await check('teacher cannot steal an exam by changing its owner', () => updateDoc(exam(teacher()), { ownerUid: T2 }), 'fail');
  await check('other teacher cannot edit the exam', () => updateDoc(exam(db(T2)), { title: 'Hacked' }), 'fail');

  /* ───────── exam internals ───────── */
  await fresh();
  await check('teacher lists access grants', () => getDocs(collection(teacher(), 'exams', EXAM, 'access')), 'pass');
  await check('student cannot list who else has access', () => getDocs(collection(student(), 'exams', EXAM, 'access')), 'fail');
  await check('student cannot grant themselves access', () => setDoc(doc(student(), 'exams', EXAM2, 'access', S), { uid: S }), 'fail');
  await check('student cannot revoke another student', () => deleteDoc(doc(student(), 'exams', EXAM, 'access', S)), 'fail');
  await check('student cannot forge a finished attempt pointer', () =>
    setDoc(doc(student(), 'exams', EXAM, 'attempts', S), { submissionId: `${EXAM}_${S}_1`, status: 'graded', attempt: 1 }), 'fail');
  await check('teacher cannot read the password hash through a client', () => getDoc(doc(teacher(), 'exams', EXAM, 'private', 'password')), 'fail');
  await check('student cannot read the password hash', () => getDoc(doc(student(), 'exams', EXAM, 'private', 'password')), 'fail');
  await check('student reads the leaderboard while it is open', () => getDoc(doc(student(), 'exams', EXAM, 'meta', 'board')), 'pass');
  await check('student without access cannot read the leaderboard', () => getDoc(doc(outsider(), 'exams', EXAM, 'meta', 'board')), 'fail');
  await check('student cannot edit the leaderboard', () => setDoc(doc(student(), 'exams', EXAM, 'meta', 'board'), { entries: [] }), 'fail');
  await env.withSecurityRulesDisabled(async (ctx) => {
    await updateDoc(exam(testFirestore(ctx)), { settings: settings({ leaderboard: 'off' }) });
  });
  await check('leaderboard hidden by the teacher is unreadable', () => getDoc(doc(student(), 'exams', EXAM, 'meta', 'board')), 'fail');

  /* ───────── attempts: the timer and tamper-proofing ───────── */
  await fresh((admin) => seedSubmission(admin));
  await check('student saves an answer while the attempt is open', () => updateDoc(submission(student()), { 'answers.q1': answer, lastSavedAt: Date.now() }), 'pass');
  await check('student flags a question', () => updateDoc(submission(student()), { flagged: ['q1'] }), 'pass');
  await check('student records a visibility change', () => updateDoc(submission(student()), { visibilityChanges: 2 }), 'pass');
  await check('student cannot write their own score', () => updateDoc(submission(student()), { grading: { percent: 100 } }), 'fail');
  await check('student cannot mark the attempt graded', () => updateDoc(submission(student()), { status: 'graded' }), 'fail');
  await check('student cannot submit on their own', () => updateDoc(submission(student()), { status: 'submitted', submittedAt: Date.now() }), 'fail');
  await check('student cannot extend their own deadline', () => updateDoc(submission(student()), { endsAt: NOW + 999_999_999 }), 'fail');
  await check('student cannot touch another student\'s attempt', () =>
    setDoc(doc(student(), 'submissions', `${EXAM}_${S2}_1`), { studentUid: S2, status: 'inProgress' }), 'fail');
  await check('student cannot create an attempt', () =>
    setDoc(doc(student(), 'submissions', `${EXAM}_${S}_2`), { id: `${EXAM}_${S}_2`, examId: EXAM, ownerUid: T, studentUid: S, attempt: 2, status: 'inProgress', startedAt: NOW, endsAt: NOW }), 'fail');
  await check('student cannot delete an attempt', () => deleteDoc(submission(student())), 'fail');
  await check('teacher cannot edit a student\'s answers', () => updateDoc(submission(teacher()), { 'answers.q1': answer }), 'fail');
  await check('other student cannot read the attempt', () => getDoc(submission(outsider())), 'fail');
  await check('student reads their own attempt', () => getDoc(submission(student())), 'pass');
  await check('teacher reads the attempt', () => getDoc(submission(teacher())), 'pass');
  await check('student lists their own attempts', () => getDocs(query(collection(student(), 'submissions'), where('studentUid', '==', S))), 'pass');
  await check('teacher lists attempts of their exam', () => getDocs(query(collection(teacher(), 'submissions'), where('ownerUid', '==', T), where('examId', '==', EXAM))), 'pass');
  await check('student cannot list all attempts', () => getDocs(collection(student(), 'submissions')), 'fail');

  await fresh((admin) => seedSubmission(admin, { endsAt: NOW - 60_000 }));
  await check('student CANNOT answer after time ran out', () => updateDoc(submission(student()), { 'answers.q1': answer, lastSavedAt: Date.now() }), 'fail');
  await check('student cannot even flag after time ran out', () => updateDoc(submission(student()), { flagged: ['q1'] }), 'fail');

  await fresh((admin) => seedSubmission(admin, { status: 'graded', grading: { percent: 50 }, submittedAt: NOW }));
  await check('student cannot change answers after grading', () => updateDoc(submission(student()), { 'answers.q1': answer }), 'fail');

  /* ───────── accounts ───────── */
  await fresh();
  await check('user reads their own record', () => getDoc(doc(student(), 'users', S)), 'pass');
  await check('user cannot read someone else\'s private record', () => getDoc(doc(student(), 'users', S2)), 'fail');
  await check('teacher cannot read a student\'s private record', () => getDoc(doc(teacher(), 'users', S)), 'fail');
  await check('nobody can list user records', () => getDocs(collection(student(), 'users')), 'fail');
  await check('user cannot change their role', () => updateDoc(doc(student(), 'users', S), { role: 'teacher' }), 'fail');
  await check('user cannot un-complete onboarding', () => updateDoc(doc(student(), 'users', S), { onboarded: false }), 'fail');
  await check('user cannot rename an existing username', () => updateDoc(doc(student(), 'users', S), { username: 'teacher1' }), 'fail');
  await check('user cannot delete their record', () => deleteDoc(doc(student(), 'users', S)), 'fail');
  // Suspended accounts carry a `banned` custom claim; it must cut off all client access.
  const banned = () => testFirestore(env.authenticatedContext(S, { banned: true }));
  await check('banned user cannot read their own record', () => getDoc(doc(banned(), 'users', S)), 'fail');
  await check('banned user cannot update their settings', () =>
    updateDoc(doc(banned(), 'users', S), { settings: { theme: 'dark', pushNotifications: false, haptics: true, reduceMotion: false }, lastActiveAt: Date.now() }), 'fail');
  await check('banned user cannot list public profiles', () => getDocs(query(collection(banned(), 'profiles'), limit(1))), 'fail');
  await check('banned user cannot read an exam they had access to', () => getDoc(doc(banned(), 'exams', EXAM)), 'fail');
  // The name is identity: only the server may change it (see the onboarding section).
  await check('user updates their own settings', () =>
    updateDoc(doc(student(), 'users', S), { settings: { theme: 'dark', pushNotifications: false, haptics: true, reduceMotion: false }, lastActiveAt: Date.now() }), 'pass');
  await check('user reads their inbox', () => getDocs(collection(student(), 'users', S, 'inbox')), 'pass');
  await check('user cannot write their own inbox', () => setDoc(doc(student(), 'users', S, 'inbox', EXAM2), { examId: EXAM2 }), 'fail');
  await check('other user cannot read the inbox', () => getDocs(collection(outsider(), 'users', S, 'inbox')), 'fail');
  await check('user registers a push token', () =>
    setDoc(doc(student(), 'users', S, 'tokens', 'abc'), { uid: S, token: 'x'.repeat(100), platform: 'android', createdAt: NOW }), 'pass');
  await check('user cannot register a token for someone else', () =>
    setDoc(doc(student(), 'users', S, 'tokens', 'abc'), { uid: S2, token: 'x'.repeat(100), platform: 'android', createdAt: NOW }), 'fail');
  await check('user reads their notifications', () => getDocs(collection(student(), 'notifications', S, 'items')), 'pass');
  await check('user marks a notification read', () => updateDoc(doc(student(), 'notifications', S, 'items', 'n1'), { read: true }), 'pass');
  await check('user cannot forge a notification', () => setDoc(doc(student(), 'notifications', S, 'items', 'fake'), { title: 'You won', read: false }), 'fail');
  await check('user cannot edit a notification\'s text', () => updateDoc(doc(student(), 'notifications', S, 'items', 'n1'), { title: 'Changed', read: true }), 'fail');
  await check('user cannot un-read a notification', () => updateDoc(doc(student(), 'notifications', S, 'items', 'n1'), { read: false }), 'fail');
  await check('other user cannot read notifications', () => getDocs(collection(outsider(), 'notifications', S, 'items')), 'fail');
  await check('user manages their own question bank', () => setDoc(doc(student(), 'bank', S, 'items', 'b2'), { id: 'b2' }), 'pass');
  await check('user cannot read someone else\'s bank', () => getDocs(collection(student(), 'bank', S2, 'items')), 'fail');

  /* ───────── profiles & search ───────── */
  await fresh(async (admin) => {
    const batch = writeBatch(admin);
    for (const [uid, role, username, name] of [
      [S, 'student', 'student1', 'Nadia Akter'],
      [S2, 'student', 'student2', 'Rahim Khan'],
      [T, 'teacher', 'teacher1', 'Nusrat Jahan'],
    ] as const) {
      batch.set(doc(admin, 'profiles', uid), { uid, role, name, nameLower: name.toLowerCase(), username, usernameLower: username, photoURL: null, publicId: `1${uid.slice(1, 7)}`, createdAt: NOW, updatedAt: NOW });
    }
    await batch.commit();
  });
  await check('signed-in user reads a public profile', () => getDoc(doc(student(), 'profiles', T)), 'pass');
  await check('anonymous cannot read profiles', () => getDoc(doc(db(null), 'profiles', T)), 'fail');
  await check('teacher searches students by username prefix', () =>
    getDocs(query(collection(teacher(), 'profiles'), where('role', '==', 'student'), orderBy('usernameLower'), limit(20))), 'pass');
  await check('searches must be bounded', () => getDocs(query(collection(teacher(), 'profiles'), where('role', '==', 'student'), orderBy('usernameLower'), limit(500))), 'fail');
  await check('user cannot rewrite someone else\'s profile', () => setDoc(doc(student(), 'profiles', T), { uid: T, role: 'teacher', name: 'Imposter', usernameLower: 'teacher1' }), 'fail');

  /* ───────── onboarding: identity is created by the server only ───────── */
  await fresh();
  const NEW = 'Nnewuser00000000000000000';
  await check('client cannot create their own user record', () => setDoc(doc(db(NEW), 'users', NEW), userRecord(NEW, 'student', 'Fresh User', 'freshuser', '34567890')), 'fail');
  await check('client cannot create a public profile', () => setDoc(doc(db(NEW), 'profiles', NEW), { uid: NEW, role: 'student', name: 'Fresh User', usernameLower: 'freshuser' }), 'fail');
  await check('client cannot claim a username', () => setDoc(doc(db(NEW), 'usernames', 'freshuser'), { uid: NEW, role: 'student', publicId: '34567890', createdAt: NOW }), 'fail');
  await check('client cannot claim a public id', () => setDoc(doc(db(NEW), 'ids', '34567890'), { uid: NEW }), 'fail');
  await check('client cannot overwrite a public profile', () => setDoc(doc(student(), 'profiles', S), { uid: S, role: 'teacher', name: 'Imposter', usernameLower: 'student1' }), 'fail');
  await check('client cannot edit their own name, username or public id', () => updateDoc(doc(student(), 'users', S), { name: 'Someone Else', username: 'teacher1', publicId: '99999999' }), 'fail');
  await check('client cannot change their email or verification flag', () => updateDoc(doc(student(), 'users', S), { email: 'someone-else@example.com', emailVerified: false }), 'fail');
  await check('client can save their own preferences', () => updateDoc(doc(student(), 'users', S), { settings: { theme: 'dark', pushNotifications: false, haptics: false, reduceMotion: true }, lastActiveAt: NOW, platform: 'android', appVersion: '1.0.1' }), 'pass');
  await check('invalid preferences are rejected', () => updateDoc(doc(student(), 'users', S), { settings: { theme: 'neon' } }), 'fail');
  await check('a username claim cannot be deleted or rewritten', async () => {
    await deleteDoc(doc(student(), 'usernames', 'student1'));
    await setDoc(doc(student(), 'usernames', 'student1'), { uid: S2 }, { merge: true });
  }, 'fail');
  /* ───────── server-only collections ───────── */
  await fresh();
  await check('client cannot read rate-limit counters', () => getDocs(collection(student(), 'ratelimits')), 'fail');
  await check('client cannot write rate-limit counters', () => setDoc(doc(student(), 'ratelimits', 'upload:x'), { count: 0 }), 'fail');

  await env.cleanup();

  console.log(`\n${passed} passed, ${failed} failed (${passed + failed} checks)`);
  for (const failure of failures) console.log(`  ✗ ${failure}`);
  if (failed > 0) process.exit(1);
}

function userRecord(uid: string, role: string, name: string, username: string, publicId: string) {
  return {
    uid,
    role,
    email: `${uid.toLowerCase()}@example.com`,
    emailVerified: true,
    provider: 'password',
    name,
    username,
    usernameDisplay: username,
    photoURL: null,
    publicId,
    createdAt: Date.now(),
    lastActiveAt: Date.now(),
    onboarded: true,
    settings: { theme: 'system', pushNotifications: true, haptics: true, reduceMotion: false },
    platform: 'web',
    appVersion: '1.0.0',
  };
}


main().catch((err) => {
  console.error(err);
  process.exit(1);
});
