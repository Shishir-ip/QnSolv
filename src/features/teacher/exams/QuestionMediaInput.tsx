import { useRef, useState } from 'react';
import { Music, Trash2, Upload, Video } from 'lucide-react';
import type { QuestionMedia } from '@shared/types';
import { LIMITS } from '@shared/constants';
import { MEDIA_CONTENT_TYPES } from '@shared/validation';
import type { MediaFinalizeResponse, MediaPrepareResponse } from '@shared/api-contract';
import { ApiError, apiPost } from '@/api/client';
import { Button, IconButton } from '@/components/ui/Button';
import { Progress } from '@/components/ui/Navigation';
import { describeError, toast } from '@/stores/toastStore';

const MAX_MEDIA_BYTES = LIMITS.maxMediaUploadBytes;
const MAX_MEDIA_MB = Math.round(MAX_MEDIA_BYTES / (1024 * 1024));

/** Direct browser → bucket PUT (presigned). XHR so we can report real upload progress. */
function putToBucket(uploadUrl: string, contentType: string, file: File, onProgress: (percent: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('PUT', uploadUrl);
    request.setRequestHeader('Content-Type', contentType);
    request.timeout = 30 * 60_000;
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    request.onerror = () => reject(new Error('Could not reach the file store. Check your connection and try again.'));
    request.ontimeout = () => reject(new Error('The upload took too long. Try a smaller clip.'));
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) {
        onProgress(100);
        resolve();
      } else if (request.status === 403) {
        reject(new Error('The upload link expired or was rejected. Try attaching the clip again.'));
      } else {
        reject(new Error(`The file store rejected the upload (HTTP ${request.status}). Please try again.`));
      }
    };
    request.send(file);
  });
}

interface QuestionMediaInputProps {
  value: QuestionMedia[];
  onChange: (media: QuestionMedia[]) => void;
  disabled?: boolean;
}

/** Audio / video attachments for any question type: prepare → presigned PUT → finalize. */
export function QuestionMediaInput({ value, onChange, disabled }: QuestionMediaInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [upload, setUpload] = useState<{ name: string; percent: number; phase: 'uploading' | 'verifying' } | null>(null);
  const [storageMessage, setStorageMessage] = useState<string | null>(null);
  const valueRef = useRef(value);
  valueRef.current = value;

  const attach = async (file: File) => {
    const kind = file.type.startsWith('audio/') ? 'audio' : file.type.startsWith('video/') ? 'video' : null;
    if (!kind) {
      toast.error('Unsupported file', 'Choose an audio or video file.');
      return;
    }
    // Some browsers report empty/odd MIME types; fall back to the extension.
    let contentType = file.type.toLowerCase();
    if (!(contentType in MEDIA_CONTENT_TYPES)) {
      const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
      const byExt: Record<string, string> = {
        mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg',
        webm: 'video/webm', aac: 'audio/aac', flac: 'audio/flac', mp4: 'video/mp4', m4v: 'video/mp4',
        ogv: 'video/ogg', mov: 'video/quicktime',
      };
      contentType = byExt[ext] ?? '';
    }
    const spec = MEDIA_CONTENT_TYPES[contentType];
    if (!spec || spec.kind !== kind) {
      toast.error('Unsupported format', 'Use MP3, M4A, WAV, OGG, AAC, FLAC, MP4, WebM or MOV.');
      return;
    }
    if (file.size > MAX_MEDIA_BYTES) {
      toast.error('Clip too large', `Audio and video clips must be ${MAX_MEDIA_MB} MB or smaller.`);
      return;
    }
    if (valueRef.current.length >= LIMITS.maxMediaPerQuestion) {
      toast.warning(`Only ${LIMITS.maxMediaPerQuestion} clips per question`, 'Remove a clip before adding another.');
      return;
    }
    setStorageMessage(null);
    setUpload({ name: file.name, percent: 0, phase: 'uploading' });
    try {
      const prepare = await apiPost<MediaPrepareResponse>('/api/media/prepare', {
        name: file.name.slice(0, 120),
        kind,
        contentType,
        sizeBytes: file.size,
      });
      await putToBucket(prepare.uploadUrl, prepare.contentType, file, (percent) =>
        setUpload({ name: file.name, percent, phase: 'uploading' }),
      );
      setUpload({ name: file.name, percent: 100, phase: 'verifying' });
      const clip = await apiPost<MediaFinalizeResponse>('/api/media/finalize', {
        key: prepare.key,
        name: file.name.slice(0, 120),
        kind,
      });
      onChange([...valueRef.current, clip].slice(0, LIMITS.maxMediaPerQuestion));
      toast.success('Clip attached', clip.name);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'storage_disabled') setStorageMessage(err.message);
      toast.error('Could not attach the clip', describeError(err));
    } finally {
      setUpload(null);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="block text-[13px] font-medium text-foreground">Audio / video (optional)</span>
        <span className="text-xs text-muted">Up to {LIMITS.maxMediaPerQuestion} clips · {MAX_MEDIA_MB} MB each</span>
      </div>

      {value.length > 0 && (
        <ul className="space-y-1.5">
          {value.map((clip, i) => (
            <li key={`${clip.url}-${i}`} className="flex items-center gap-2 rounded-lg border border-line bg-surface-2/40 px-3 py-2">
              {clip.kind === 'audio' ? <Music className="size-4 shrink-0 text-muted" aria-hidden /> : <Video className="size-4 shrink-0 text-muted" aria-hidden />}
              <span className="min-w-0 flex-1 truncate text-sm text-foreground">{clip.name}</span>
              <span className="text-xs text-muted capitalize">{clip.kind}</span>
              <IconButton
                variant="danger-ghost"
                size="icon-sm"
                aria-label={`Remove ${clip.name}`}
                disabled={disabled || !!upload}
                onClick={() => onChange(value.filter((_, x) => x !== i))}
              >
                <Trash2 aria-hidden />
              </IconButton>
            </li>
          ))}
        </ul>
      )}

      {upload && (
        <div className="space-y-1.5 rounded-lg border border-line bg-surface-2/40 px-3 py-2">
          <p className="truncate text-xs text-muted">
            {upload.phase === 'uploading' ? `Uploading ${upload.name}… ${upload.percent}%` : `Verifying ${upload.name}…`}
          </p>
          <Progress value={upload.percent} size="sm" label="Uploading clip" />
        </div>
      )}

      {storageMessage && <p className="text-xs font-medium text-warning">{storageMessage}</p>}

      <input
        ref={inputRef}
        type="file"
        accept="audio/*,video/*"
        className="hidden"
        aria-label="Choose audio or video file"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void attach(file);
        }}
      />
      <Button
        variant="secondary"
        size="sm"
        disabled={disabled || !!upload || value.length >= LIMITS.maxMediaPerQuestion}
        onClick={() => inputRef.current?.click()}
      >
        <Upload aria-hidden /> Add audio / video
      </Button>
    </div>
  );
}