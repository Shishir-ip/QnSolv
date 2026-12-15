import { useTheme } from '@/stores/themeStore';

const MARK = 'data-qnsolv-print';

/**
 * The app shell (sidebar, top bar, bottom navigation) is fixed chrome that would repeat on
 * every printed page, so it is hidden while a report is being printed.
 */
const PRINT_CSS = `@media print {
  html[${MARK}] #root > div > aside,
  html[${MARK}] #root > div > header,
  html[${MARK}] #root nav[aria-label="Primary"] { display: none !important; }
  html[${MARK}] #root main { max-width: none !important; padding: 0 !important; }
  html[${MARK}] div:has(> main) { padding-left: 0 !important; }
}`;

/**
 * Prints the page the user is on. Paper is always light, so the dark palette is switched off
 * for the duration of the print and restored as soon as the dialog closes.
 */
export function printReport(): void {
  const root = document.documentElement;
  const wasDark = root.classList.contains('dark');
  const style = document.createElement('style');
  style.textContent = PRINT_CSS;
  document.head.appendChild(style);
  root.setAttribute(MARK, '');
  root.classList.remove('dark');

  let restored = false;
  const restore = () => {
    if (restored) return;
    restored = true;
    root.removeAttribute(MARK);
    style.remove();
    if (wasDark && useTheme.getState().isDark) root.classList.add('dark');
    window.removeEventListener('afterprint', restore);
    window.removeEventListener('focus', onFocus);
  };
  const onFocus = () => window.setTimeout(restore, 300);

  window.addEventListener('afterprint', restore);
  // Safari returns from print() before the dialog closes and does not always fire afterprint.
  window.addEventListener('focus', onFocus);
  window.print();
  // Chrome and Firefox only return once the dialog has closed.
  if (document.hasFocus()) restore();
}
