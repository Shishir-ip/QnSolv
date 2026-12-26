import { auth } from '../firebase';
import { APP_VERSION, apiUrl, platformName } from '../platform';
import { isAllowedImage } from '../lib/image';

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

  get isNetwork(): boolean {
    return this.status === 0;
  }
}

interface ApiOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  timeoutMs?: number;
  signal?: AbortSignal;
}

async function idToken(): Promise<string | null> {
  const user = auth.currentUser;
  if (!user) return null;
  try {
    return await user.getIdToken(false);
  } catch {
    return null;
  }
}

/** Standard error envelope produced by every serverless function. */
export interface ApiErrorBody {
  error: { code: string; message: string; requestId?: string; details?: unknown };
}

function abortError(): ApiError {
  return new ApiError(0, 'timeout', 'The request took too long. Check your connection and try again.');
}

function networkError(): ApiError {
  return new ApiError(0, 'network', 'Could not reach the server. Check your internet connection.');
}

/**
 * Calls the QnSolv API with the signed-in user's ID token.
 * Never throws a raw fetch error — failures are always `ApiError`.
 */
export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), options.timeoutMs ?? 20_000);
  const onOuterAbort = () => controller.abort();
  options.signal?.addEventListener('abort', onOuterAbort);

  try {
    const headers: Record<string, string> = {
      'X-Client-Version': APP_VERSION,
      'X-Client-Platform': platformName,
      Accept: 'application/json',
    };
    const token = await idToken();
    if (token) headers.Authorization = `Bearer ${token}`;

    let body: BodyInit | undefined;
    if (options.body instanceof FormData) {
      body = options.body;
    } else if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(options.body);
    }

    let response: Response;
    try {
      response = await fetch(apiUrl(path), {
        method: options.method ?? 'GET',
        headers,
        body,
        signal: controller.signal,
        credentials: 'omit',
      });
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') throw abortError();
      throw networkError();
    }

    const text = await response.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }

    if (!response.ok) {
      const envelope = data as ApiErrorBody | null;
      const message = envelope?.error?.message ?? (response.status === 401 ? 'Your session expired. Please sign in again.' : `Request failed (${response.status})`);
      throw new ApiError(response.status, envelope?.error?.code ?? `http_${response.status}`, message, envelope?.error?.details);
    }
    return data as T;
  } finally {
    window.clearTimeout(timer);
    options.signal?.removeEventListener('abort', onOuterAbort);
  }
}

export const apiGet = <T>(path: string, options: ApiOptions = {}) => api<T>(path, { ...options, method: 'GET' });
export const apiPost = <T>(path: string, body?: unknown, options: ApiOptions = {}) =>
  api<T>(path, { ...options, method: 'POST', body });

export type UploadPurpose = 'question' | 'cover' | 'answer';

export interface UploadResult {
  url: string;
  viewerUrl: string | null;
  thumbUrl: string | null;
  width: number | null;
  height: number | null;
  size: number;
  filename: string;
}

/**
 * Uploads an image through the server-side proxy. The image host's API key never
 * reaches the client. `onProgress` receives 0–100.
 */
export function uploadImage(file: File, purpose: UploadPurpose, onProgress?: (percent: number) => void): Promise<UploadResult> {
  return new Promise(async (resolve, reject) => {
    if (!isAllowedImage(file)) {
      reject(new ApiError(400, 'bad_request', 'Only JPG, PNG, GIF, WebP and BMP images are allowed'));
      return;
    }
    const token = await idToken();
    if (!token) {
      reject(new ApiError(401, 'unauthenticated', 'Please sign in again to upload images'));
      return;
    }
    const form = new FormData();
    form.append('purpose', purpose);
    form.append('file', file, file.name);

    const request = new XMLHttpRequest();
    request.open('POST', apiUrl('/api/upload'));
    request.setRequestHeader('Authorization', `Bearer ${token}`);
    request.setRequestHeader('X-Client-Version', APP_VERSION);
    request.responseType = 'text';
    request.timeout = 90_000;
    request.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    request.onerror = () => reject(networkError());
    request.ontimeout = () => reject(abortError());
    request.onabort = () => reject(new ApiError(0, 'cancelled', 'Upload cancelled'));
    request.onload = () => {
      let data: (UploadResult & ApiErrorBody) | null = null;
      try {
        data = request.responseText ? JSON.parse(request.responseText) : null;
      } catch {
        data = null;
      }
      if (request.status >= 200 && request.status < 300 && data?.url) {
        onProgress?.(100);
        resolve(data);
      } else {
        const message = (data as ApiErrorBody | null)?.error?.message ?? 'Upload failed. Please try again.';
        reject(new ApiError(request.status, (data as ApiErrorBody | null)?.error?.code ?? 'upload_failed', message));
      }
    };
    request.send(form);
  });
}
