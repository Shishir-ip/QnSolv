/**
 * Local stand-in for Vercel Functions: serves every default export under `api/` on
 * http://localhost:8788 with the same request/response shape Vercel provides.
 * Run with `npm run dev` (Vite proxies /api here) or `npm run dev:api`.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { ApiHandler, ApiRequest, ApiResponse } from '../api/_lib/types';

const root = path.resolve(import.meta.dirname, '..');
const apiDir = path.join(root, 'api');
const port = Number(process.env.API_PORT ?? 8788);

for (const file of ['.env.local', '.env']) {
  const full = path.join(root, file);
  if (existsSync(full)) {
    try {
      process.loadEnvFile(full);
    } catch (err) {
      console.warn(`[dev-api] could not load ${file}`, err);
    }
  }
}

/** Maps `/api/exams/publish` to `api/_routes/exams/publish.ts`. Folders starting with "_" are
 * shared code, except `_routes`, which holds the endpoint handlers bundled by api/[...route].ts. */
async function discover(dir: string, base = '/api'): Promise<Map<string, string>> {
  const routes = new Map<string, string>();
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('_') || entry.name.startsWith('.')) {
      if (entry.name === '_routes' && entry.isDirectory()) {
        for (const [url, file] of await discover(path.join(dir, entry.name), base)) routes.set(url, file);
      }
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      for (const [url, file] of await discover(full, `${base}/${entry.name}`)) routes.set(url, file);
    } else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts') && !entry.name.includes('[...')) {
      routes.set(`${base}/${entry.name.replace(/\.ts$/, '')}`, full);
    }
  }
  return routes;
}

function toApiRequest(node: IncomingMessage, url: URL): ApiRequest {
  const query: Record<string, string | string[]> = {};
  for (const [key, value] of url.searchParams) {
    const existing = query[key];
    if (existing === undefined) query[key] = value;
    else if (Array.isArray(existing)) existing.push(value);
    else query[key] = [existing, value];
  }
  return {
    method: node.method,
    url: node.url,
    headers: node.headers,
    query,
    // JSON bodies are pre-parsed, exactly like Vercel does; multipart stays on the stream.
    body: undefined,
    [Symbol.asyncIterator]: () => node[Symbol.asyncIterator](),
  };
}

function readJsonBody(node: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    node.on('data', (chunk: Buffer) => chunks.push(chunk));
    node.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    node.on('error', reject);
  });
}

function toApiResponse(node: ServerResponse): ApiResponse {
  const res: ApiResponse = {
    status(code) {
      node.statusCode = code;
      return res;
    },
    setHeader(name, value) {
      node.setHeader(name, value);
    },
    json(body) {
      node.setHeader('Content-Type', 'application/json; charset=utf-8');
      node.end(JSON.stringify(body));
    },
    end(body) {
      node.end(body === undefined ? undefined : String(body));
    },
  };
  return res;
}

const routes = await discover(apiDir);
const handlers = new Map<string, ApiHandler>();
for (const [url, file] of routes) {
  const mod = (await import(pathToFileURL(file).href)) as { default?: ApiHandler };
  if (mod.default) handlers.set(url, mod.default);
}

createServer(async (node, out) => {
  const started = Date.now();
  const url = new URL(node.url ?? '/', `http://${node.headers.host ?? 'localhost'}`);
  const handler = handlers.get(url.pathname.replace(/\/$/, '') || '/api');
  const res = toApiResponse(out);
  if (!handler) {
    res.status(404).json({ error: { code: 'not_found', message: `No API function at ${url.pathname}.` } });
    return;
  }

  const req = toApiRequest(node, url);
  try {
    const contentType = String(node.headers['content-type'] ?? '');
    if (contentType.includes('application/json')) {
      const text = await readJsonBody(node);
      req.body = text;
    }
    await handler(req, res);
  } catch (err) {
    console.error(`[dev-api] ${url.pathname} crashed`, err);
    if (!out.headersSent) {
      res.status(500).json({ error: { code: 'internal', message: 'Something went wrong on our side.' } });
    } else {
      res.end();
    }
  } finally {
    console.log(`[dev-api] ${node.method} ${url.pathname} → ${out.statusCode} (${Date.now() - started}ms)`);
  }
}).listen(port, '127.0.0.1', () => {
  console.log(`[dev-api] ${handlers.size} functions on http://127.0.0.1:${port}`);
  for (const url of handlers.keys()) console.log(`          ${url}`);
});
