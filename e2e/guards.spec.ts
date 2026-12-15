import { test, expect } from './fixtures';
import { signUp } from './helpers';

test('student is redirected away from /teacher and /admin', async ({ page }) => {
  await signUp(page, 'student', 'Gina Guard');

  await page.goto('/teacher');
  await page.waitForURL('**/student', { timeout: 20_000 });

  await page.goto('/admin');
  await page.waitForURL('**/about', { timeout: 20_000 });
});

test('signed-out user hitting protected routes lands on login', async ({ page }) => {
  await page.goto('/teacher');
  await page.waitForURL(/\/login\?next=%2Fteacher/, { timeout: 20_000 });

  await page.goto('/admin');
  await page.waitForURL(/\/login\?next=%2Fadmin/, { timeout: 20_000 });

  await page.goto('/settings');
  await page.waitForURL(/\/login\?next=%2Fsettings/, { timeout: 20_000 });
});
