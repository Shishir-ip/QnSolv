import { authenticate, requireTeacher } from '../../_lib/auth.js';
import { ApiError, withApi } from '../../_lib/http.js';
import { parseBody } from '../../_lib/validate.js';
import { deleteAiProvider, getAiProvider, maskAiProvider, normalizeBaseUrl, readAiProviders, writeAiProvider } from '../../_lib/ai.js';
import { aiProviderDeleteBody as deleteSchema, aiProviderUpdateBody as updateSchema } from '../../../shared/validation.js';
import type { AiProviderMutationResponse } from '../../../shared/api-contract.js';

/**
 * PATCH  /api/ai/provider — update name / baseUrl / apiKey / model (omitted fields keep their value).
 * DELETE /api/ai/provider — remove a provider and its stored key.
 */
export default withApi(async (req, res) => {
  const user = requireTeacher(await authenticate(req));
  const method = (req.method ?? 'GET').toUpperCase();

  if (method === 'PATCH') {
    const input = await parseBody(req, updateSchema);
    const existing = await getAiProvider(user.uid, input.id);
    await writeAiProvider(user.uid, {
      ...existing,
      name: input.name ?? existing.name,
      baseUrl: input.baseUrl !== undefined ? normalizeBaseUrl(input.baseUrl) : existing.baseUrl,
      apiKey: input.apiKey ?? existing.apiKey,
      model: input.model ?? existing.model,
      updatedAt: Date.now(),
    });
  } else if (method === 'DELETE') {
    const input = await parseBody(req, deleteSchema);
    await getAiProvider(user.uid, input.id);
    await deleteAiProvider(user.uid, input.id);
  } else {
    throw new ApiError(405, 'method_not_allowed', 'This endpoint only accepts PATCH or DELETE.');
  }

  const providers = await readAiProviders(user.uid);
  const body: AiProviderMutationResponse = { ok: true, providers: providers.map(maskAiProvider) };
  res.status(200).json(body);
});