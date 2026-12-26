import { isTrustedMediaUrl } from '@shared/validation';
import { apiUrl } from '@/platform';

/**
 * Bucket media plays through the API's signed-playback redirect (/api/media/play),
 * which 302s to a short-lived presigned GET — so private buckets work with no public
 * access. Non-bucket URLs pass through unchanged.
 */
export function mediaPlayUrl(url: string): string {
  return isTrustedMediaUrl(url) ? apiUrl(`/api/media/play?u=${encodeURIComponent(url)}`) : url;
}
