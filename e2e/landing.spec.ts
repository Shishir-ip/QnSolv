import { test, expect } from './fixtures';

test('landing page loads and navigates to auth', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Get started' }).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: /Everything an exam needs/ })).toBeVisible();
  await page.getByRole('button', { name: 'Get started' }).first().click();
  await page.waitForURL('**/signup');
  await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();
});
