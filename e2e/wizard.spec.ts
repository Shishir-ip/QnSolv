import { test, expect } from './fixtures';
import { signUp, signIn } from './helpers';

test.describe.configure({ mode: 'serial' });

const run = {
  studentEmail: '',
  studentUsername: '',
  examId: '',
  examTitle: `Wizard Exam ${Date.now()}`,
};

test('student account exists for assignment', async ({ browser }) => {
  const context = await browser.newContext({ baseURL: 'http://localhost:5173' });
  const page = await context.newPage();
  try {
    const student = await signUp(page, 'student', 'Willa Wizard');
    run.studentEmail = student.email;
    run.studentUsername = student.username;
  } finally {
    await context.close();
  }
});

test('wizard gates every step, assigns from settings, publishes with no deadline', async ({ page }) => {
  await signUp(page, 'teacher', 'Wes Builder');
  await page.goto('/teacher/exams/new');

  // Step 1 (Details): Next with an empty title is blocked with a red alert.
  await expect(page.getByText('Step 1 of 4')).toBeVisible();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.locator('div[role="alert"]')).toContainText('Add an exam title');
  await expect(page.getByText('Step 1 of 4')).toBeVisible();

  await page.getByPlaceholder('e.g. Physics Midterm — Chapter 4').fill(run.examTitle);
  await page.getByRole('button', { name: 'Next' }).click();

  // Step 2 (Questions): empty exam is blocked.
  await expect(page.getByText('Step 2 of 4')).toBeVisible();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.locator('div[role="alert"]')).toContainText('Add at least one question');

  // An incomplete question is blocked and highlighted in red.
  await page.getByRole('button', { name: 'Add first question' }).click();
  await page.getByRole('button', { name: '+ Multiple choice' }).click();
  const card = page.locator('[id^="q-"]').first();
  await card.getByPlaceholder('Write your question here…').fill('What is the capital of Bangladesh?');
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.locator('div[role="alert"]')).toContainText('missing text, options or answer keys');
  await expect(page.locator('.ring-danger').first()).toBeVisible();

  // Complete it (all four options need text), then Next succeeds.
  const opts = ['Dhaka', 'Chittagong', 'Khulna', 'Rajshahi'];
  for (let i = 0; i < opts.length; i++) {
    await card.getByPlaceholder(`Option ${i + 1}`).fill(opts[i]!);
  }
  await card.getByRole('radiogroup', { name: 'Correct answer' }).getByRole('radio', { name: /Dhaka/ }).click();
  await expect(card.getByText('Ready', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Next' }).click();

  // Step 3 (Settings): no deadline by default, leaderboard live (unlimited exam).
  await expect(page.getByText('Step 3 of 4')).toBeVisible();
  await expect(page.locator('select:has(option[value="immediate"])')).toHaveValue('immediate');

  // Assign a student directly from the Settings step.
  await page.getByPlaceholder('Name, @username or ID…').fill(run.studentUsername);
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.getByRole('button', { name: 'Assign', exact: true }).first().click();
  await expect(page.getByRole('button', { name: 'Assigned', exact: true }).first()).toBeVisible({ timeout: 20_000 });

  await page.getByRole('button', { name: 'Next' }).click();

  // Step 4 (Preview): publish, then the Share action appears.
  await expect(page.getByText('Step 4 of 4')).toBeVisible();
  await page.getByRole('button', { name: 'Publish exam' }).first().click();
  await expect(page.getByText('Exam published')).toBeVisible({ timeout: 30_000 });
  const share = page.getByRole('link', { name: 'Share', exact: true });
  await expect(share).toBeVisible();
  run.examId = (await share.getAttribute('href'))!.match(/exams\/([^/]+)\/share/)![1]!;
});

test('assigned student can open the exam immediately (no deadline = always available)', async ({ page }) => {
  await signIn(page, run.studentEmail);
  await page.goto(`/student/exams/${run.examId}`);
  await expect(page.getByRole('button', { name: 'Start exam' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(run.examTitle).first()).toBeVisible();
});
