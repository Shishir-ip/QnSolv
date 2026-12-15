import pkg from '../../../package.json' with { type: 'json' };
import { header, requireMethod, withApi } from '../_lib/http.js';
import type { ConfigResponse } from '../../shared/api-contract.js';

/** Public, unauthenticated app configuration. The service worker reads its Firebase setup from here. */
export default withApi(async (req, res) => {
  requireMethod(req, 'GET');
  const host = header(req, 'x-forwarded-host') ?? header(req, 'host') ?? '';
  const proto = header(req, 'x-forwarded-proto') ?? 'https';
  const body: ConfigResponse = {
    appName: 'QnSolv',
    version: pkg.version,
    appUrl: process.env.APP_URL || (host ? `${proto}://${host}` : ''),
    minSupportedVersion: process.env.MIN_SUPPORTED_VERSION || pkg.version,
    maintenance: process.env.MAINTENANCE === '1',
    githubRepo: process.env.GITHUB_REPO || '',
    // Public client identifiers only — the same values the web bundle already contains.
    firebase: {
      apiKey: process.env.VITE_FIREBASE_API_KEY || '',
      authDomain: process.env.VITE_FIREBASE_AUTH_DOMAIN || '',
      projectId: process.env.VITE_FIREBASE_PROJECT_ID || '',
      messagingSenderId: process.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
      appId: process.env.VITE_FIREBASE_APP_ID || '',
    },
  };
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.status(200).json(body);
});
