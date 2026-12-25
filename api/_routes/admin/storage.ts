import { authenticate, requireAdmin } from '../../_lib/auth.js';
import { ApiError, notFound, withApi } from '../../_lib/http.js';
import { parseBody } from '../../_lib/validate.js';
import { logAdminAction } from '../../_lib/admin.js';
import {
  MAX_STORAGE_PROVIDERS,
  maskProvider,
  newProviderId,
  readProviders,
  resolveProvider,
  testProvider,
  writeProviders,
} from '../../_lib/storage.js';
import type { StorageProvider } from '../../_lib/storage.js';
import { storageActionBody as schema } from '../../../shared/validation.js';
import type { StorageActionResponse, StorageListResponse } from '../../../shared/api-contract.js';

/**
 * GET  /api/admin/storage — masked provider list (secret keys never leave the server).
 * POST /api/admin/storage — add / update / toggle / delete / test an S3-compatible bucket.
 */
export default withApi(async (req, res) => {
  const owner = requireAdmin(await authenticate(req));
  const method = (req.method ?? 'GET').toUpperCase();

  if (method === 'GET') {
    const providers = await readProviders();
    const body: StorageListResponse = { providers: providers.map(maskProvider), maxProviders: MAX_STORAGE_PROVIDERS };
    res.status(200).json(body);
    return;
  }
  if (method !== 'POST') throw new ApiError(405, 'method_not_allowed', 'This endpoint only accepts GET or POST.');

  const input = await parseBody(req, schema);
  let providers = await readProviders();
  const find = (id: string): StorageProvider => {
    const provider = providers.find((p) => p.id === id);
    if (!provider) throw notFound('That storage bucket no longer exists.');
    return provider;
  };

  if (input.action === 'add') {
    if (providers.length >= MAX_STORAGE_PROVIDERS) {
      throw new ApiError(400, 'storage_limit', `You can connect at most ${MAX_STORAGE_PROVIDERS} storage buckets. Remove one first.`);
    }
    const resolved = resolveProvider(input);
    const provider: StorageProvider = { ...resolved, id: newProviderId(), enabled: providers.length === 0, createdAt: Date.now() };
    await testProvider(provider);
    providers.push(provider);
    await writeProviders(providers);
    await logAdminAction(owner, 'storage-add', input.name, `Connected ${input.preset.toUpperCase()} bucket "${input.bucket}" for question audio/video`);
  } else if (input.action === 'update') {
    const provider = find(input.id);
    const merged = resolveProvider({
      name: input.name ?? provider.name,
      preset: input.preset ?? provider.preset,
      region: input.region ?? provider.region,
      bucket: input.bucket ?? provider.bucket,
      accessKeyId: input.accessKeyId ?? provider.accessKeyId,
      secretAccessKey: input.secretAccessKey ?? provider.secretAccessKey,
      endpoint: input.endpoint ?? provider.endpoint,
      publicBase: input.publicBase ?? provider.publicBase,
    });
    const credentialsChanged =
      merged.accessKeyId !== provider.accessKeyId ||
      merged.secretAccessKey !== provider.secretAccessKey ||
      merged.endpoint !== provider.endpoint ||
      merged.bucket !== provider.bucket ||
      merged.region !== provider.region;
    Object.assign(provider, merged);
    if (credentialsChanged) await testProvider(provider);
    await writeProviders(providers);
    await logAdminAction(owner, 'storage-update', provider.name, credentialsChanged ? 'Updated bucket credentials (connection re-tested)' : 'Renamed the storage bucket');
  } else if (input.action === 'toggle') {
    const provider = find(input.id);
    // Exclusive activation: enabling one bucket switches uploads to it.
    if (input.enabled) {
      for (const p of providers) p.enabled = p.id === provider.id;
    } else {
      provider.enabled = false;
    }
    await writeProviders(providers);
    await logAdminAction(owner, 'storage-toggle', provider.name, input.enabled ? 'Switched active storage to this bucket' : 'Disabled the storage bucket');
  } else if (input.action === 'test') {
    const provider = find(input.id);
    await testProvider(provider);
    await logAdminAction(owner, 'storage-test', provider.name, 'Ran a storage connection test (write/read/delete probe)');
  } else {
    const provider = find(input.id);
    providers = providers.filter((p) => p.id !== input.id);
    await writeProviders(providers);
    await logAdminAction(owner, 'storage-delete', provider.name, 'Removed the storage bucket (existing clips keep playing)');
  }

  const body: StorageActionResponse = { ok: true, providers: providers.map(maskProvider) };
  res.status(200).json(body);
});