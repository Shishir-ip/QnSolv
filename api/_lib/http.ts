import type { ApiHandler, ApiRequest, ApiResponse } from './types.js';

/** Every failure the API returns carries a machine-readable code and a human-readable message. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export const badRequest = (message: string, details?: unknown) => new ApiError(400, 'bad_request', message, details);
export const notFound = (message = 'Not found.') => new ApiError(404, 'not_found', message);
export const forbidden = (message = 'You are not allowed to do that.', code = 'forbidden') => new ApiError(403, code, message);

export function header(req: ApiRequest, name: string): string | undefined {
  const value = req.headers[name.toLowerCase()];
  if (Array.isArray(value)) return value[0];
  return value;
}

/** Origins the browser/app is served from: the site itself and the Capacitor WebView hosts. */
function allowedOrigin(req: ApiRequest): string {
  const origin = header(req, 'origin');
  if (!origin) return '*';
  const native = ['https://localhost', 'capacitor://localhost', 'ionic://localhost'];
  if (native.includes(origin)) return origin;
  const host = header(req, 'host') ?? '';
  const forwardedProto = header(req, 'x-forwarded-proto') ?? 'https';
  // Same-host requests (website and its preview deployments) and explicitly listed domains.
  if (origin === `${forwardedProto}://${host}` || origin === `https://${host}`) return origin;
  const extra = (process.env.EXTRA_ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean);
  return extra.includes(origin) ? origin : '';
}

const MAX_JSON_BYTES = 1024 * 1024;

/** Reads a JSON body whether the platform already parsed it or left it on the stream. */
export async function readJson(req: ApiRequest): Promise<unknown> {
  if (req.body !== undefined && req.body !== null && typeof req.body !== 'string') return req.body;
  let text: string;
  if (typeof req.body === 'string') {
    text = req.isBase64Encoded ? Buffer.from(req.body, 'base64').toString('utf8') : req.body;
  } else {
    text = (await readRawBody(req, MAX_JSON_BYTES)).toString('utf8');
  }
  try {
    return JSON.parse(text);
  } catch {
    throw badRequest('Request body is not valid JSON.');
  }
}

/** Collects the raw request bytes, refusing anything above `limit` bytes. */
export async function readRawBody(req: ApiRequest, limit: number): Promise<Buffer> {
  if (Buffer.isBuffer(req.body)) {
    if (req.body.length > limit) throw new ApiError(413, 'too_large', 'The upload is too large.');
    return req.body;
  }
  if (typeof req.body === 'string') {
    const buf = req.isBase64Encoded ? Buffer.from(req.body, 'base64') : Buffer.from(req.body, 'utf8');
    if (buf.length > limit) throw new ApiError(413, 'too_large', 'The upload is too large.');
    return buf;
  }
  const declared = Number(header(req, 'content-length') ?? 0);
  if (Number.isFinite(declared) && declared > limit) throw new ApiError(413, 'too_large', 'The upload is too large.');
  const chunks: Buffer[] = [];
  let total = 0;
  const iterator = req[Symbol.asyncIterator];
  if (!iterator) throw badRequest('Missing request body.');
  try {
    for await (const chunk of iterator.call(req)) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string, 'utf8');
      total += buf.length;
      if (total > limit) throw new ApiError(413, 'too_large', 'The upload is too large.');
      chunks.push(buf);
    }
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw badRequest('Could not read the request body.');
  }
  return Buffer.concat(chunks);
}

export interface UploadedFile {
  field: string;
  filename: string;
  contentType: string;
  data: Buffer;
}

export interface MultipartResult {
  fields: Record<string, string>;
  files: UploadedFile[];
}

const CRLF = Buffer.from('\r\n');
const HEADER_END = Buffer.from('\r\n\r\n');

/**
 * Small multipart/form-data reader. Only used for single-image uploads from our own
 * clients, so it supports the subset FormData always produces (no nested multiparts,
 * no transfer encodings) and is hardened against malformed input.
 */
export function parseMultipart(body: Buffer, contentType: string): MultipartResult {
  const match = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType);
  const boundary = (match?.[1] ?? match?.[2])?.trim();
  if (!boundary) throw badRequest('Upload is missing its multipart boundary.');
  const delimiter = Buffer.from(`--${boundary}`);
  const result: MultipartResult = { fields: {}, files: [] };

  let cursor = body.indexOf(delimiter);
  while (cursor !== -1) {
    let position = cursor + delimiter.length;
    if (body[position] === 0x2d && body[position + 1] === 0x2d) break; // closing "--"
    if (body[position] === 0x0d && body[position + 1] === 0x0a) position += 2;
    const headerEnd = body.indexOf(HEADER_END, position);
    if (headerEnd === -1) break;
    const next = body.indexOf(delimiter, headerEnd);
    const contentStart = headerEnd + HEADER_END.length;
    const contentEnd = next === -1 ? body.length : next - CRLF.length;
    if (contentEnd < contentStart) break;

    const headers: Record<string, string> = {};
    for (const line of body.subarray(position, headerEnd).toString('utf8').split('\r\n')) {
      const colon = line.indexOf(':');
      if (colon > 0) headers[line.slice(0, colon).trim().toLowerCase()] = line.slice(colon + 1).trim();
    }
    const disposition = headers['content-disposition'] ?? '';
    const name = /name="((?:[^"\\]|\\.)*)"/.exec(disposition)?.[1]?.replace(/\\(.)/g, '$1');
    const filename = /filename="((?:[^"\\]|\\.)*)"/.exec(disposition)?.[1]?.replace(/\\(.)/g, '$1');
    const data = Buffer.from(body.subarray(contentStart, contentEnd));
    if (name !== undefined) {
      if (filename === undefined) result.fields[name] = data.toString('utf8');
      else result.files.push({ field: name, filename: filename.slice(0, 180), contentType: headers['content-type'] ?? 'application/octet-stream', data });
    }
    cursor = next;
  }
  return result;
}

/** Wraps a handler with CORS, a uniform error envelope and security headers. */
export function withApi(handler: ApiHandler) {
  return async (req: ApiRequest, res: ApiResponse): Promise<void> => {
    const origin = allowedOrigin(req);
    if (origin) res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Client-Version, X-Client-Platform');
    res.setHeader('Access-Control-Max-Age', '86400');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');

    if (req.method === 'OPTIONS') {
      res.status(204);
      res.end();
      return;
    }

    try {
      await handler(req, res);
    } catch (err) {
      if (err instanceof ApiError) {
        const details = err.details === undefined ? {} : { details: err.details };
        res.status(err.status).json({ error: { code: err.code, message: err.message, ...details } });
        return;
      }
      console.error('[api] unexpected failure', err);
      res.status(500).json({ error: { code: 'internal', message: 'Something went wrong on our side. Please try again.' } });
    }
  };
}

export function requireMethod(req: ApiRequest, method: 'GET' | 'POST') {
  if ((req.method ?? 'GET').toUpperCase() !== method) {
    throw new ApiError(405, 'method_not_allowed', `This endpoint only accepts ${method}.`);
  }
}
