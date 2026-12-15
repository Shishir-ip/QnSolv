import { ApiError, requireMethod, withApi } from '../../_lib/http.js';
import type { LatestReleaseResponse } from '../../../shared/api-contract.js';

const TTL_MS = 5 * 60_000;
let cache: { at: number; data: LatestReleaseResponse } | null = null;

interface GitHubRelease {
  tag_name: string;
  body?: string;
  published_at: string;
  html_url: string;
  assets: Array<{ name: string; browser_download_url: string; size: number }>;
}

/** GET /api/releases/latest — what the app's update check and the download page use. */
export default withApi(async (req, res) => {
  requireMethod(req, 'GET');
  if (cache && Date.now() - cache.at < TTL_MS) {
    res.status(200).json(cache.data);
    return;
  }

  const repo = process.env.GITHUB_REPO;
  if (!repo) throw new ApiError(503, 'not_configured', 'Releases are not configured.');

  try {
    const response = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'QnSolv',
        ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}),
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error(`GitHub responded ${response.status}`);
    const release = (await response.json()) as GitHubRelease;
    const apk = release.assets.find((asset) => asset.name.toLowerCase().endsWith('.apk'));

    const data: LatestReleaseResponse = {
      version: release.tag_name.replace(/^v/, ''),
      notes: (release.body ?? '').slice(0, 4000),
      publishedAt: Date.parse(release.published_at) || Date.now(),
      apkUrl: apk?.browser_download_url ?? null,
      apkSize: apk?.size ?? null,
      pageUrl: release.html_url,
    };
    cache = { at: Date.now(), data };
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.status(200).json(data);
  } catch (err) {
    console.error('[releases] lookup failed', err);
    if (cache) {
      res.status(200).json(cache.data);
      return;
    }
    throw new ApiError(502, 'release_lookup_failed', 'Could not check for updates right now.');
  }
});
