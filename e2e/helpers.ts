import { expect, type Page } from '@playwright/test';

export const PASSWORD = 'Passw0rd!e2e';

function stamp(): string {
  return `${Date.now().toString(36)}${Math.floor(Math.random() * 46656).toString(36).padStart(3, '0')}`;
}

export interface Account {
  email: string;
  username: string;
  name: string;
}

/** Signs up a fresh account on the auth emulator and completes onboarding.
 * `name` must contain only letters/spaces/.'- (app validation rejects digits). */
export async function signUp(page: Page, role: 'teacher' | 'student', name: string): Promise<Account> {
  const id = stamp();
  const email = `${role}+${id}@e2e.local`;
  const username = `${role === 'teacher' ? 'tea' : 'stu'}_${id}`;

  await page.goto('/signup');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Confirm password').fill(PASSWORD);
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
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL(/\/(teacher|student)$/, { timeout: 30_000 });
}
