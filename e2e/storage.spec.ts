import { test as base, expect as baseExpect } from '@playwright/test';
import { test, expect } from './fixtures';
import { signIn, signUp } from './helpers';

/**
 * The media-attach test deliberately stubs /api/media/prepare with a 503
 * (storage_disabled). Browsers log every non-2xx fetch as a console error,
 * so this variant of the guard allows exactly that one expected response.
 */
const mediaTest = base.extend<{ mediaGuard: void }>({
  mediaGuard: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('console', (msg) => {
        if (msg.type() !== 'error') return;
        const text = msg.text();
        const url = msg.location()?.url ?? '';
        if (/status of 503/.test(text) && /\/api\/media\/prepare/.test(url)) return;
        errors.push(`${text}${url ? ` [${url}]` : ''}`);
      });
      page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
      await use();
      baseExpect(errors, 'unexpected browser console errors / page errors').toEqual([]);
    },
    { auto: true },
  ],
});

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

async function resetAdmin(): Promise<void> {
  const data = await emu(`/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:lookup`, { email: [ADMIN_EMAIL] });
  for (const user of data.users ?? []) {
    await emu(`/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:delete`, { localId: user.localId });
  }
}

async function verifyAdminEmail(): Promise<void> {
  const data = await emu(`/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:lookup`, { email: [ADMIN_EMAIL] });
  const localId = data.users?.[0]?.localId;
  if (localId) await emu(`/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:update`, { localId, emailVerified: true });
}

mediaTest('media attach: clear setup message when no storage bucket is connected', async ({ page }) => {
  // Deterministic stub of the real server's storage_disabled answer (no bucket configured locally).
  await page.route('**/api/media/prepare', (route) =>
    route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({
        error: { code: 'storage_disabled', message: "File storage isn't set up yet — ask your admin to connect a storage bucket in Admin → Storage." },
      }),
    }),
  );
  await signUp(page, 'teacher', 'Media Teacher');
  await page.goto('/teacher/exams/new');
  await page.getByPlaceholder('e.g. Physics Midterm — Chapter 4').fill(`Media Exam ${Date.now()}`);
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Add first question' }).click();
  await page.getByRole('button', { name: '+ Multiple choice' }).click();

  const card = page.locator('[id^="q-"]').first();
  await expect(card.getByText('Audio / video (optional)')).toBeVisible();

  // Attach a tiny mp3 through the hidden file input; the UI must surface the setup message.
  await page.locator('input[aria-label="Choose audio or video file"]').setInputFiles({
    name: 'listening.mp3',
    mimeType: 'audio/mpeg',
    buffer: Buffer.from([0xff, 0xfb, 0x90, 0x00]),
  });
  await expect(card.getByText(/File storage isn't set up yet/)).toBeVisible({ timeout: 20_000 });
  await expect(card.getByText(/Admin → Storage/)).toBeVisible();
});

test('admin storage: presets, setup steps and validation', async ({ page }) => {
  test.setTimeout(120_000);
  await resetAdmin();
  await signUp(page, 'teacher', 'Site Owner', ADMIN_EMAIL);
  await verifyAdminEmail();
  await page.getByTestId('account-menu').click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await page.waitForURL('**/login', { timeout: 20_000 });
  await signIn(page, ADMIN_EMAIL);

  await page.goto('/admin/storage');
  await expect(page.getByRole('heading', { name: 'Storage', exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/No storage bucket yet/)).toBeVisible();

  // Default preset: Backblaze B2 with its setup steps.
  await expect(page.getByLabel('Provider')).toHaveValue('b2');
  await expect(page.getByText(/Create a free account at backblaze\.com/)).toBeVisible();
  await expect(page.getByLabel('Region')).toHaveValue('us-west-004');

  // Switching to R2 swaps the steps and defaults the region to auto.
  await page.getByLabel('Provider').selectOption('r2');
  await expect(page.getByText(/In the Cloudflare dashboard open R2/)).toBeVisible();
  await expect(page.getByLabel('Region')).toHaveValue('auto');
  await expect(page.getByText(/r2\.dev public URL/).first()).toBeVisible();

  // Connect stays disabled until the required fields are filled.
  const connect = page.getByRole('button', { name: /Test & connect bucket/ });
  await expect(connect).toBeDisabled();
  await page.getByLabel('Bucket name').fill('Test bucket');
  await page.getByRole('textbox', { name: 'Bucket', exact: true }).fill('qnsolv-media');
  await page.getByLabel('Key ID / Access Key ID').fill('0004abcdef000000000000001');
  await page.getByLabel('Secret / Application Key').fill('K001secretsecretsecret');
  await expect(connect).toBeEnabled();
});