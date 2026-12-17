/**
 * Prerenders the public marketing pages into static HTML at build time so search
 * engines receive real content (titles, copy, FAQ, links) without executing JS.
 * The SPA still hydrates over this HTML in the browser — nothing changes for users.
 *
 * Runs after `vite build`. Snapshots are also written to `prerendered/` (committed
 * to git). If no Chromium is available (e.g. Vercel's cloud build image) the
 * committed snapshots are copied into dist instead, so every deployment — local
 * or CI — ships indexable HTML. Regenerate locally with `npm run build` after
 * changing public-page content, and commit the updated `prerendered/` files.
 */
import { createServer, type Server } from 'node:http';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { chromium, type Browser } from '@playwright/test';

const DIST = join(process.cwd(), 'dist');
const SNAPSHOTS = join(process.cwd(), 'prerendered');
const PORT = 4173;

const ROUTES = [
  { path: '/', out: 'index.html', wait: 'h2:has-text("Everything an exam needs")' },
  { path: '/download', out: 'download.html', wait: 'h1:has-text("Get QnSolv")' },
  { path: '/privacy', out: 'privacy.html', wait: 'h1:has-text("Privacy policy")' },
] as const;

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

function startServer(): Promise<Server> {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
    const clean = normalize(url.pathname).replace(/^([/\\])+/, '');
    const candidates = [join(DIST, clean), join(DIST, `${clean}.html`), join(DIST, clean, 'index.html'), join(DIST, 'index.html')];
    for (const file of candidates) {
      if (!file.startsWith(DIST) || !statSync(file, { throwIfNoEntry: false })?.isFile()) continue;
      const body = await readFile(file);
      res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream' });
      res.end(body);
      return;
    }
    res.writeHead(404).end('not found');
  });
  return new Promise((resolve) => server.listen(PORT, () => resolve(server)));
}

/** Motion leaves below-the-fold sections at opacity:0 / translated until scrolled.
 *  Make the static snapshot fully visible; hydration restores the animations. */
function reveal(html: string): string {
  return html.replace(/style="([^"]*)"/g, (_m, style: string) => {
    let next = style.replace(/opacity:\s*0(?![.\d])/g, 'opacity:1');
    next = next.replace(/transform:([^;"]*)/g, (_t, value: string) => {
      const cleaned = value
        .replace(/translate[XY3d]*\([^)]*\)/g, '')
        .replace(/scale[XY3d]*\([^)]*\)/g, '')
        .trim();
      return cleaned ? `transform:${cleaned}` : '';
    });
    next = next.replace(/;\s*;/g, ';').replace(/:\s*;/g, ';');
    return `style="${next}"`;
  });
}

/** Structured data must describe content visible on the page. The full graph
 *  (FAQ, app features) belongs to the home page only; other public pages keep
 *  just the brand + site-name nodes so their markup stays truthful. */
function scopeStructuredData(html: string, path: string): string {
  if (path === '/') return html;
  return html.replace(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/, (whole, body: string) => {
    try {
      const data = JSON.parse(body) as { '@graph'?: Array<Record<string, unknown>> };
      if (!Array.isArray(data['@graph'])) return whole;
      data['@graph'] = data['@graph'].filter((n) => n['@type'] === 'Organization' || n['@type'] === 'WebSite');
      return `<script type="application/ld+json">${JSON.stringify(data)}</script>`;
    } catch {
      return whole;
    }
  });
}

/** Vite's preload helper absolutizes the modulepreload links it injects for lazy
 *  chunks against the prerender server origin (http://localhost:PORT). Strip that
 *  origin so every asset URL is root-relative and resolves against whatever origin
 *  serves the page in production — otherwise browsers block them via CSP. */
function stripLocalOrigin(html: string): string {
  return html.split(`http://localhost:${PORT}/`).join('/');
}

/** Rewrites hashed asset URLs in a snapshot to the current build's assets.
 *  Vite chunk base names are stable across builds; only the 8-char hash changes.
 *  Also strips any absolute origin prefix so URLs stay root-relative. */
async function remapAssets(html: string): Promise<string> {
  const assetsDir = join(DIST, 'assets');
  const files = await readdir(assetsDir).catch(() => [] as string[]);
  const byBase = new Map<string, string>();
  for (const file of files) {
    const m = /^(.*)-[A-Za-z0-9_-]{8}(\.[a-z0-9]+)$/i.exec(file);
    if (m) byBase.set(`${m[1]}${m[2]}`, file);
  }
  return html.replace(/(?:https?:\/\/[^/"'\s]+)?\/assets\/([A-Za-z0-9_][A-Za-z0-9_-]*)-[A-Za-z0-9_-]{8}(\.[a-z0-9]+)/gi, (whole, base: string, ext: string) => {
    const current = byBase.get(`${base}${ext}`);
    if (current) return `/assets/${current}`;
    return whole.replace(/^https?:\/\/[^/"'\s]+/, '');
  });
}

async function useCommittedSnapshots(): Promise<boolean> {
  let copied = 0;
  for (const route of ROUTES) {
    const src = join(SNAPSHOTS, route.out);
    if (!statSync(src, { throwIfNoEntry: false })?.isFile()) continue;
    const html = await remapAssets(await readFile(src, 'utf8'));
    await writeFile(join(DIST, route.out), html, 'utf8');
    copied++;
  }
  if (copied > 0) console.log(`[prerender] using ${copied} committed snapshot(s) from prerendered/ (assets remapped to current build).`);
  return copied > 0;
}

async function main() {
  let browser: Browser;
  try {
    browser = await chromium.launch({ headless: true });
  } catch (error) {
    console.warn(`[prerender] Chromium unavailable (${(error as Error).message.split('\n')[0]}).`);
    if (!(await useCommittedSnapshots())) {
      console.warn('[prerender] no committed snapshots found; site falls back to client rendering.');
    }
    return;
  }
  const server = await startServer();
  try {
    for (const route of ROUTES) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await page.goto(`http://localhost:${PORT}${route.path}`, { waitUntil: 'load', timeout: 60_000 });
      await page.waitForSelector(route.wait, { timeout: 30_000 });
      await page.waitForTimeout(1800); // let entrance animations and the release feed settle
      const html = stripLocalOrigin(reveal(await page.content()));
      await page.close();
      const stamped = scopeStructuredData(html, route.path).replace('<head>', '<head>\n    <!-- prerendered: static snapshot for search engines -->');
      await writeFile(join(DIST, route.out), stamped, 'utf8');
      await mkdir(SNAPSHOTS, { recursive: true });
      await writeFile(join(SNAPSHOTS, route.out), stamped, 'utf8');
      console.log(`[prerender] ${route.path} -> dist/${route.out} (${Math.round(stamped.length / 1024)} KB)`);
    }
  } finally {
    await browser.close();
    server.close();
  }
}

await main();
