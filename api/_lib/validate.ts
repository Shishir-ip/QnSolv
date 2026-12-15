import type { z } from 'zod';
import { ApiError, readJson } from './http.js';
import type { ApiRequest } from './types.js';

/** Parses and validates a JSON body; the first problem becomes the error message. */
export async function parseBody<Schema extends z.ZodType>(req: ApiRequest, schema: Schema): Promise<z.output<Schema>> {
  const raw = await readJson(req);
  const result = schema.safeParse(raw ?? {});
  if (!result.success) {
    const issue = result.error.issues[0];
    const where = issue?.path.length ? `${issue.path.join('.')}: ` : '';
    throw new ApiError(400, 'bad_request', `${where}${issue?.message ?? 'Invalid request.'}`);
  }
  return result.data;
}
