import * as pdfjsLib from 'pdfjs-dist';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();

export const MAX_PDF_BYTES = 10 * 1024 * 1024;
export const MAX_PDF_TEXT = 60_000;

/** Extracts plain text from a PDF entirely in the browser; caps output at ~60k chars. */
export async function extractPdfText(file: File): Promise<string> {
  const data = await file.arrayBuffer();
  const task = pdfjsLib.getDocument({ data });
  let text = '';
  try {
    const doc = await task.promise;
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      text += content.items.map((item) => ('str' in item ? item.str : '')).join(' ') + '\n\n';
      if (text.length >= MAX_PDF_TEXT) break;
    }
  } finally {
    await task.destroy();
  }
  return text.slice(0, MAX_PDF_TEXT).trim();
}