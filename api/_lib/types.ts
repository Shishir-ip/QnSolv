/**
 * Minimal, framework-free request/response contract shared by every API function.
 * It matches the shape Vercel's Node runtime provides, so the same handler runs in
 * production and in the local dev server (scripts/dev-api.ts).
 */

export interface RawBody {
  (encoding: 'base64'): Promise<string>;
}

export interface ApiRequest {
  method?: string;
  url?: string;
  headers: Record<string, string | string[] | undefined>;
  /** Parsed body for JSON requests (string when the platform did not parse it). */
  body?: unknown;
  query?: Record<string, string | string[] | undefined>;
  /** True when the platform delivered the body base64 encoded. */
  isBase64Encoded?: boolean;
  /** Readable stream for raw payloads (multipart uploads). */
  [Symbol.asyncIterator]?: () => AsyncIterableIterator<Buffer | string>;
}

export interface ApiResponse {
  status(code: number): ApiResponse;
  json(body: unknown): void;
  setHeader(name: string, value: string | string[]): void;
  end(body?: unknown): void;
}

export type ApiHandler = (req: ApiRequest, res: ApiResponse) => Promise<void> | void;
