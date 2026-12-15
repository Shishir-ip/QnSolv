import { useRef, useState, type ClipboardEvent, type DragEvent, type ReactNode } from 'react';
import { Camera, ImagePlus, LoaderCircle, RefreshCw, Trash2 } from 'lucide-react';
import { Camera as NativeCamera, CameraResultType, CameraSource } from '@capacitor/camera';
import { cn } from '@/lib/cn';
import { isNative } from '@/platform';
import { uploadImage, ApiError, type UploadPurpose, type UploadResult } from '@/api/client';
import { fileWithSafeName, imageErrorMessage, prepareImage } from '@/lib/image';
import { toast } from '@/stores/toastStore';
import { useLightbox } from './Lightbox';
import { Progress } from './Navigation';

export type ImagePurpose = UploadPurpose;

/** Validates, downscales and uploads a picked file; resolves with the hosted URL. */
export async function uploadPickedImage(file: File, purpose: ImagePurpose, onProgress?: (pct: number) => void): Promise<UploadResult> {
  const problem = imageErrorMessage(file);
  if (problem) throw new ApiError(400, 'bad_request', problem);
  onProgress?.(2);
  const prepared = fileWithSafeName(await prepareImage(file), file.name.split('.').pop());
  onProgress?.(8);
  return uploadImage(prepared, purpose, onProgress);
}

async function blobFromUri(uri: string): Promise<File | null> {
  try {
    const response = await fetch(uri);
    const blob = await response.blob();
    return fileWithSafeName(blob, blob.type === 'image/png' ? 'png' : 'jpg');
  } catch {
    return null;
  }
}

async function pickFromNativeCamera(): Promise<File[]> {
  const photo = await NativeCamera.getPhoto({
    resultType: CameraResultType.Uri,
    source: CameraSource.Camera,
    quality: 88,
    width: 2048,
    saveToGallery: false,
    presentationStyle: 'fullscreen',
  });
  if (!photo.webPath) return [];
  const file = await blobFromUri(photo.webPath);
  return file ? [file] : [];
}

async function pickFromNativeGallery(limit: number): Promise<File[]> {
  const result = await NativeCamera.pickImages({ limit, quality: 88, width: 2048 });
  const files = await Promise.all(result.photos.map((p) => (p.webPath ? blobFromUri(p.webPath) : null)));
  return files.filter((f): f is File => !!f);
}

function pickFromWebInput(capture: boolean, multiple = false): Promise<File[]> {
  return new Promise((resolve) => {
    const el = document.createElement('input');
    el.type = 'file';
    el.accept = 'image/*';
    el.multiple = multiple && !capture;
    if (capture) el.setAttribute('capture', 'environment');
    const cleanup = () => {
      el.removeEventListener('change', onChange);
      el.removeEventListener('cancel', onCancel);
    };
    const onChange = () => {
      cleanup();
      resolve([...(el.files ?? [])]);
    };
    const onCancel = () => {
      cleanup();
      resolve([]);
    };
    el.addEventListener('change', onChange);
    el.addEventListener('cancel', onCancel);
    el.click();
  });
}

export type ImageSource = 'camera' | 'gallery';

/** Opens the camera or gallery on the current platform. Resolves with an empty array if cancelled. */
export async function pickImages(source: ImageSource, limit = 1): Promise<File[]> {
  try {
    if (isNative) return source === 'camera' ? await pickFromNativeCamera() : await pickFromNativeGallery(limit);
    return await pickFromWebInput(source === 'camera', limit > 1);
  } catch (err) {
    // The Capacitor camera rejects when the user cancels or denies the permission.
    if ((err as { message?: string })?.message === 'cancel') return [];
    toast.error('Could not open the camera', 'Please allow QnSolv to use your camera and try again.');
    return [];
  }
}

/** Uploads files one by one; a single failure doesn't cancel the rest. `onProgress(-1, 0)` marks the end. */
export async function uploadMany(
  files: File[],
  purpose: ImagePurpose,
  onEach: (url: string, index: number) => void,
  onProgress?: (index: number, pct: number) => void,
): Promise<{ failed: number }> {
  let failed = 0;
  for (let index = 0; index < files.length; index++) {
    onProgress?.(index, 0);
    try {
      const result = await uploadPickedImage(files[index]!, purpose, (pct) => onProgress?.(index, pct));
      onEach(result.url, index);
    } catch (err) {
      failed++;
      toast.error('Upload failed', err instanceof Error ? err.message : 'This image could not be uploaded');
    }
  }
  onProgress?.(-1, 0);
  return { failed };
}

/* ───────────── single image ───────────── */

export interface ImageUploaderProps {
  value: string | null;
  onChange: (url: string | null) => void;
  purpose?: ImagePurpose;
  label?: string;
  hint?: ReactNode;
  disabled?: boolean;
  invalid?: boolean;
  /** Square thumbnail tile instead of a wide drop zone. */
  compact?: boolean;
  className?: string;
  /** Hide the camera option (not every image should be a photo). */
  galleryOnly?: boolean;
}

export function ImageUploader({
  value,
  onChange,
  purpose = 'question',
  label = 'Image',
  hint,
  disabled,
  invalid,
  compact,
  className,
  galleryOnly = false,
}: ImageUploaderProps) {
  const [busy, setBusy] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const openLightbox = useLightbox((s) => s.open);
  const canUseCamera = !galleryOnly;

  const handleFiles = async (files: File[]) => {
    const file = files[0];
    if (!file || disabled) return;
    setBusy(0);
    try {
      const result = await uploadPickedImage(file, purpose, setBusy);
      onChange(result.url);
    } catch (err) {
      toast.error('Upload failed', err instanceof Error ? err.message : 'This image could not be uploaded');
    } finally {
      setBusy(null);
    }
  };

  const primaryPick = () => {
    // Phones open the camera straight away; desktops open the file picker.
    if (isNative && canUseCamera) void pickImages('camera').then(handleFiles);
    else void pickImages('gallery').then(handleFiles);
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    void handleFiles([...event.dataTransfer.files]);
  };

  const onPaste = (event: ClipboardEvent<HTMLDivElement>) => {
    const file = [...event.clipboardData.files].find((f) => f.type.startsWith('image/'));
    if (file) void handleFiles([file]);
  };

  if (value && busy === null) {
    return (
      <div className={cn('space-y-1.5', className)}>
        {label && <span className="block text-[13px] font-medium text-foreground">{label}</span>}
        <div
          className={cn(
            'group relative overflow-hidden rounded-lg border bg-surface-2',
            compact ? 'size-28' : 'flex aspect-[16/7] items-center justify-center',
            invalid && 'border-danger',
          )}
        >
          <button type="button" aria-label={`View ${label.toLowerCase()}`} onClick={() => openLightbox([value])} className="absolute inset-0 size-full">
            <img src={value} alt={label} className="size-full object-contain p-1" loading="lazy" />
          </button>
          {!disabled && (
            <div className="absolute inset-x-1 bottom-1 flex translate-y-1 justify-end gap-1 opacity-0 transition-[opacity,transform] duration-200 group-focus-within:translate-y-0 group-focus-within:opacity-100 group-hover:translate-y-0 group-hover:opacity-100 [@media(hover:none)]:translate-y-0 [@media(hover:none)]:opacity-100">
              <button
                type="button"
                aria-label="Replace image"
                onClick={primaryPick}
                className="grid size-8 place-items-center rounded-md bg-surface/95 text-foreground shadow-sm ring-1 ring-line transition-colors hover:bg-surface-2 [&_svg]:size-4"
              >
                <RefreshCw />
              </button>
              <button
                type="button"
                aria-label="Remove image"
                onClick={() => onChange(null)}
                className="grid size-8 place-items-center rounded-md bg-surface/95 text-danger shadow-sm ring-1 ring-line transition-colors hover:bg-danger-soft [&_svg]:size-4"
              >
                <Trash2 />
              </button>
            </div>
          )}
        </div>
        {hint && <p className="text-xs text-muted">{hint}</p>}
      </div>
    );
  }

  return (
    <div className={cn('space-y-1.5', className)}>
      {label && <span className="block text-[13px] font-medium text-foreground">{label}</span>}
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled || undefined}
        aria-label={`Add ${label.toLowerCase()}`}
        onClick={() => !disabled && primaryPick()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            if (!disabled) primaryPick();
          }
        }}
        onPaste={onPaste}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn(
          'relative flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed text-center outline-none transition-[border-color,background-color] duration-200',
          'focus-visible:ring-2 focus-visible:ring-foreground',
          compact ? 'size-28' : 'aspect-[16/7] w-full',
          dragging ? 'border-foreground bg-surface-2' : 'border-line-strong bg-surface-2/60 hover:border-foreground hover:bg-surface-2',
          invalid && 'border-danger',
          disabled && 'cursor-not-allowed opacity-55',
        )}
      >
        {busy !== null ? (
          <div className="flex w-full flex-col items-center gap-2 px-6">
            {busy >= 8 && busy < 100 ? (
              <>
                <Progress value={busy} className="max-w-48" label="Uploading" />
                <span className="text-xs font-medium text-muted tabular">Uploading {busy}%</span>
              </>
            ) : (
              <span className="flex items-center gap-1.5 text-[13px] font-medium text-muted">
                <LoaderCircle className="size-4 animate-spin" aria-hidden /> Preparing…
              </span>
            )}
          </div>
        ) : (
          <>
            <span className="grid size-10 place-items-center rounded-full bg-surface-3 text-foreground [&_svg]:size-[18px]">
              {isNative && canUseCamera ? <Camera /> : <ImagePlus />}
            </span>
            <span className="text-[13px] font-medium text-foreground">
              {isNative && canUseCamera ? 'Take a photo' : 'Choose an image'}
            </span>
            {!compact && <span className="text-xs text-muted">JPG, PNG, GIF, WebP{isNative ? '' : ' · drag & drop or paste'}</span>}
            {canUseCamera && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (isNative) void pickImages('gallery').then(handleFiles);
                  else void pickImages('camera').then(handleFiles);
                }}
                className="mt-1 rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-foreground transition-colors hover:bg-surface-2"
              >
                {isNative ? 'From gallery' : 'Use camera'}
              </button>
            )}
          </>
        )}
      </div>
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  );
}

/* ───────────── multiple images ───────────── */

export interface MultiImageUploaderProps {
  value: string[];
  onChange: (urls: string[]) => void;
  purpose: ImagePurpose;
  max?: number;
  label?: string;
  hint?: ReactNode;
  disabled?: boolean;
  className?: string;
  /** Which source the primary "+" tile opens on phones. */
  primary?: ImageSource;
}

/** Tile grid for question illustrations and photo answers. */
export function MultiImageUploader({
  value,
  onChange,
  purpose,
  max = 4,
  label,
  hint,
  disabled,
  className,
  primary = 'gallery',
}: MultiImageUploaderProps) {
  const [upload, setUpload] = useState<{ index: number; total: number; pct: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const openLightbox = useLightbox((s) => s.open);
  const full = value.length >= max;
  // Mirror the latest `value` so sequential uploads append to the current list
  // (and respect mid-upload removals) instead of a stale captured closure.
  const valueRef = useRef(value);
  valueRef.current = value;

  const add = (files: File[]) => {
    if (upload) return;
    const room = max - value.length;
    const accepted = files.slice(0, Math.max(0, Math.min(room, 3)));
    if (files.length > accepted.length) {
      if (room < 3) toast.warning(`Only ${max} images allowed`, 'Extra images were skipped.');
      else toast.warning('Up to 3 images at a time', 'The first 3 were uploaded — add the rest in another batch.');
    }
    if (accepted.length === 0) return;
    const total = accepted.length;
    setUpload({ index: 0, total, pct: 0 });
    void uploadMany(
      accepted,
      purpose,
      (url) => {
        const next = [...valueRef.current, url].slice(0, max);
        valueRef.current = next;
        onChange(next);
      },
      (index, pct) => setUpload(index === -1 ? null : { index, total, pct }),
    );
  };

  const openPicker = (source: ImageSource) => {
    if (upload) return;
    void pickImages(source, Math.min(3, max - value.length)).then(add);
  };

  const tile =
    'grid aspect-square cursor-pointer place-items-center rounded-md border border-dashed border-line-strong text-muted transition-colors hover:border-foreground hover:text-foreground disabled:opacity-50 [&_svg]:size-5';

  return (
    <div className={className}>
      {label && <span className="mb-1.5 block text-[13px] font-medium text-foreground">{label}</span>}
      <div
        className={cn(
          'grid grid-cols-4 gap-2 rounded-lg border border-dashed p-2 transition-colors sm:grid-cols-6',
          dragging ? 'border-foreground bg-surface-2' : 'border-line',
        )}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          add([...e.dataTransfer.files]);
        }}
      >
        {value.map((url, i) => (
          <div key={url} className="group relative aspect-square overflow-hidden rounded-md bg-surface-2">
            <button type="button" aria-label={`View image ${i + 1}`} onClick={() => openLightbox(value, i)} className="absolute inset-0">
              <img src={url} alt={`${label ?? 'Image'} ${i + 1}`} className="size-full object-cover" loading="lazy" />
            </button>
            {!disabled && (
              <button
                type="button"
                aria-label={`Remove image ${i + 1}`}
                onClick={() => onChange(value.filter((u) => u !== url))}
                className="absolute top-1 right-1 grid size-6 place-items-center rounded-full bg-surface/95 text-danger shadow-sm ring-1 ring-line transition-opacity [@media(hover:none)]:opacity-100 group-hover:opacity-100 md:opacity-0 [&_svg]:size-3.5"
              >
                <Trash2 />
              </button>
            )}
          </div>
        ))}
        {upload !== null && (
          <div className="grid aspect-square place-items-center rounded-md bg-surface-2">
            <LoaderCircle className="size-5 animate-spin text-muted" aria-label="Uploading" />
          </div>
        )}
        {!full && !disabled && (
          <>
            <button
              type="button"
              aria-label={`Add image from ${primary}`}
              onClick={() => openPicker(primary)}
              disabled={upload !== null}
              className={tile}
            >
              {primary === 'camera' ? <Camera /> : <ImagePlus />}
            </button>
            <button
              type="button"
              aria-label={`Add image from ${primary === 'camera' ? 'gallery' : 'camera'}`}
              onClick={() => openPicker(primary === 'camera' ? 'gallery' : 'camera')}
              disabled={upload !== null}
              className={cn(tile, !isNative && primary === 'gallery' && 'hidden')}
            >
              {primary === 'camera' ? <ImagePlus /> : <Camera />}
            </button>
          </>
        )}
      </div>
      {upload !== null && (
        <div className="mt-2 space-y-1">
          <Progress value={upload.pct} label="Uploading images" />
          <span aria-live="polite" className="block text-xs font-medium text-muted tabular">
            Uploading image {upload.index + 1} of {upload.total}… {Math.round(upload.pct)}%
          </span>
        </div>
      )}
      {hint && <p className="mt-1.5 text-xs text-muted">{hint}</p>}
    </div>
  );
}
