import { authenticate, requireTeacher } from '../../_lib/auth.js';
import { ApiError, requireMethod, withApi } from '../../_lib/http.js';
import { parseBody } from '../../_lib/validate.js';
import { getAiProvider, normalizeBaseUrl, providerJson } from '../../_lib/ai.js';
import { aiModelsBody as schema } from '../../../shared/validation.js';
import type { AiModelsResponse } from '../../../shared/api-contract.js';

/**
 * POST /api/ai/models — lists the provider's models via GET {baseUrl}/models
 * (OpenAI shape {data:[{id}]}). The key stays on the server.
 */
export default withApi(async (req, res) => {
  requireMethod(req, 'POST');
  const user = requireTeacher(await authenticate(req));
  const { providerId } = await parseBody(req, schema);
  const provider = await getAiProvider(user.uid, providerId);

  const data = await providerJson(`${normalizeBaseUrl(provider.baseUrl)}/models`, provider.apiKey, 15_000);
  const rows = Array.isArray(data.data) ? data.data : [];
  const ids = rows
    .map((row) => (row && typeof row === 'object' && typeof (row as { id?: unknown }).id === 'string' ? ((row as { id: string }).id) : ''))
    .filter(Boolean);
  if (ids.length === 0) {
    throw new ApiError(502, 'ai_models', 'The provider returned no models. Check the base URL and API key, or type the model slug manually.');
  }
  const body: AiModelsResponse = { models: [...new Set(ids)].sort() };
  res.status(200).json(body);
});