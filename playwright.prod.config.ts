import { defineConfig } from '@playwright/test';

// Live-site suite: run with `npm run test:e2e:prod`. Kept separate so the default
// local run (playwright.config.ts) never touches production.
export default defineConfig({
  testDir: 'e2e',
  testMatch: /prod\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  timeout: 180_000,
  expect: { timeout: 15_000 },
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium', viewport: { width: 1440, height: 900 } } }],
});
