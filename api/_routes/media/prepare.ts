import { authenticate, requireTeacher } from '../../_lib/auth.js';
import { ApiError, requireMethod, withApi } from '../../_lib/http.js';
import { parseBody } from '../../_lib/validate.js';
import { pickEnabledProvider, prepareUpload, publicUrlFor, STORAGE_DISABLED_MESSAGE } from '../../_lib/storage.js';
import { randomId } from '../../../shared/ids.js';
import { MEDIA_CONTENT_TYPES, mediaPrepareBody as schema } from '../../../shared/validation.js';
import type { MediaPrepareResponse } from '../../../shared/api-contract.js';

export { STORAGE_DISABLED_MESSAGE };

/**
 * POST /api/media/prepare — hands the teacher a presigned PUT so the clip uploads
 * straight from the browser to the bucket (large files never pass through our API).
 */
export default withApi(async (req, res) => {
  requireMethod(req, 'POST');
  requireTeacher(await authenticate(req));
  const { kind, contentType } = await parseBody(req, schema);

  const spec = MEDIA_CONTENT_TYPES[contentType];
  if (!spec || spec.kind !== kind) {
    throw new ApiError(400, 'media_type_mismatch', 'That file type does not match the selected kind (audio/video).');
  }

  const provider = await pickEnabledProvider();
  if (!provider) throw new ApiError(503, 'storage_disabled', STORAGE_DISABLED_MESSAGE);

  const key = `media/${randomId(24)}.${spec.ext}`;
  const body: MediaPrepareResponse = {
    uploadUrl: prepareUpload(provider, key, contentType),
    method: 'PUT',
    contentType,
    publicUrl: publicUrlFor(provider, key),
    key,
  };
  res.status(200).json(body);
});