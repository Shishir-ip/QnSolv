import { adminDb } from './firebase.js';
import { ApiError } from './http.js';
import { randomId } from '../../shared/ids.js';
import { isTrustedMediaUrl, MEDIA_KEY_PATTERN } from '../../shared/validation.js';
import { presignUrl, s3SignedFetch } from './s3.js';
import type { S3Config } from './s3.js';

/** One S3-compatible bucket (Backblaze B2 / Cloudflare R2 / custom) the admin connected. */
export interface StorageProvider {
  id: string;
  name: string;
  preset: 'b2' | 'r2' | 'custom';
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** Resolved https endpoint, e.g. https://s3.us-west-004.backblazeb2.com */
  endpoint: string;
  /** Public playback base, e.g. https://mybucket.s3.us-west-004.backblazeb2.com or https://pub-xxx.r2.dev */
  publicBase: string;
  enabled: boolean;
  createdAt: number;
}

const STORAGE_DOC = 'config/storage';
export const MAX_STORAGE_PROVIDERS = 10;

export const STORAGE_DISABLED_MESSAGE =
  "File storage isn't set up yet — ask your admin to connect a storage bucket in Admin → Storage.";

/** Reads the provider list; malformed entries are dropped rather than trusted. */
export async function readProviders(): Promise<StorageProvider[]> {
  const snap = await adminDb.doc(STORAGE_DOC).get();
  const raw = snap.get('providers');
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (p): p is StorageProvider =>
      !!p &&
      typeof p.id === 'string' &&
      typeof p.name === 'string' &&
      (p.preset === 'b2' || p.preset === 'r2' || p.preset === 'custom') &&
      typeof p.region === 'string' &&
      typeof p.bucket === 'string' &&
      typeof p.accessKeyId === 'string' &&
      typeof p.secretAccessKey === 'string' &&
      typeof p.endpoint === 'string' &&
      typeof p.publicBase === 'string' &&
      typeof p.enabled === 'boolean' &&
      typeof p.createdAt === 'number',
  );
}

export async function writeProviders(providers: StorageProvider[]): Promise<void> {
  await adminDb.doc(STORAGE_DOC).set({ providers, updatedAt: Date.now() });
}

/** The active (first enabled) bucket — prepares and finalizes both use it. */
export async function pickEnabledProvider(): Promise<StorageProvider | null> {
  const providers = await readProviders();
  return providers.find((p) => p.enabled) ?? null;
}

export function newProviderId(): string {
  return `st${randomId(12)}`;
}

/** Masked row for the admin console — secret keys never leave the server. */
export function maskProvider(p: StorageProvider) {
  return {
    id: p.id,
    name: p.name,
    enabled: p.enabled,
    createdAt: p.createdAt,
    preset: p.preset,
    region: p.region,
    bucket: p.bucket,
    endpointHost: new URL(p.endpoint).host,
    publicBase: p.publicBase,
    keyIdLast4: p.accessKeyId.slice(-4),
  };
}

export function toS3Config(p: StorageProvider): S3Config {
  return {
    endpoint: p.endpoint,
    region: p.region,
    bucket: p.bucket,
    accessKeyId: p.accessKeyId,
    secretAccessKey: p.secretAccessKey,
  };
}

/** Canonical stored URL for an object key. Playback goes through /api/media/play, so the bucket may be private. */
export function publicUrlFor(p: StorageProvider, key: string): string {
  return `${p.publicBase.replace(/\/+$/, '')}/${key}`;
}

/**
 * Matches a stored media URL back to its provider (any provider, including disabled
 * ones, so old clips keep playing) and extracts the object key. Returns null when the
 * URL is untrusted, belongs to no connected bucket, or the key is malformed.
 */
export function resolvePlayback(
  providers: StorageProvider[],
  url: string,
): { provider: StorageProvider; key: string } | null {
  if (!isTrustedMediaUrl(url)) return null;
  for (const p of providers) {
    const base = p.publicBase.replace(/\/+$/, '');
    if (!url.startsWith(`${base}/`)) continue;
    const key = url.slice(base.length + 1);
    if (!MEDIA_KEY_PATTERN.test(key) || key.includes('..')) return null;
    return { provider: p, key };
  }
  return null;
}

export interface ProviderInput {
  name: string;
  preset: 'b2' | 'r2' | 'custom';
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  endpoint?: string;
  publicBase?: string;
}

/**
 * Resolves endpoint + public playback base from the preset.
 * B2 derives both from the region/bucket; R2 and custom need the account endpoint
 * and a public playback base (r2.dev domain or a whitelisted public host).
 */
export function resolveProvider(input: ProviderInput): Omit<StorageProvider, 'id' | 'enabled' | 'createdAt'> {
  let endpoint = input.endpoint?.replace(/\/+$/, '') ?? '';
  let publicBase = input.publicBase?.replace(/\/+$/, '') ?? '';

  if (input.preset === 'b2') {
    if (!endpoint) endpoint = `https://s3.${input.region}.backblazeb2.com`;
    if (!publicBase) publicBase = `https://${input.bucket}.s3.${input.region}.backblazeb2.com`;
  } else {
    if (!endpoint) {
      throw new ApiError(
        400,
        'storage_endpoint_required',
        input.preset === 'r2'
          ? 'R2 needs your account endpoint — copy it from Cloudflare dashboard → R2 → Overview (https://<account-id>.r2.cloudflarestorage.com).'
          : 'Custom S3 storage needs the service endpoint URL (https://…).',
      );
    }
    if (!publicBase) {
      throw new ApiError(
        400,
        'storage_public_base_required',
        'Add the playback base URL — for R2 copy the r2.dev public URL (Bucket → Settings → Public access) and paste it here. It identifies the bucket; the files themselves can stay private because QnSolv signs every playback link.',
      );
    }
  }

  for (const url of [endpoint, publicBase]) {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw new ApiError(400, 'storage_url_invalid', 'Storage URLs must be valid https:// URLs.');
    }
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
      throw new ApiError(400, 'storage_url_invalid', 'Storage URLs must be plain https:// URLs without credentials.');
    }
  }
  if (!isTrustedMediaUrl(`${publicBase}/probe.mp3`)) {
    throw new ApiError(
      400,
      'storage_host_not_allowed',
      'The playback base must be a Backblaze B2 (backblazeb2.com) or Cloudflare R2 (r2.dev / r2.cloudflarestorage.com) host — those are the hosts QnSolv allows students to play media from.',
    );
  }

  return {
    name: input.name,
    preset: input.preset,
    region: input.region,
    bucket: input.bucket,
    accessKeyId: input.accessKeyId,
    secretAccessKey: input.secretAccessKey,
    endpoint,
    publicBase,
  };
}

/* ───────────────────────── connection test ───────────────────────── */

/**
 * Exercises exactly the permissions the upload flow needs: write a tiny probe
 * object, read it back, delete it. Maps S3 errors to sentences an admin can act on.
 */
export async function testProvider(p: StorageProvider): Promise<void> {
  const cfg = toS3Config(p);
  const probeKey = `media/_healthcheck-${randomId(8)}.txt`;
  const body = Buffer.from('qnsolv-storage-test');

  let put: Response;
  try {
    put = await s3SignedFetch(cfg, 'PUT', probeKey, { body, contentType: 'text/plain' });
  } catch {
    throw new ApiError(502, 'storage_unreachable', `Could not reach ${new URL(p.endpoint).host}. Check the endpoint URL and your connection.`);
  }
  if (put.status === 403 || put.status === 401) {
    throw new ApiError(400, 'storage_credentials_invalid', 'The bucket rejected the keys. Check the Key ID and Secret (application key), and that the key has write access to this bucket.');
  }
  if (put.status === 404) {
    throw new ApiError(400, 'storage_bucket_missing', `Bucket "${p.bucket}" was not found at that endpoint. Check the bucket name and region.`);
  }
  if (put.status !== 200) {
    throw new ApiError(502, 'storage_failed', `The bucket returned an unexpected response to a test upload (HTTP ${put.status}). Check the endpoint, region and bucket.`);
  }

  try {
    const head = await s3SignedFetch(cfg, 'HEAD', probeKey);
    if (head.status !== 200) {
      throw new ApiError(400, 'storage_read_denied', 'Upload worked but reading the file back failed. The key needs read access too (readFiles / Object Read).');
    }
  } finally {
    // Best-effort cleanup so health checks never leave objects behind.
    await s3SignedFetch(cfg, 'DELETE', probeKey).catch(() => undefined);
  }
}

/** Presigned PUT for the browser's direct upload (large clips never pass through our API). */
export function prepareUpload(p: StorageProvider, key: string, contentType: string): string {
  return presignUrl(toS3Config(p), 'PUT', key, { contentType, expiresSec: 3600 });
}

/** Server-side existence check used by finalize. Returns size + content-type, or throws. */
export async function headObject(p: StorageProvider, key: string): Promise<{ size: number; contentType: string }> {
  let res: Response;
  try {
    res = await s3SignedFetch(toS3Config(p), 'HEAD', key);
  } catch {
    throw new ApiError(502, 'storage_unreachable', 'Could not reach the file store to verify the upload. Try again.');
  }
  if (res.status === 404 || res.status === 403) {
    throw new ApiError(404, 'media_not_found', 'The uploaded file could not be found in the bucket. Upload it again.');
  }
  if (res.status !== 200) {
    throw new ApiError(502, 'storage_failed', `The file store could not verify the upload (HTTP ${res.status}). Upload it again.`);
  }
  const size = Number(res.headers.get('content-length') ?? '0');
  const contentType = res.headers.get('content-type') ?? '';
  return { size, contentType };
}