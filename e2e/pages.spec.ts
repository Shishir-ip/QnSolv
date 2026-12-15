import { test, expect } from './fixtures';
import { signUp, signIn, type Account } from './helpers';

test.describe.configure({ mode: 'serial' });

let account: Account;

test('settings: theme toggle changes the html class', async ({ page }) => {
  account = await signUp(page, 'teacher', 'Terry Settings');
  await page.goto('/settings');
  const theme = page.getByRole('radiogroup', { name: 'Theme' });
  await theme.getByRole('radio', { name: 'Dark' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await theme.getByRole('radio', { name: 'Light' }).click();
  await expect(page.locator('html')).not.toHaveClass(/dark/);
});

test('profile, notifications, about and download pages load cleanly', async ({ page }) => {
  await signIn(page, account.email);

  await page.goto('/profile');
  await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible();

  await page.goto('/notifications');
  await expect(page.getByRole('heading', { name: 'Notifications' })).toBeVisible();

  await page.goto('/about');
  await expect(page.getByRole('heading', { name: 'About QnSolv' })).toBeVisible();

  await page.goto('/download');
  await expect(page.getByRole('heading', { name: 'Get QnSolv' })).toBeVisible();
});
