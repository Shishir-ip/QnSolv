import { useEffect } from 'react';
import { SITE_URL } from '@/platform';

interface PageMeta {
  /** Full document title (brand included). */
  title: string;
  description: string;
  /** Pathname, e.g. "/download". Defaults to "/". */
  path?: string;
}

function setMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

let fullGraphJson: string | null = null;

/** Structured data must describe content visible on the page: the FAQ/app graph
 *  belongs to the home page only. Other routes keep just brand + site name. */
function syncStructuredData(path: string) {
  const el = document.head.querySelector<HTMLScriptElement>('script[type="application/ld+json"]');
  if (!el) return;
  if (fullGraphJson === null) fullGraphJson = el.textContent ?? '';
  if (path === '/') {
    el.textContent = fullGraphJson;
    return;
  }
  try {
    const data = JSON.parse(fullGraphJson) as { '@graph'?: Array<Record<string, unknown>> };
    if (!Array.isArray(data['@graph'])) return;
    data['@graph'] = data['@graph'].filter((n) => n['@type'] === 'Organization' || n['@type'] === 'WebSite');
    el.textContent = JSON.stringify(data);
  } catch {
    // leave existing markup untouched if it cannot be parsed
  }
}

/** Keeps title, description, canonical and Open Graph tags in sync with the route. */
export function usePageMeta({ title, description, path = '/' }: PageMeta) {
  useEffect(() => {
    const url = `${SITE_URL}${path === '/' ? '/' : path}`;
    syncStructuredData(path);
    document.title = title;
    setMeta('name', 'description', description);
    setMeta('property', 'og:title', title);
    setMeta('property', 'og:description', description);
    setMeta('property', 'og:url', url);
    setMeta('name', 'twitter:title', title);
    setMeta('name', 'twitter:description', description);
    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = url;
  }, [title, description, path]);
}
