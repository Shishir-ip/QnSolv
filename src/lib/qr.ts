/**
 * QR matrix backed by the battle-tested qrcode-generator library (ISO/IEC 18004,
 * ECC level M, automatic version 1–40). Returns a boolean matrix with a 4-module
 * quiet zone so callers can render it directly as crisp SVG modules.
 */
import qrcode from 'qrcode-generator';

export function qrMatrix(text: string): boolean[][] {
  const qr = qrcode(0, 'M');
  qr.addData(text, 'Byte');
  qr.make();
  const n = qr.getModuleCount();
  const quiet = 4;
  const out: boolean[][] = Array.from({ length: n + quiet * 2 }, () => Array<boolean>(n + quiet * 2).fill(false));
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) out[r + quiet]![c + quiet] = qr.isDark(r, c);
  }
  return out;
}
