import { authenticate, requireTeacher } from '../../_lib/auth.js';
import { ApiError, requireMethod, withApi } from '../../_lib/http.js';
import { parseBody } from '../../_lib/validate.js';
import { headObject, pickEnabledProvider, publicUrlFor, STORAGE_DISABLED_MESSAGE } from '../../_lib/storage.js';
import { LIMITS } from '../../../shared/constants.js';
import { isTrustedMediaUrl, mediaFinalizeBody as schema } from '../../../shared/validation.js';
import type { MediaFinalizeResponse } from '../../../shared/api-contract.js';

/** POST /api/media/finalize — verifies the object landed in the bucket and returns the playable URL. */
export default withApi(async (req, res) => {
  requireMethod(req, 'POST');
  requireTeacher(await authenticate(req));
  const { key, name, kind } = await parseBody(req, schema);

  const provider = await pickEnabledProvider();
  if (!provider) throw new ApiError(503, 'storage_disabled', STORAGE_DISABLED_MESSAGE);

  const { size, contentType } = await headObject(provider, key);
  if (size <= 0) throw new ApiError(400, 'media_empty', 'The uploaded file is empty. Upload the clip again.');
  if (size > LIMITS.maxMediaUploadBytes) {
    throw new ApiError(400, 'media_too_large', 'That clip is larger than the allowed upload size.');
  }
  const matchesKind = kind === 'audio' ? contentType.startsWith('audio/') : contentType.startsWith('video/');
  if (!matchesKind) {
    throw new ApiError(400, 'media_type_mismatch', 'The uploaded file is not the expected audio/video type. Upload it again.');
  }

  const url = publicUrlFor(provider, key);
  if (!isTrustedMediaUrl(url)) {
    throw new ApiError(500, 'storage_misconfigured', "File storage isn't set up correctly — ask your admin to check the playback base URL.");
  }

  const body: MediaFinalizeResponse = { kind, url, name: name.trim().slice(0, 120) };
  res.status(200).json(body);
});