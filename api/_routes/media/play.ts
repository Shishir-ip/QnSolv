import { ApiError, requireMethod, withApi } from '../../_lib/http.js';
import { readProviders, resolvePlayback, toS3Config } from '../../_lib/storage.js';
import { presignUrl } from '../../_lib/s3.js';

/**
 * GET /api/media/play?u=<stored media URL> — redirects to a short-lived presigned GET
 * so PRIVATE buckets play without any public access. Media elements cannot send an
 * Authorization header, so this endpoint is unauthenticated: the object key itself is
 * an unguessable 24-char random id (same exposure as the old public-bucket URLs).
 */
export default withApi(async (req, res) => {
  requireMethod(req, 'GET');
  const raw = req.query?.u;
  const url = Array.isArray(raw) ? raw[0] : raw;
  if (!url) throw new ApiError(400, 'bad_request', 'Missing media URL.');

  const match = resolvePlayback(await readProviders(), url);
  if (!match) throw new ApiError(404, 'media_not_found', 'This media file is not available. Ask your admin to check the storage connection.');

  const signed = presignUrl(toS3Config(match.provider), 'GET', match.key, { expiresSec: 3600 });
  res.status(302).setHeader('Location', signed);
  res.end();
});
