/**
 * Client-side file downloads for reports. Everything is built in the browser —
 * no server round trip is needed for a CSV of data the teacher already has.
 */

type Cell = string | number | null | undefined;

/** Quotes a value so spreadsheets read it back exactly (quotes doubled, commas and newlines kept). */
function escapeCell(value: Cell): string {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Saves a text file through a temporary object URL and a clicked anchor. */
export function downloadText(filename: string, text: string, mime = 'text/plain;charset=utf-8'): void {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // Revoking at once can cancel the download in some browsers.
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function toCsv(rows: ReadonlyArray<ReadonlyArray<Cell>>): string {
  return rows.map((row) => row.map(escapeCell).join(',')).join('\r\n');
}

/** Downloads rows as a UTF-8 CSV. The BOM makes Excel detect the encoding. */
export function downloadCsv(filename: string, rows: ReadonlyArray<ReadonlyArray<Cell>>): void {
  downloadText(filename.toLowerCase().endsWith('.csv') ? filename : `${filename}.csv`, `\uFEFF${toCsv(rows)}`, 'text/csv;charset=utf-8');
}

/** File-system friendly version of a title: "Physics Midterm — 2026" → "physics-midterm-2026". */
export function fileSlug(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug || 'report';
}

/** Local date and time in a spreadsheet-friendly, unambiguous format: "2026-12-13 14:05". */
export function csvStamp(ms: number | null | undefined): string {
  if (!ms) return '';
  const date = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function todayStamp(ms = Date.now()): string {
  return csvStamp(ms).slice(0, 10);
}
