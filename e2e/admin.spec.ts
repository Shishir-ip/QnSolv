import { test, expect } from './fixtures';
import { signIn, signUp, PASSWORD } from './helpers';

const AUTH_EMU = 'http://127.0.0.1:9098';
const PROJECT = 'demo-qnsolv';
const ADMIN_EMAIL = 'admin@qnsolv.local';

async function emu(path: string, body?: unknown, method = 'POST'): Promise<any> {
  const res = await fetch(`${AUTH_EMU}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return res.json().catch(() => ({}));
}

/** Removes any previous admin account so the test always starts from a clean signup. */
async function resetAdmin(): Promise<void> {
  const data = await emu(`/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:lookup`, { email: [ADMIN_EMAIL] });
  for (const user of data.users ?? []) {
    await emu(`/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:delete`, { localId: user.localId });
  }
}

/** The emulator creates unverified accounts; admin requires a verified email. */
async function verifyAdminEmail(): Promise<void> {
  const data = await emu(`/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:lookup`, { email: [ADMIN_EMAIL] });
  const localId = data.users?.[0]?.localId;
  if (localId) await emu(`/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:update`, { localId, emailVerified: true });
}

test('admin console: dedicated layout, user management, ban enforcement, audit log', async ({ page, browser }) => {
  test.setTimeout(180_000);

  await resetAdmin();
  await signUp(page, 'teacher', 'Site Owner', ADMIN_EMAIL);
  await verifyAdminEmail();
  // Sign out so the next sign-in mints a fresh token carrying email_verified + the admin flag.
  await page.getByTestId('account-menu').click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await page.waitForURL('**/login', { timeout: 20_000 });
  await signIn(page, ADMIN_EMAIL);

  // ── dedicated admin chrome, not the teacher nav ──
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('navigation', { name: 'Admin' }).first().getByRole('link', { name: 'Users' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Back to the app' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Question bank' })).toHaveCount(0);

  // ── a student to moderate ──
  const studentContext = await browser.newContext();
  const studentPage = await studentContext.newPage();
  const student = await signUp(studentPage, 'student', 'Ban Target');

  // ── directory: search + inspect ──
  await page.goto('/admin/users');
  await expect(page.getByRole('heading', { name: 'Users' })).toBeVisible({ timeout: 30_000 });
  await page.getByLabel('Search users').fill(student.username);
  // Scope to this run's account: earlier runs may leave same-named accounts in the emulator.
  const row = page.getByRole('row').filter({ hasText: student.username });
  await expect(row.getByRole('link', { name: `Open profile of ${student.name}` })).toBeVisible({ timeout: 20_000 });
  await row.getByRole('button', { name: 'Inspect' }).click();
  await expect(page.getByRole('heading', { name: 'Ban Target' })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(student.email)).toBeVisible();

  // ── ban with a reason ──
  await page.getByLabel('Suspension reason').fill('E2E moderation check');
  await page.getByRole('button', { name: 'Suspend account' }).click();
  await page.getByRole('button', { name: 'Suspend account', exact: true }).last().click(); // confirm dialog
  await expect(page.getByText('Suspended', { exact: false }).first()).toBeVisible({ timeout: 20_000 });

  // ── the banned student is signed out and cannot use the app ──
  await studentPage.goto('/student');
  await studentPage.waitForURL('**/login**', { timeout: 30_000 });

  // ── lift the suspension; the student can sign in again ──
  await page.getByRole('button', { name: 'Lift suspension' }).first().click();
  await expect(page.getByRole('button', { name: 'Suspend account' })).toBeVisible({ timeout: 20_000 });
  await signIn(studentPage, student.email);
  await expect(studentPage).toHaveURL(/\/student$/, { timeout: 30_000 });

  // ── non-admins never see the console ──
  await studentPage.goto('/admin');
  await studentPage.waitForURL('**/about', { timeout: 20_000 });

  // ── audit log recorded the moderation ──
  await page.goto('/admin/activity');
  await expect(page.getByText('Suspended an account').first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Lifted a suspension').first()).toBeVisible();

  // ── announcements ──
  await page.goto('/admin/announcements');
  await page.getByLabel('Title').fill('E2E announcement');
  await page.getByLabel('Message').fill('Hello from the admin console test.');
  await page.getByRole('button', { name: 'Send announcement' }).click();
  await page.getByRole('button', { name: 'Send announcement', exact: true }).last().click();
  await expect(page.getByText(/Sent to \d+ user/)).toBeVisible({ timeout: 30_000 });

  await studentContext.close();
});
