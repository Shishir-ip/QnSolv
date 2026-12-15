// Production smoke: public pages load with zero console errors.
import { chromium } from '@playwright/test';

const BASE = 'https://qnsolv.vercel.app';
const browser = await chromium.launch();
const page = await browser.newPage({ baseURL: BASE });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));

const checks = [
  ['/', 'QnSolv'],
  ['/download', 'Android'],
  ['/about', 'QnSolv'],
  ['/login', 'Sign in'],
  ['/signup', 'Create account'],
];
for (const [path, text] of checks) {
  await page.goto(path, { waitUntil: 'networkidle', timeout: 45_000 });
  const body = await page.locator('body').innerText();
  const ok = body.toLowerCase().includes(text.toLowerCase());
  console.log(`${path}: ${ok ? 'OK' : 'MISSING "' + text + '"'} (title: ${await page.title()})`);
}
// The download page must show the real release APK link.
await page.goto('/download', { waitUntil: 'networkidle' });
const hrefs = await page.locator('a[href*=".apk"], a[href*="releases"]').evaluateAll((as) => as.map((a) => a.href));
console.log('APK links:', JSON.stringify(hrefs.slice(0, 3)));
const filtered = errors.filter((e) => !/favicon|\/icons\//.test(e));
console.log('console errors:', filtered.length ? JSON.stringify(filtered, null, 1) : 'none');
await browser.close();
process.exit(filtered.length ? 1 : 0);
