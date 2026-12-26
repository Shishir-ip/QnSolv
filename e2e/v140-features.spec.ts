import { test, expect, type Page } from './fixtures';
import { signUp, signIn, BASE_URL } from './helpers';

test.describe.configure({ mode: 'serial' });

const run = {
  teacherEmail: '',
  guestExamId: '',
  surveyId: '',
  guestExamTitle: `Guest Exam ${Date.now()}`,
  surveyTitle: `Guest Survey ${Date.now()}`,
};

/** Builds a one-MCQ exam/survey, applies settings, publishes, returns the exam id from the Share link. */
async function buildAndPublish(
  page: Page,
  opts: { title: string; survey?: boolean; guest?: boolean; antiCheat?: boolean },
): Promise<string> {
  await page.goto('/teacher/exams/new');
  await expect(page.getByText('Step 1 of 4')).toBeVisible();

  if (opts.survey) {
    await page.getByRole('radiogroup', { name: 'Exam or survey' }).getByRole('radio', { name: /Survey \/ poll/ }).click();
  }
  await page.getByPlaceholder('e.g. Physics Midterm — Chapter 4').fill(opts.title);
  await page.getByRole('button', { name: 'Next' }).click();

  // Step 2: one complete MCQ.
  await expect(page.getByText('Step 2 of 4')).toBeVisible();
  await page.getByRole('button', { name: 'Add first question' }).click();
  await page.getByRole('button', { name: '+ Multiple choice' }).click();
  const card = page.locator('[id^="q-"]').first();
  await card.getByPlaceholder('Write your question here…').fill('What is the capital of Bangladesh?');
  const options = ['Dhaka', 'Chittagong', 'Khulna', 'Rajshahi'];
  for (let i = 0; i < options.length; i++) {
    await card.getByPlaceholder(`Option ${i + 1}`).fill(options[i]!);
  }
  if (!opts.survey) {
    await card.getByRole('radiogroup', { name: 'Correct answer' }).getByRole('radio', { name: /Dhaka/ }).click();
  }
  await expect(card.getByText('Ready', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Next' }).click();

  // Step 3: settings.
  await expect(page.getByText('Step 3 of 4')).toBeVisible();
  if (opts.guest) {
    await page.getByRole('switch', { name: /Allow guests to join with the link/ }).click();
    await page.getByRole('switch', { name: 'Class / section', exact: true }).click();
    await page.getByRole('switch', { name: 'Student ID / roll number', exact: true }).click();
  }
  if (opts.antiCheat) {
    await page.getByRole('switch', { name: /Block copy \/ paste \/ right-click/ }).click();
  }
  await page.getByRole('button', { name: 'Next' }).click();

  // Step 4: publish, then read the exam id from the Share link.
  await expect(page.getByText('Step 4 of 4')).toBeVisible();
  await page.getByRole('button', { name: 'Publish exam' }).first().click();
  await expect(page.getByText('Exam published')).toBeVisible({ timeout: 30_000 });
  const share = page.getByRole('link', { name: 'Share', exact: true });
  await expect(share).toBeVisible();
  return (await share.getAttribute('href'))!.match(/exams\/([^/]+)\/share/)![1]!;
}

/** Guest joins via the public link, answers the single MCQ and submits. */
async function guestTake(page: Page, examId: string, name: string, joinHeading: string): Promise<void> {
  await page.goto(`/e/${examId}`);
  await expect(page.getByRole('heading', { name: joinHeading })).toBeVisible({ timeout: 30_000 });
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: "You're in" })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('link', { name: 'Open exam' }).click();
  await page.getByRole('button', { name: 'Start exam' }).click();
  await page.getByRole('button', { name: 'Start now' }).click();
  await page.getByRole('radiogroup', { name: 'Choose one answer' }).getByRole('radio', { name: /Dhaka/ }).click();
  await page.getByRole('main').getByRole('button', { name: /Submit (exam|responses)/ }).click();
  await page.getByRole('button', { name: 'Submit now' }).click();
  await page.waitForURL(/\/result\//, { timeout: 30_000 });
}

test('teacher publishes a guest-open exam with extra fields and anti-cheat', async ({ page }) => {
  const teacher = await signUp(page, 'teacher', 'Gwen Guest');
  run.teacherEmail = teacher.email;
  run.guestExamId = await buildAndPublish(page, { title: run.guestExamTitle, guest: true, antiCheat: true });
  expect(run.guestExamId).toBeTruthy();
});

test('guest joins without an account, takes the exam, sees result and leaderboard', async ({ browser }) => {
  const context = await browser.newContext({ baseURL: BASE_URL });
  const page = await context.newPage();
  const pageErrors: string[] = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  try {
    await page.goto(`/e/${run.guestExamId}`);
    await expect(page.getByRole('heading', { name: 'Join this exam' })).toBeVisible({ timeout: 30_000 });
    await page.getByLabel('Your name').fill('Guest Gita');
    await page.getByLabel('Class / section (optional)').fill('Class 10 — B');
    await page.getByLabel('Student ID (optional)').fill('2026-045');
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByRole('heading', { name: "You're in" })).toBeVisible({ timeout: 30_000 });
    await page.getByRole('link', { name: 'Open exam' }).click();
    await page.getByRole('button', { name: 'Start exam' }).click();
    await page.getByRole('button', { name: 'Start now' }).click();
    await page.getByRole('radiogroup', { name: 'Choose one answer' }).getByRole('radio', { name: /Dhaka/ }).click();
    await page.getByRole('main').getByRole('button', { name: 'Submit exam' }).click();
    await page.getByRole('button', { name: 'Submit now' }).click();
    await page.waitForURL(/\/result\//, { timeout: 30_000 });
    await expect(page.getByRole('main')).toBeVisible({ timeout: 20_000 });
    expect(pageErrors, `guest result page crashed: ${pageErrors.join(' | ')}`).toHaveLength(0);

    const board = page.getByRole('link', { name: 'Leaderboard' });
    await expect(board).toBeVisible({ timeout: 20_000 });
    await board.click();
    await expect(page.getByRole('heading', { name: 'Leaderboard' })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('Guest Gita').first()).toBeVisible({ timeout: 20_000 });
  } finally {
    await context.close();
  }
});

test('teacher sees the guest submission in results', async ({ page }) => {
  await signIn(page, run.teacherEmail);
  await page.goto(`/teacher/exams/${run.guestExamId}/results`);
  await expect(page.getByText('Guest Gita').first()).toBeVisible({ timeout: 30_000 });
});

test('teacher publishes a guest-open survey', async ({ page }) => {
  await signIn(page, run.teacherEmail);
  run.surveyId = await buildAndPublish(page, { title: run.surveyTitle, survey: true, guest: true });
  expect(run.surveyId).toBeTruthy();
});

test('guest responds to the survey without an account', async ({ browser }) => {
  const context = await browser.newContext({ baseURL: BASE_URL });
  const page = await context.newPage();
  try {
    await guestTake(page, run.surveyId, 'Poll Polly', 'Join this survey');
  } finally {
    await context.close();
  }
});

test('teacher sees ungraded survey results (Respondents / Responses, no marks)', async ({ page }) => {
  await signIn(page, run.teacherEmail);
  await page.goto(`/teacher/exams/${run.surveyId}/results`);
  await expect(page.getByText('Survey · no marks')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('tab', { name: /Respondents/ })).toBeVisible();
  await expect(page.getByText('Poll Polly').first()).toBeVisible({ timeout: 20_000 });
  await page.getByRole('tab', { name: /Responses/ }).click();
  await expect(page.getByText(/response.*recorded|Responses/i).first()).toBeVisible({ timeout: 20_000 });
});
