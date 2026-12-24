import { test, expect, watchConsole } from './fixtures';
import { signUp, signIn, BASE_URL } from './helpers';

test.describe.configure({ mode: 'serial' });

const run = {
  teacherEmail: '',
  studentA: { email: '', username: '', name: 'Import Alice' },
  studentB: { email: '', username: '', name: 'Import Bob' },
  examId: '',
  sharePath: '',
  certStudentName: 'Cert Carol',
};

test('bulk import: teacher pastes a list, matches students, adds them to the roster', async ({ page, browser }) => {
  const teacher = await signUp(page, 'teacher', 'Import Teacher');
  run.teacherEmail = teacher.email;

  // Two fresh students in their own contexts.
  for (const target of [run.studentA, run.studentB]) {
    const context = await browser.newContext({ baseURL: BASE_URL });
    const p = await context.newPage();
    try {
      const account = await signUp(p, 'student', target.name);
      target.email = account.email;
      target.username = account.username;
    } finally {
      await context.close();
    }
  }

  await page.goto('/teacher/students');
  await page.getByRole('button', { name: 'Import list' }).click();
  await page.getByLabel('Student list to import').fill(
    `@${run.studentA.username}\n${run.studentB.username}\n@definitely_not_a_real_user_xyz`,
  );
  await page.getByRole('button', { name: 'Find students' }).click();

  // Review phase: two exact matches, one not found.
  await expect(page.getByText('Matched', { exact: true })).toHaveCount(2, { timeout: 30_000 });
  await expect(page.getByText('Not found', { exact: true })).toHaveCount(1);
  await expect(page.getByText(run.studentA.name).first()).toBeVisible();
  await expect(page.getByText(run.studentB.name).first()).toBeVisible();

  await page.getByRole('button', { name: 'Add 2 students' }).click();
  await expect(page.getByText('2 students imported')).toBeVisible({ timeout: 30_000 });

  // Both appear on the roster and survive a reload.
  await expect(page.getByText(`@${run.studentA.username}`).first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(`@${run.studentB.username}`).first()).toBeVisible();
  await page.reload();
  await expect(page.getByText(`@${run.studentA.username}`).first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(`@${run.studentB.username}`).first()).toBeVisible();
});

test('certificate: passing a pass-mark exam unlocks a downloadable certificate', async ({ page, browser }) => {
  await signIn(page, run.teacherEmail);

  // Build a 1-MCQ exam with a 50% pass mark.
  await page.goto('/teacher/exams/new');
  await page.getByPlaceholder('e.g. Physics Midterm — Chapter 4').fill(`Cert Exam ${Date.now()}`);
  await page.getByRole('tab', { name: /Questions/ }).click();
  await page.getByRole('button', { name: 'Add first question' }).click();
  await page.getByRole('button', { name: '+ Multiple choice' }).click();
  const card = page.locator('[id^="q-"]').first();
  await card.getByPlaceholder('Write your question here…').fill('What is 2 + 2?');
  for (const [i, option] of ['3', '4', '5', '6'].entries()) {
    await card.getByPlaceholder(`Option ${i + 1}`).fill(option);
  }
  await card.getByRole('radiogroup', { name: 'Correct answer' }).getByRole('radio', { name: /4/ }).click();
  await expect(card.getByText('Ready', { exact: true })).toBeVisible();

  await page.getByRole('tab', { name: 'Settings' }).click();
  await page.getByLabel(/Pass %/).fill('50');
  await page.locator('select:has(option[value="immediate"])').selectOption('immediate');
  await page.getByRole('button', { name: 'Publish exam' }).click();
  await expect(page.getByText('Exam published')).toBeVisible({ timeout: 30_000 });

  await page.getByRole('link', { name: 'Share', exact: true }).click();
  await page.waitForURL(/\/teacher\/exams\/[^/]+\/share/);
  run.examId = page.url().match(/exams\/([^/]+)\/share/)![1]!;
  run.sharePath = `/e/${run.examId}`;

  // Student joins, answers correctly, submits → 100% → passed.
  const context = await browser.newContext({ baseURL: BASE_URL });
  const p = await context.newPage();
  const errors = watchConsole(p);
  try {
    await signUp(p, 'student', run.certStudentName);
    await p.goto(run.sharePath);
    await expect(p.getByText("You're in")).toBeVisible({ timeout: 30_000 });
    await p.getByRole('link', { name: /Open exam/ }).click();
    await p.getByRole('button', { name: 'Start exam' }).click();
    await p.getByRole('button', { name: 'Start now' }).click();
    await p.waitForURL(/\/take\//, { timeout: 30_000 });
    await expect(p.getByText('Q1', { exact: true })).toBeVisible({ timeout: 30_000 });
    await p.getByRole('radiogroup', { name: 'Choose one answer' }).getByRole('radio', { name: /4/ }).click();
    await p.getByRole('main').getByRole('button', { name: 'Submit exam' }).click();
    await p.getByRole('button', { name: 'Submit now' }).click();
    await p.waitForURL(/\/result\//, { timeout: 30_000 });

    await expect(p.getByText('Passed (target 50%)')).toBeVisible({ timeout: 30_000 });

    // Certificate button opens a preview and downloads a PNG.
    await p.getByRole('button', { name: 'Certificate', exact: true }).click();
    const preview = p.getByAltText(/Certificate of achievement for Cert Carol/);
    await expect(preview).toBeVisible({ timeout: 15_000 });
    const src = await preview.getAttribute('src');
    expect(src).toMatch(/^data:image\/png;base64,/);
    expect(src!.length).toBeGreaterThan(10_000);

    const downloadPromise = p.waitForEvent('download');
    await p.getByRole('button', { name: 'Download PNG' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^qnsolv-certificate-.*\.png$/);

    expect(errors, 'browser console errors / page errors').toEqual([]);
  } finally {
    await context.close();
  }
});