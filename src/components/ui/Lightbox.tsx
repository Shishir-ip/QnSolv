import { create } from 'zustand';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { IconButton } from './Button';

interface LightboxState {
  images: string[];
  index: number;
  open: (images: string[], index?: number) => void;
  close: () => void;
  move: (delta: number) => void;
}

export const useLightbox = create<LightboxState>((set, get) => ({
  images: [],
  index: 0,
  open: (images, index = 0) => set({ images, index }),
  close: () => set({ images: [], index: 0 }),
  move: (delta) => {
    const { images, index } = get();
    if (images.length === 0) return;
    set({ index: (index + delta + images.length) % images.length });
  },
}));

/** Full-screen image viewer with swipe / arrow navigation. Mount once. */
export function Lightbox() {
  const images = useLightbox((s) => s.images);
  const index = useLightbox((s) => s.index);
  const close = useLightbox((s) => s.close);
  const move = useLightbox((s) => s.move);
  const open = images.length > 0;
  const current = images[index];

  // Portaled to <body> so no ancestor stacking context (shell sidebar, page
  // transitions) can ever paint above the full-screen viewer.
  return createPortal(
    <AnimatePresence>
      {open && current && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Image viewer"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-[95] flex flex-col bg-black/92 backdrop-blur-sm"
        >
          <div className="flex items-center justify-between p-3 text-white safe-top">
            <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-medium tabular">
              {index + 1} / {images.length}
            </span>
            <IconButton aria-label="Close" onClick={close} className="text-white hover:bg-white/10">
              <X />
            </IconButton>
          </div>

          <motion.div
            key={current}
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-2 [touch-action:pinch-zoom]"
            onClick={close}
          >
            <motion.img
              src={current}
              alt={`Image ${index + 1}`}
              draggable={false}
              drag={images.length > 1 ? 'x' : false}
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.7}
              onDragEnd={(_, info) => {
                if (info.offset.x < -70) move(1);
                else if (info.offset.x > 70) move(-1);
              }}
              className="max-h-full max-w-full rounded-lg object-contain select-none"
            />
          </motion.div>

          <div className="flex items-center justify-center gap-6 p-4 pb-[max(env(safe-area-inset-bottom),16px)] safe-bottom">
            {images.length > 1 && (
              <>
                <IconButton aria-label="Previous image" onClick={() => move(-1)} className="rounded-full bg-white/10 text-white hover:bg-white/20">
                  <ChevronLeft />
                </IconButton>
                <IconButton aria-label="Next image" onClick={() => move(1)} className="rounded-full bg-white/10 text-white hover:bg-white/20">
                  <ChevronRight />
                </IconButton>
              </>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
