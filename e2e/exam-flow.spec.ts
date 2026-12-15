import { test, expect, watchConsole } from './fixtures';
import { signUp, signIn } from './helpers';

test.describe.configure({ mode: 'serial' });

const run = {
  teacherEmail: '',
  examId: '',
  sharePath: '',
  studentName: 'Sam Student',
  studentUsername: '',
};

const Q1 = { statement: 'What is the capital of Bangladesh?', options: ['Dhaka', 'Chittagong', 'Khulna', 'Rajshahi'], correct: 'Dhaka' };
const Q2 = { statement: 'What is 2 + 2?', options: ['3', '4', '5', '6'], correct: '4' };

async function addMcq(page: import('@playwright/test').Page, index: number, q: typeof Q1) {
  if (index === 0) {
    await page.getByRole('button', { name: 'Add first question' }).click();
  } else {
    await page.getByRole('button', { name: 'Add another question' }).click();
  }
  await page.getByRole('button', { name: '+ Multiple choice' }).click();
  const card = page.locator('[id^="q-"]').nth(index);
  await card.getByPlaceholder('Write your question here…').fill(q.statement);
  for (let i = 0; i < q.options.length; i++) {
    await card.getByPlaceholder(`Option ${i + 1}`).fill(q.options[i]!);
  }
  await card
    .getByRole('radiogroup', { name: 'Correct answer' })
    .getByRole('radio', { name: new RegExp(q.correct) })
    .click();
  await expect(card.getByText('Ready', { exact: true })).toBeVisible();
}

test('teacher signs up, builds a 2-MCQ exam, publishes and shares it', async ({ page }) => {
  const account = await signUp(page, 'teacher', 'Tessa Teacher');
  run.teacherEmail = account.email;

  await page.goto('/teacher/exams/new');
  await page.getByPlaceholder('e.g. Physics Midterm — Chapter 4').fill(`E2E Exam ${Date.now()}`);
  await page.getByRole('tab', { name: /Questions/ }).click();

  await addMcq(page, 0, Q1);
  await addMcq(page, 1, Q2);

  await page.getByRole('tab', { name: 'Settings' }).click();
  await page.getByPlaceholder('Untimed').fill('10');
  await page.locator('select:has(option[value="immediate"])').selectOption('immediate');

  await page.getByRole('button', { name: 'Publish exam' }).click();
  await expect(page.getByText('Exam published')).toBeVisible({ timeout: 30_000 });

  await page.getByRole('link', { name: 'Share', exact: true }).click();
  await page.waitForURL(/\/teacher\/exams\/[^/]+\/share/);
  run.examId = page.url().match(/exams\/([^/]+)\/share/)![1]!;
  const shareUrl = (await page.locator('code').first().textContent()) ?? '';
  expect(shareUrl).toContain(`/e/${run.examId}`);
  run.sharePath = `/e/${run.examId}`;
});

test('student joins via the shared link, answers one right and one wrong, submits', async ({ browser }) => {
  const context = await browser.newContext({ baseURL: 'http://localhost:5173' });
  const page = await context.newPage();
  const errors = watchConsole(page);
  try {
    const student = await signUp(page, 'student', run.studentName);
    run.studentUsername = student.username;

    await page.goto(run.sharePath);
    await expect(page.getByText("You're in")).toBeVisible({ timeout: 30_000 });
    await page.getByRole('link', { name: /Open exam/ }).click();
    await page.waitForURL(/\/student\/exams\/[^/]+$/);

    await page.getByRole('button', { name: 'Start exam' }).click();
    await page.getByRole('button', { name: 'Start now' }).click();
    await page.waitForURL(/\/take\//, { timeout: 30_000 });

    await expect(page.getByText('Q1', { exact: true })).toBeVisible({ timeout: 30_000 });
    await page.getByRole('radiogroup', { name: 'Choose one answer' }).getByRole('radio', { name: /Dhaka/ }).click();
    await page.getByRole('button', { name: 'Next' }).click();

    await expect(page.getByText('Q2', { exact: true })).toBeVisible();
    await page.getByRole('radiogroup', { name: 'Choose one answer' }).getByRole('radio', { name: /5/ }).click();

    await page.getByRole('main').getByRole('button', { name: 'Submit exam' }).click();
    await page.getByRole('button', { name: 'Submit now' }).click();
    await page.waitForURL(/\/result\//, { timeout: 30_000 });

    await expect(page.getByText('1 of 2 marks')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText('50%').first()).toBeVisible({ timeout: 20_000 });

    expect(errors, 'browser console errors / page errors').toEqual([]);
  } finally {
    await context.close();
  }
});

test('teacher sees the submission in results and leaderboard', async ({ page }) => {
  await signIn(page, run.teacherEmail);

  await page.goto(`/teacher/exams/${run.examId}/results`);
  await expect(page.getByText(`@${run.studentUsername}`).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Marked').first()).toBeVisible({ timeout: 30_000 });

  await page.goto(`/teacher/exams/${run.examId}/leaderboard`);
  await expect(page.getByText(`@${run.studentUsername}`).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('50%').first()).toBeVisible({ timeout: 20_000 });
});
