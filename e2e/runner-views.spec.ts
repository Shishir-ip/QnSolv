import { test, expect, watchConsole } from './fixtures';
import { signUp, BASE_URL } from './helpers';

test.describe.configure({ mode: 'serial' });

const run = { examId: '', sharePath: '' };

const QS = [
  { statement: 'What is the capital of Bangladesh?', options: ['Dhaka', 'Chittagong', 'Khulna', 'Rajshahi'], correct: 'Dhaka' },
  { statement: 'Which planet is known as the Red Planet?', options: ['Venus', 'Mars', 'Jupiter', 'Mercury'], correct: 'Mars' },
  { statement: 'Which fruit is yellow?', options: ['Banana', 'Apple', 'Grapes', 'Orange'], correct: 'Banana' },
];

async function addMcq(page: import('@playwright/test').Page, index: number, q: (typeof QS)[number]) {
  await page.getByRole('button', { name: index === 0 ? 'Add first question' : 'Add another question' }).click();
  await page.getByRole('button', { name: '+ Multiple choice' }).click();
  const card = page.locator('[id^="q-"]').nth(index);
  await card.getByPlaceholder('Write your question here…').fill(q.statement);
  for (let i = 0; i < q.options.length; i++) await card.getByPlaceholder(`Option ${i + 1}`).fill(q.options[i]!);
  await card.getByRole('radiogroup', { name: 'Correct answer' }).getByRole('radio', { name: new RegExp(q.correct) }).click();
  await expect(card.getByText('Ready', { exact: true })).toBeVisible();
}

test('teacher publishes a 3-MCQ exam', async ({ page }) => {
  await signUp(page, 'teacher', 'View Teacher');
  await page.goto('/teacher/exams/new');
  await page.getByPlaceholder('e.g. Physics Midterm — Chapter 4').fill(`Runner Views ${Date.now()}`);
  await page.getByRole('tab', { name: /Questions/ }).click();
  for (let i = 0; i < QS.length; i++) await addMcq(page, i, QS[i]!);
  await page.getByRole('tab', { name: 'Settings' }).click();
  await page.getByPlaceholder('Untimed').fill('10');
  await page.locator('select:has(option[value="immediate"])').selectOption('immediate');
  await page.getByRole('button', { name: 'Publish exam' }).first().click();
  await expect(page.getByText('Exam published')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('link', { name: 'Share', exact: true }).click();
  await page.waitForURL(/\/teacher\/exams\/[^/]+\/share/);
  run.examId = page.url().match(/exams\/([^/]+)\/share/)![1]!;
  run.sharePath = `/e/${run.examId}`;
});

test('answered state is clearly visible and list view shows every question', async ({ browser }) => {
  const context = await browser.newContext({ baseURL: BASE_URL });
  const page = await context.newPage();
  const errors = watchConsole(page);
  try {
    await signUp(page, 'student', 'View Student');
    await page.goto(run.sharePath);
    await expect(page.getByText("You're in")).toBeVisible({ timeout: 30_000 });
    await page.getByRole('link', { name: /Open exam/ }).click();
    await page.waitForURL(/\/student\/exams\/[^/]+$/);
    await page.getByRole('button', { name: 'Start exam' }).click();
    await page.getByRole('button', { name: 'Start now' }).click();
    await page.waitForURL(/\/take\//, { timeout: 30_000 });
    await expect(page.getByText('Q1', { exact: true })).toBeVisible({ timeout: 30_000 });

    // Single view: only the current question is on screen.
    await expect(page.getByText('Q2', { exact: true })).toHaveCount(0);

    // Answer Q1 -> the per-question chip and the palette tile both turn clearly "answered".
    await page.getByRole('radiogroup', { name: 'Choose one answer' }).getByRole('radio', { name: /Dhaka/ }).click();
    await expect(page.getByText('Answered', { exact: true }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByText('Q2', { exact: true })).toBeVisible();
    const answeredTile = page.getByRole('button', { name: /Question 1, answered/ });
    await expect(answeredTile).toHaveClass(/bg-success/);

    // Switch to list view: every question is on the page at once, like a paper.
    await page.getByRole('button', { name: 'List', exact: true }).click();
    await expect(page.getByText('Q1', { exact: true })).toBeVisible();
    await expect(page.getByText('Q2', { exact: true })).toBeVisible();
    await expect(page.getByText('Q3', { exact: true })).toBeVisible();

    // Answer Q3 from the list without any Next button.
    const q3card = page.locator('[id^="screen-"]').nth(2);
    await q3card.getByRole('radiogroup', { name: 'Choose one answer' }).getByRole('radio', { name: /Banana/ }).click();
    await expect(q3card.getByText('Answered', { exact: true })).toBeVisible();

    // The choice persists across a reload (stored preference).
    await page.reload();
    await expect(page.getByText('Q3', { exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('button', { name: 'List', exact: true })).toHaveAttribute('aria-pressed', 'true');

    // Back to one-by-one still works and keeps the answers.
    await page.getByRole('button', { name: 'One by one' }).click();
    await expect(page.getByText('Q2', { exact: true })).toHaveCount(0);

    expect(errors, 'browser console errors / page errors').toEqual([]);
  } finally {
    await context.close();
  }
});