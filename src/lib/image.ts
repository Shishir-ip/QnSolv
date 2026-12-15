import { IMAGE_EXTENSIONS, IMAGE_TYPES, LIMITS } from '@shared/constants';

export function isAllowedImage(file: File | Blob): boolean {
  const name = 'name' in file && file.name ? file.name.toLowerCase() : '';
  const ext = name.includes('.') ? (name.split('.').pop() ?? '' ) : '';
  if (file.type) return IMAGE_TYPES.has(file.type) && (ext === '' || IMAGE_EXTENSIONS.has(ext));
  return IMAGE_EXTENSIONS.has(ext);
}

export function imageErrorMessage(file: File, maxBytes = LIMITS.maxImageUploadBytes): string | null {
  if (!isAllowedImage(file)) return 'Only JPG, PNG, GIF, WebP and BMP images are allowed';
  if (file.size > maxBytes) return `Image is too large (max ${Math.round(maxBytes / (1024 * 1024))} MB)`;
  if (file.size === 0) return 'This file is empty';
  return null;
}

type Decoded = ImageBitmap | HTMLImageElement;

async function decode(blob: Blob): Promise<Decoded | null> {
  if ('createImageBitmap' in window) {
    try {
      return await createImageBitmap(blob);
    } catch {
      // fall through to the <img> path (some WebViews reject WebP/BMP here)
    }
  }
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

/**
 * Downscales large photos before upload so exams load fast on mobile data.
 * Animated GIFs are passed through untouched.
 */
export async function prepareImage(blob: Blob, maxDimension = 2000, quality = 0.88): Promise<Blob> {
  if (blob.type === 'image/gif') return blob;
  const source = await decode(blob);
  if (!source) return blob;
  const width = 'width' in source ? source.width : 0;
  const height = 'height' in source ? source.height : 0;
  const scale = Math.min(1, maxDimension / Math.max(width, height) || 1);
  if (scale >= 1 && blob.size <= 1.2 * 1024 * 1024) {
    if ('close' in source) source.close();
    return blob;
  }
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return blob;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  if ('close' in source) source.close();
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (out) => (out ? resolve(out) : reject(new Error('Could not process the image'))),
      blob.type === 'image/png' && scale >= 1 ? 'image/png' : 'image/jpeg',
      quality,
    );
  });
}

export function fileWithSafeName(blob: Blob, fallbackExtension = 'jpg'): File {
  const name = 'name' in blob && (blob as File).name ? (blob as File).name.replace(/[^\w.\- ]+/g, '_').slice(-80) : '';
  const base = name || `qnsolv-${Date.now()}.${fallbackExtension}`;
  return new File([blob], base, { type: blob.type || 'image/jpeg', lastModified: Date.now() });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read file'));
    reader.readAsDataURL(blob);
  });
}
