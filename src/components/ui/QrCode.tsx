import { useMemo } from 'react';
import { qrMatrix } from '@/lib/qr';
import { cn } from '@/lib/cn';

export interface QrCodeProps {
  value: string;
  /** Rendered width/height in px. A CSS class (e.g. `size-[min(80vw,60vh)]`) overrides it. */
  size?: number;
  className?: string;
}

/**
 * Dependency-free QR code (ECC M, quiet zone included in the matrix). Rendered as a single
 * SVG path with crispEdges so modules stay sharp at any scale. Black on white is intentional
 * and fixed — scanners need the contrast in dark mode too.
 */
export function QrCode({ value, size = 160, className }: QrCodeProps) {
  const matrix = useMemo(() => qrMatrix(value), [value]);
  const n = matrix.length;
  const path = useMemo(() => {
    let d = '';
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (matrix[r]![c]) d += `M${c} ${r}h1v1h-1z`;
      }
    }
    return d;
  }, [matrix, n]);

  return (
    <svg
      viewBox={`0 0 ${n} ${n}`}
      width={size}
      height={size}
      role="img"
      aria-label={`QR code linking to ${value}`}
      shapeRendering="crispEdges"
      className={cn('shrink-0', className)}
    >
      <rect width={n} height={n} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
