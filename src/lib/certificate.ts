/**
 * Pass certificates, drawn entirely on a canvas so they work offline and add
 * no dependencies. The design follows the app's monochrome brand: a framed
 * A4-landscape sheet with the QnSolv mark, the student's name in a serif face
 * and the exam details beneath.
 */

export interface CertificateData {
  studentName: string;
  examTitle: string;
  subject: string | null;
  teacherName: string | null;
  obtained: number;
  total: number;
  percent: number;
  passPercent: number;
  /** Completion date (submission time), ms epoch. */
  completedAt: number;
  /** Unique certificate reference — the submission id. */
  certificateId: string;
}

const W = 1600;
const H = 1131;

function drawMark(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // Ring (the Q)
  ctx.lineWidth = r * 0.24;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  // Tail
  ctx.beginPath();
  ctx.moveTo(cx + r * 0.72, cy + r * 0.72);
  ctx.lineTo(cx + r * 1.18, cy + r * 1.18);
  ctx.stroke();
  // Check inside
  ctx.lineWidth = r * 0.21;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.42, cy + r * 0.02);
  ctx.lineTo(cx - r * 0.1, cy + r * 0.34);
  ctx.lineTo(cx + r * 0.48, cy - r * 0.32);
  ctx.stroke();
  ctx.restore();
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, startPx: number, minPx: number, font: (px: number) => string): number {
  let px = startPx;
  while (px > minPx) {
    ctx.font = font(px);
    if (ctx.measureText(text).width <= maxWidth) break;
    px -= 2;
  }
  ctx.font = font(px);
  return px;
}

function marks(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');
}

/** Renders the certificate and returns a PNG data URL. */
export function renderCertificate(data: CertificateData): string {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available on this device.');

  const ink = '#111111';
  const muted = '#5c5c5c';
  const line = '#d9d9d9';

  // Sheet
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  // Double frame
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3;
  ctx.strokeRect(36, 36, W - 72, H - 72);
  ctx.strokeStyle = line;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(52, 52, W - 104, H - 104);

  // Corner accents
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3;
  const corner = 46;
  for (const [x, y, dx, dy] of [
    [36, 36, 1, 1],
    [W - 36, 36, -1, 1],
    [36, H - 36, 1, -1],
    [W - 36, H - 36, -1, -1],
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(x + dx * corner, y);
    ctx.lineTo(x, y);
    ctx.lineTo(x, y + dy * corner);
    ctx.stroke();
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  // Brand mark + wordmark
  drawMark(ctx, W / 2 - 96, 150, 30, ink);
  ctx.fillStyle = ink;
  ctx.font = '600 44px Georgia, "Times New Roman", serif';
  ctx.textAlign = 'left';
  ctx.fillText('QnSolv', W / 2 - 44, 166);
  ctx.textAlign = 'center';

  // Heading
  ctx.fillStyle = ink;
  ctx.font = '600 64px Georgia, "Times New Roman", serif';
  ctx.fillText('Certificate of Achievement', W / 2, 280);

  ctx.fillStyle = muted;
  ctx.font = '400 26px system-ui, Segoe UI, sans-serif';
  ctx.fillText('This certifies that', W / 2, 360);

  // Student name — the hero line
  ctx.fillStyle = ink;
  const namePx = fitText(ctx, data.studentName, W - 320, 88, 40, (px) => `600 ${px}px Georgia, "Times New Roman", serif`);
  ctx.fillText(data.studentName, W / 2, 470);
  // Underline flourish sized to the name
  const nameWidth = Math.min(ctx.measureText(data.studentName).width, W - 320);
  ctx.strokeStyle = line;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(W / 2 - nameWidth / 2 - 30, 470 + namePx * 0.28);
  ctx.lineTo(W / 2 + nameWidth / 2 + 30, 470 + namePx * 0.28);
  ctx.stroke();

  ctx.fillStyle = muted;
  ctx.font = '400 26px system-ui, Segoe UI, sans-serif';
  ctx.fillText('has successfully completed the examination', W / 2, 560);

  // Exam title
  ctx.fillStyle = ink;
  fitText(ctx, data.examTitle, W - 360, 52, 28, (px) => `600 ${px}px Georgia, "Times New Roman", serif`);
  ctx.fillText(data.examTitle, W / 2, 630);

  if (data.subject) {
    ctx.fillStyle = muted;
    ctx.font = '400 24px system-ui, Segoe UI, sans-serif';
    ctx.fillText(data.subject, W / 2, 672);
  }

  // Score panel
  const scoreText = `Score: ${marks(data.obtained)} / ${marks(data.total)}  (${Math.round(data.percent)}%)`;
  const passText = `Pass mark: ${data.passPercent}%`;
  ctx.fillStyle = ink;
  ctx.font = '600 32px system-ui, Segoe UI, sans-serif';
  ctx.fillText(scoreText, W / 2 - 170, 760);
  ctx.fillStyle = muted;
  ctx.font = '400 28px system-ui, Segoe UI, sans-serif';
  ctx.fillText(passText, W / 2 + 260, 760);

  // Divider
  ctx.strokeStyle = line;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(220, 810);
  ctx.lineTo(W - 220, 810);
  ctx.stroke();

  // Footer: date (left), issuer (right)
  const dateText = new Date(data.completedAt).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
  ctx.fillStyle = ink;
  ctx.font = '500 28px system-ui, Segoe UI, sans-serif';
  ctx.fillText(dateText, 360, 880);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(220, 900);
  ctx.lineTo(500, 900);
  ctx.stroke();
  ctx.fillStyle = muted;
  ctx.font = '400 22px system-ui, Segoe UI, sans-serif';
  ctx.fillText('Date of completion', 360, 934);

  const issuer = data.teacherName ?? 'QnSolv';
  fitText(ctx, issuer, 420, 28, 18, (px) => `500 ${px}px system-ui, Segoe UI, sans-serif`);
  ctx.fillStyle = ink;
  ctx.fillText(issuer, W - 360, 880);
  ctx.strokeStyle = ink;
  ctx.beginPath();
  ctx.moveTo(W - 500, 900);
  ctx.lineTo(W - 220, 900);
  ctx.stroke();
  ctx.fillStyle = muted;
  ctx.font = '400 22px system-ui, Segoe UI, sans-serif';
  ctx.fillText('Issued by', W - 360, 934);

  // Certificate reference
  ctx.fillStyle = muted;
  ctx.font = '400 20px system-ui, Segoe UI, sans-serif';
  ctx.fillText(`Certificate ID: ${data.certificateId}  ·  Issued via QnSolv — qnsolv.vercel.app`, W / 2, 1010);

  return canvas.toDataURL('image/png');
}

/** Triggers a PNG download of the certificate. */
export function downloadCertificate(data: CertificateData): void {
  const url = renderCertificate(data);
  const a = document.createElement('a');
  const slug = data.examTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'exam';
  a.href = url;
  a.download = `qnsolv-certificate-${slug}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}