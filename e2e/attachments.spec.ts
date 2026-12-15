import { test, expect, watchConsole } from './fixtures';
import { signUp, signIn } from './helpers';

test.describe.configure({ mode: 'serial' });

const run = { teacherEmail: '', examId: '', sharePath: '', studentUsername: '' };

test('teacher builds a short + numeric exam with photo attachments enabled', async ({ page }) => {
  const account = await signUp(page, 'teacher', 'Attach Teacher');
  run.teacherEmail = account.email;

  await page.goto('/teacher/exams/new');
  await page.getByPlaceholder('e.g. Physics Midterm — Chapter 4').fill(`Attach E2E ${Date.now()}`);
  await page.getByRole('tab', { name: /Questions/ }).click();

  // Q1: short answer — attachments on by default
  await page.getByRole('button', { name: 'Add first question' }).click();
  await page.getByRole('button', { name: '+ Short answer' }).click();
  const q1 = page.locator('[id^="q-"]').nth(0);
  await q1.getByPlaceholder('Write your question here…').fill('Name the capital of Bangladesh.');
  const shortSwitch = q1.getByRole('switch', { name: 'Allow students to attach photos / images' });
  await expect(shortSwitch).toBeVisible();
  await expect(shortSwitch).toHaveAttribute('aria-checked', 'true');

  // Q2: numeric — same toggle
  await page.getByRole('button', { name: 'Add another question' }).click();
  await page.getByRole('button', { name: '+ Numeric' }).click();
  const q2 = page.locator('[id^="q-"]').nth(1);
  await q2.getByPlaceholder('Write your question here…').fill('What is 2 + 2?');
  await expect(q2.getByRole('switch', { name: 'Allow students to attach photos / images' })).toHaveAttribute('aria-checked', 'true');

  await page.getByRole('tab', { name: 'Settings' }).click();
  await page.getByPlaceholder('Untimed').fill('10');
  await page.locator('select:has(option[value="immediate"])').selectOption('immediate');

  await page.getByRole('button', { name: 'Publish exam' }).click();
  await expect(page.getByText('Exam published')).toBeVisible({ timeout: 30_000 });

  await page.getByRole('link', { name: 'Share', exact: true }).click();
  await page.waitForURL(/\/teacher\/exams\/[^/]+\/share/);
  run.examId = page.url().match(/exams\/([^/]+)\/share/)![1]!;
  run.sharePath = `/e/${run.examId}`;
});

test('student sees attach controls on typed answers and submits', async ({ browser }) => {
  const context = await browser.newContext({ baseURL: 'http://localhost:5173' });
  const page = await context.newPage();
  const errors = watchConsole(page);
  try {
    const student = await signUp(page, 'student', 'Attach Student');
    run.studentUsername = student.username;

    await page.goto(run.sharePath);
    await expect(page.getByText("You're in")).toBeVisible({ timeout: 30_000 });
    await page.getByRole('link', { name: /Open exam/ }).click();
    await page.waitForURL(/\/student\/exams\/[^/]+$/);
    await page.getByRole('button', { name: 'Start exam' }).click();
    await page.getByRole('button', { name: 'Start now' }).click();
    await page.waitForURL(/\/take\//, { timeout: 30_000 });

    // Q1 short: attach control present, typed answer still works
    await expect(page.getByText('Q1', { exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText('Attach photos (optional)')).toBeVisible();
    await page.getByRole('textbox', { name: 'Your answer' }).fill('Dhaka');
    await page.getByRole('button', { name: 'Next' }).click();

    // Q2 numeric: attach control present too
    await expect(page.getByText('Q2', { exact: true })).toBeVisible();
    await expect(page.getByText('Attach photos (optional)')).toBeVisible();
    await page.getByRole('textbox', { name: 'Your answer' }).fill('4');

    await page.getByRole('main').getByRole('button', { name: 'Submit exam' }).click();
    await page.getByRole('button', { name: 'Submit now' }).click();
    await page.waitForURL(/\/result\//, { timeout: 30_000 });

    expect(errors, 'browser console errors / page errors').toEqual([]);
  } finally {
    await context.close();
  }
});

test('teacher reviews the typed answers', async ({ page }) => {
  await signIn(page, run.teacherEmail);
  await page.goto(`/teacher/exams/${run.examId}/results`);
  await expect(page.getByText(`@${run.studentUsername}`).first()).toBeVisible({ timeout: 30_000 });
  await page.getByText(`@${run.studentUsername}`).first().click();
  await page.waitForURL(/\/results\/[^/]+$/, { timeout: 30_000 });
  await expect(page.getByText('Student answer').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Dhaka').first()).toBeVisible();
});