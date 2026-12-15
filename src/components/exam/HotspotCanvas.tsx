import { useRef, type MouseEvent } from 'react';
import { motion } from 'motion/react';
import { cn } from '@/lib/cn';
import { useLightbox } from '../ui/Lightbox';

export interface HotspotCanvasProps {
  src: string;
  points: Array<{ x: number; y: number }>;
  /** Maximum number of markers. 0 makes the canvas view-only. */
  maxPoints: number;
  onChange?: (points: Array<{ x: number; y: number }>) => void;
  /** Accepted-zone radius to draw around each point, as a fraction of the image width. */
  radius?: number;
  className?: string;
  alt?: string;
}

/**
 * A picture students tap to place numbered markers. Coordinates are stored as
 * fractions of the image size, so the same answer looks right on every screen.
 */
export function HotspotCanvas({ src, points, maxPoints, onChange, radius, className, alt = 'Question image' }: HotspotCanvasProps) {
  const imageRef = useRef<HTMLImageElement>(null);
  const openLightbox = useLightbox((s) => s.open);
  const interactive = !!onChange && maxPoints > 0;

  const place = (event: MouseEvent<HTMLImageElement>) => {
    if (!interactive || !onChange) return;
    const rect = imageRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
    // Tapping an existing marker removes it instead of adding a new one.
    const hit = points.findIndex((p) => Math.hypot(p.x - x, p.y - y) < 0.04);
    if (hit >= 0) {
      onChange(points.filter((_, i) => i !== hit));
      return;
    }
    if (points.length >= maxPoints) return;
    onChange([...points, { x, y }]);
  };

  return (
    <div className={cn('relative inline-block max-w-full overflow-hidden rounded-lg border border-line bg-surface-2 select-none', interactive && 'cursor-crosshair', className)}>
      <img
        ref={imageRef}
        src={src}
        alt={alt}
        draggable={false}
        loading="lazy"
        onClick={interactive ? place : () => openLightbox([src])}
        onContextMenu={(e) => e.preventDefault()}
        className="block h-auto max-w-full"
      />
      {radius !== undefined &&
        points.map((p, i) => (
          <span
            key={`zone-${i}`}
            aria-hidden
            className="pointer-events-none absolute rounded-full border-2 border-success/70 bg-success/10"
            style={{
              width: `${radius * 200}%`,
              paddingTop: `${radius * 200}%`,
              left: `${p.x * 100}%`,
              top: `${p.y * 100}%`,
              transform: 'translate(-50%, -50%)',
            }}
          />
        ))}
      {points.map((p, i) => (
        <motion.span
          key={`${p.x.toFixed(4)}-${p.y.toFixed(4)}`}
          initial={{ scale: 0.3, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 520, damping: 20 }}
          style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
          className="pointer-events-none absolute grid size-7 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-ink bg-ink text-xs font-bold text-ink-foreground shadow-md"
        >
          {i + 1}
        </motion.span>
      ))}
      {interactive && (
        <span className="pointer-events-none absolute top-2 left-2 rounded-full bg-surface/90 px-2.5 py-1 text-xs font-medium text-muted backdrop-blur">
          {points.length} / {maxPoints} · tap the image
        </span>
      )}
    </div>
  );
}
