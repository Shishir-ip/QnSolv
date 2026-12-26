import { createHash, createHmac } from 'node:crypto';

/** Minimal S3-compatible (Backblaze B2 / Cloudflare R2) config. Virtual-hosted style only. */
export interface S3Config {
  endpoint: string; // https://s3.us-west-004.backblazeb2.com
  region: string; // us-west-004 | auto
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

const ALGORITHM = 'AWS4-HMAC-SHA256';

export function sha256Hex(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}
function hmac(key: Buffer | string, data: string): Buffer {
  return createHmac('sha256', key).update(data).digest();
}

/** AWS-flavoured URI encoding: unreserved A-Za-z0-9-_.~ stay literal; everything else percent-encoded. */
function awsEncode(value: string, encodeSlash = true): string {
  let out = '';
  for (const ch of value) {
    if (/[A-Za-z0-9_.~-]/.test(ch)) out += ch;
    else if (ch === '/') out += encodeSlash ? '%2F' : '/';
    else {
      const bytes = Buffer.from(ch, 'utf8');
      for (const b of bytes) out += '%' + b.toString(16).toUpperCase().padStart(2, '0');
    }
  }
  return out;
}

function hostOf(cfg: S3Config): string {
  const endpointHost = new URL(cfg.endpoint).host;
  return `${cfg.bucket}.${endpointHost}`;
}

function amzDates(now: Date): { amzDate: string; dateStamp: string } {
  const iso = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  return { amzDate: iso, dateStamp: iso.slice(0, 8) };
}

export function signingKey(secret: string, dateStamp: string, region: string, service = 's3'): Buffer {
  const kDate = hmac('AWS4' + secret, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  return hmac(kService, 'aws4_request');
}

function canonicalQuery(query: Record<string, string>): string {
  return Object.keys(query)
    .sort()
    .map((k) => `${awsEncode(k)}=${awsEncode(query[k])}`)
    .join('&');
}

interface CanonicalInput {
  method: string;
  path: string; // already root-relative, e.g. /media/abc.mp3
  query: Record<string, string>;
  headers: Record<string, string>; // lowercase keys
  payloadHash: string;
}

function buildCanonical(input: CanonicalInput): { canonical: string; signedHeaders: string } {
  const headerKeys = Object.keys(input.headers).sort();
  const canonicalHeaders = headerKeys.map((k) => `${k}:${input.headers[k].trim()}\n`).join('');
  const signedHeaders = headerKeys.join(';');
  const canonical = [
    input.method,
    awsEncode(input.path, false),
    canonicalQuery(input.query),
    canonicalHeaders,
    signedHeaders,
    input.payloadHash,
  ].join('\n');
  return { canonical, signedHeaders };
}

function stringToSign(amzDate: string, scope: string, canonical: string): string {
  return [ALGORITHM, amzDate, scope, sha256Hex(canonical)].join('\n');
}

/**
 * Presigned URL (query-string auth). Used for the browser's direct PUT and for server-side HEAD checks.
 * When contentType is given it is signed, so the client must send exactly that Content-Type header.
 */
export function presignUrl(
  cfg: S3Config,
  method: 'PUT' | 'GET' | 'HEAD',
  key: string,
  opts: { contentType?: string; expiresSec?: number; now?: Date } = {},
): string {
  const { amzDate, dateStamp } = amzDates(opts.now ?? new Date());
  const scope = `${dateStamp}/${cfg.region}/s3/aws4_request`;
  const host = hostOf(cfg);
  const path = '/' + key.replace(/^\/+/, '');

  const headers: Record<string, string> = { host };
  if (opts.contentType) headers['content-type'] = opts.contentType;
  const signedHeaders = Object.keys(headers).sort().join(';');

  const query: Record<string, string> = {
    'X-Amz-Algorithm': ALGORITHM,
    'X-Amz-Credential': `${cfg.accessKeyId}/${scope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(opts.expiresSec ?? 900),
    'X-Amz-SignedHeaders': signedHeaders,
  };

  const { canonical } = buildCanonical({ method, path, query, headers, payloadHash: 'UNSIGNED-PAYLOAD' });
  const signature = hmac(signingKey(cfg.secretAccessKey, dateStamp, cfg.region), stringToSign(amzDate, scope, canonical)).toString('hex');
  return `https://${host}${awsEncode(path, false)}?${canonicalQuery(query)}&X-Amz-Signature=${signature}`;
}

/** Pure header-auth signing (testable against AWS's published SigV4 vectors). */
export function signHeaderRequest(
  cfg: S3Config,
  method: string,
  key: string,
  opts: { query?: Record<string, string>; extraHeaders?: Record<string, string>; payloadHash?: string; now?: Date } = {},
): { url: string; headers: Record<string, string>; authorization: string; signature: string } {
  const { amzDate, dateStamp } = amzDates(opts.now ?? new Date());
  const scope = `${dateStamp}/${cfg.region}/s3/aws4_request`;
  const host = hostOf(cfg);
  const path = '/' + key.replace(/^\/+/, '');
  const query = opts.query ?? {};
  const payloadHash = opts.payloadHash ?? sha256Hex('');

  const headers: Record<string, string> = {
    host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
    ...(opts.extraHeaders ?? {}),
  };

  const { canonical, signedHeaders } = buildCanonical({ method, path, query, headers, payloadHash });
  const signature = hmac(signingKey(cfg.secretAccessKey, dateStamp, cfg.region), stringToSign(amzDate, scope, canonical)).toString('hex');
  const authorization = `${ALGORITHM} Credential=${cfg.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const url = `https://${host}${awsEncode(path, false)}${Object.keys(query).length ? '?' + canonicalQuery(query) : ''}`;
  return { url, headers, authorization, signature };
}

/** Header-auth signed request for server-side operations (connection test, delete). */
export async function s3SignedFetch(
  cfg: S3Config,
  method: string,
  key: string,
  opts: { query?: Record<string, string>; body?: Buffer; contentType?: string; timeoutMs?: number } = {},
): Promise<Response> {
  const payloadHash = opts.body ? sha256Hex(opts.body) : sha256Hex('');
  const extraHeaders = opts.contentType ? { 'content-type': opts.contentType } : undefined;
  const { url, headers, authorization } = signHeaderRequest(cfg, method, key, {
    query: opts.query,
    extraHeaders,
    payloadHash,
  });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 15_000);
  try {
    return await fetch(url, {
      method,
      headers: { ...headers, authorization },
      body: opts.body ? new Uint8Array(opts.body) : undefined,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}