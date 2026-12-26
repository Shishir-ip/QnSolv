import { authenticate, requireTeacher } from '../../_lib/auth.js';
import { ApiError, withApi } from '../../_lib/http.js';
import { parseBody } from '../../_lib/validate.js';
import { maskAiProvider, normalizeBaseUrl, readAiProviders, writeAiProvider, type StoredAiProvider } from '../../_lib/ai.js';
import { randomId } from '../../../shared/ids.js';
import { aiProviderCreateBody as createSchema } from '../../../shared/validation.js';
import type { AiProviderMutationResponse, AiProvidersResponse } from '../../../shared/api-contract.js';

/**
 * GET  /api/ai/providers — the teacher's providers with masked keys.
 * POST /api/ai/providers — connect a new OpenAI-compatible provider.
 */
export default withApi(async (req, res) => {
  const user = requireTeacher(await authenticate(req));
  const method = (req.method ?? 'GET').toUpperCase();

  if (method === 'GET') {
    const providers = await readAiProviders(user.uid);
    const body: AiProvidersResponse = { providers: providers.map(maskAiProvider) };
    res.status(200).json(body);
    return;
  }
  if (method !== 'POST') throw new ApiError(405, 'method_not_allowed', 'This endpoint only accepts GET or POST.');

  const input = await parseBody(req, createSchema);
  const now = Date.now();
  const provider: StoredAiProvider = {
    id: randomId(12),
    name: input.name,
    baseUrl: normalizeBaseUrl(input.baseUrl),
    apiKey: input.apiKey,
    model: input.model,
    createdAt: now,
    updatedAt: now,
  };
  await writeAiProvider(user.uid, provider);
  const providers = await readAiProviders(user.uid);
  const body: AiProviderMutationResponse = { ok: true, providers: providers.map(maskAiProvider) };
  res.status(200).json(body);
});