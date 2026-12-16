import { expect, type Locator, type Page } from '@playwright/test';

export const PASSWORD = 'Passw0rd!e2e';

/** Local web origin; overridable when the default port is unavailable on the host. */
export const BASE_URL = process.env.E2E_BASE_URL ?? 'http://localhost:5173';

/** Cold dev servers can reload the page mid-fill (Vite dep optimization), wiping
 *  typed values. Fill, verify the value stuck, retry if the page remounted. */
async function fillStable(locator: Locator, value: string): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt++) {
    await locator.fill(value);
    try {
      await expect(locator).toHaveValue(value, { timeout: 1_500 });
      return;
    } catch {
      // value wiped by a reload — retry
    }
  }
  await expect(locator).toHaveValue(value);
}

function stamp(): string {
  return `${Date.now().toString(36)}${Math.floor(Math.random() * 46656).toString(36).padStart(3, '0')}`;
}

export interface Account {
  email: string;
  username: string;
  name: string;
}

/** Signs up a fresh account on the auth emulator and completes onboarding.
 * `name` must contain only letters/spaces/.'- (app validation rejects digits).
 * `emailOverride` pins the address (used for the local admin account). */
export async function signUp(page: Page, role: 'teacher' | 'student', name: string, emailOverride?: string): Promise<Account> {
  const id = stamp();
  const email = emailOverride ?? `${role}+${id}@e2e.local`;
  const username = `${role === 'teacher' ? 'tea' : 'stu'}_${id}`;

  await page.goto('/signup');
  await fillStable(page.getByLabel('Email', { exact: true }), email);
  await fillStable(page.getByLabel('Password', { exact: true }), PASSWORD);
  await fillStable(page.getByLabel('Confirm password'), PASSWORD);
  await page.getByText('I agree to use QnSolv honestly and fairly').click();
  await page.getByRole('button', { name: 'Create account' }).click();

  await page.waitForURL('**/onboarding', { timeout: 30_000 });
  await page.getByRole('radio', { name: role === 'teacher' ? /I'm a teacher/ : /I'm a student/ }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Full name').fill(name);
  await page.locator('#username-input').fill(username);
  await expect(page.getByText(`@${username} is available`)).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Create my profile' }).click();

  await page.waitForURL(role === 'teacher' ? '**/teacher' : '**/student', { timeout: 30_000 });
  return { email, username, name };
}

/** Signs in an existing emulator account and waits for the role home page. */
export async function signIn(page: Page, email: string): Promise<void> {
  await page.goto('/login');
  await fillStable(page.getByLabel('Email', { exact: true }), email);
  await fillStable(page.getByLabel('Password', { exact: true }), PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL(/\/(teacher|student)$/, { timeout: 30_000 });
}
