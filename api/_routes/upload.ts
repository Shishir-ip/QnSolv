import { authenticate, requireOnboarded } from '../_lib/auth.js';
import { ApiError, badRequest, forbidden, header, parseMultipart, readRawBody, requireMethod, withApi } from '../_lib/http.js';
import { rateLimit } from '../_lib/ratelimit.js';
import { LIMITS } from '../../shared/constants.js';
import { isTrustedImageUrl } from '../../shared/validation.js';
import type { UploadResponse } from '../../shared/api-contract.js';

/** Vercel caps request bodies at 4.5 MB; the client downscales photos before uploading. */
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const PURPOSES = new Set(['question', 'cover', 'answer']);
const EXTENSIONS: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'image/bmp': 'bmp' };

/** Identifies an image by its bytes — file names and declared MIME types are easily spoofed. */
function sniffImage(data: Buffer): string | null {
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return 'image/jpeg';
  if (data.length >= 8 && data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (data.length >= 6 && /^GIF8[79]a$/.test(data.subarray(0, 6).toString('ascii'))) return 'image/gif';
  if (data.length >= 12 && data.subarray(0, 4).toString('ascii') === 'RIFF' && data.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  if (data.length >= 2 && data[0] === 0x42 && data[1] === 0x4d) return 'image/bmp';
  return null;
}

function safeFilename(original: string, mime: string): string {
  const base = original.split(/[\\/]/).pop()?.replace(/[^\w.\- ]+/g, '_').trim().slice(0, 60) ?? '';
  const ext = EXTENSIONS[mime] ?? 'jpg';
  const stem = base ? base.replace(/\.[^.]*$/, '') : 'image';
  return `${stem || 'image'}.${ext}`;
}

/**
 * POST /api/upload — multipart/form-data with `file` and `purpose`.
 * The image host's API key never leaves this function.
 */
export default withApi(async (req, res) => {
  requireMethod(req, 'POST');
  const user = requireOnboarded(await authenticate(req));

  const contentType = header(req, 'content-type') ?? '';
  if (!contentType.toLowerCase().startsWith('multipart/form-data')) throw badRequest('Uploads must be sent as multipart/form-data.');
  const raw = await readRawBody(req, MAX_UPLOAD_BYTES + 256 * 1024);
  const { fields, files } = parseMultipart(raw, contentType);

  const purpose = fields.purpose ?? 'answer';
  if (!PURPOSES.has(purpose)) throw badRequest('Unknown upload purpose.');
  if (purpose !== 'answer' && user.role !== 'teacher') throw forbidden('Only teachers can add images to exams.');

  const file = files.find((f) => f.field === 'file') ?? files[0];
  if (!file || file.data.length === 0) throw badRequest('No image was received.');
  if (file.data.length > MAX_UPLOAD_BYTES) throw new ApiError(413, 'too_large', 'That image is too large. Please use one under 4 MB.');
  const mime = sniffImage(file.data);
  if (!mime) throw badRequest('That file is not a supported image. Use JPG, PNG, GIF, WebP or BMP.');

  // Quotas stop a single account from using the image host as a free dump.
  await rateLimit(`upload-burst:${user.uid}`, 30, 60_000);
  await rateLimit(`upload-day:${user.uid}`, LIMITS.uploadsPerDay, 24 * 60 * 60_000);

  const key = process.env.FREEIMAGE_HOST_KEY;
  if (!key) throw new ApiError(500, 'server_misconfigured', 'Image uploads are not configured yet.');

  const form = new FormData();
  form.append('key', key);
  form.append('action', 'upload');
  form.append('format', 'json');
  form.append('source', new Blob([new Uint8Array(file.data)], { type: mime }), safeFilename(file.filename, mime));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);
  let result: HostResponse | null;
  try {
    const response = await fetch('https://freeimage.host/api/1/upload', { method: 'POST', body: form, signal: controller.signal });
    const text = await response.text();
    result = parseHostResponse(text);
  } catch {
    throw new ApiError(502, 'upload_failed', 'The image service did not respond. Check your connection and try again.');
  } finally {
    clearTimeout(timer);
  }

  const image = result?.image;
  const url = typeof image?.url === 'string' ? image.url : '';
  if (result?.status_txt !== 'OK' || !url || !isTrustedImageUrl(url)) {
    console.error('[upload] image host rejected the upload', result?.error ?? result?.status_txt);
    throw new ApiError(502, 'upload_failed', 'The image was rejected. Try a smaller image or a different format.');
  }

  const thumb = image?.thumb as { url?: unknown } | undefined;
  const body: UploadResponse = {
    url,
    viewerUrl: typeof image?.url_viewer === 'string' ? image.url_viewer : null,
    thumbUrl: typeof thumb?.url === 'string' ? thumb.url : null,
    width: typeof image?.width === 'number' ? image.width : null,
    height: typeof image?.height === 'number' ? image.height : null,
    size: typeof image?.size === 'number' ? image.size : file.data.length,
    filename: typeof image?.original_filename === 'string' ? image.original_filename : file.filename,
  };
  res.status(200).json(body);
});

interface HostResponse {
  status_txt?: string;
  image?: Record<string, unknown>;
  error?: { message?: string };
}

function parseHostResponse(text: string): HostResponse | null {
  if (!text) return null;
  try {
    return JSON.parse(text) as HostResponse;
  } catch {
    return null;
  }
}
