import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Download, X } from 'lucide-react';
import { APP_VERSION, isNative } from '@/platform';
import { claimUpdateBadge, releaseUpdateBadge, useUpdate } from '@/lib/update';
import { describeError, toast } from '@/stores/toastStore';
import { useAuth } from '@/stores/authStore';
import { Button, IconButton } from '@/components/ui/Button';
import { Progress } from '@/components/ui/Navigation';

/**
 * Quiet "update available" banner. Mounted once by App and once by the shell — the first
 * instance claims ownership so only one banner ever renders. On Android it downloads the
 * APK in-app and opens the installer; on the web it points at /download.
 */
export function UpdateBadge() {
  const [owner, setOwner] = useState(false);
  const navigate = useNavigate();
  const release = useUpdate((s) => s.release);
  const available = useUpdate((s) => s.available);
  const dismissed = useUpdate((s) => s.dismissed);
  const phase = useUpdate((s) => s.phase);
  const progress = useUpdate((s) => s.progress);
  const check = useUpdate((s) => s.check);
  const dismiss = useUpdate((s) => s.dismiss);
  const downloadAndInstall = useUpdate((s) => s.downloadAndInstall);
  const reduceMotion = useAuth((s) => s.record?.settings.reduceMotion ?? false);

  useEffect(() => {
    if (!claimUpdateBadge()) return;
    setOwner(true);
    // Let the first paint settle before asking the network about releases.
    const timer = window.setTimeout(() => void check(), 4000);
    return () => {
      window.clearTimeout(timer);
      releaseUpdateBadge();
    };
  }, [check]);

  if (!owner || !available || dismissed || !release) return null;

  const busy = phase !== 'idle';

  const startUpdate = async () => {
    if (!isNative) {
      navigate('/download');
      return;
    }
    if (!release.apkUrl) {
      toast.error('No APK in this release', 'Open the download page to get the update another way.');
      navigate('/download');
      return;
    }
    try {
      await downloadAndInstall();
    } catch (err) {
      toast.error('Update failed', describeError(err));
    }
  };

  return (
    <AnimatePresence>
      <motion.div
        key={release.version}
        initial={reduceMotion ? false : { opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        exit={reduceMotion ? undefined : { opacity: 0, y: 16 }}
        transition={{ duration: 0.25, ease: 'easeOut' }}
        role="status"
        className="pointer-events-none fixed inset-x-3 bottom-40 z-50 mx-auto max-w-md rounded-xl border border-line bg-surface p-3.5 shadow-float lg:inset-x-auto lg:right-6 lg:bottom-24 lg:w-96"
      >
        <div className="flex items-start gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-ink text-ink-foreground [&_svg]:size-4">
            <Download aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-foreground">Update available · v{release.version}</p>
            <p className="mt-0.5 line-clamp-2 text-xs leading-5 text-muted">
              {release.notes.trim() || `A newer version of QnSolv is ready. You are on v${APP_VERSION}.`}
            </p>
            {phase === 'downloading' && (
              <div className="mt-2">
                <Progress value={progress} size="sm" label="Downloading update" />
                <p className="mt-1 text-xs text-muted tabular" aria-live="polite">
                  Downloading… {progress}%
                </p>
              </div>
            )}
            {phase === 'installing' && <p className="mt-2 text-xs text-muted">Opening the installer…</p>}
            {!busy && (
              <div className="mt-2.5 flex items-center gap-2">
                <Button size="sm" onClick={() => void startUpdate()} className="pointer-events-auto">
                  {isNative ? 'Update now' : 'Get the update'}
                </Button>
                <Button size="sm" variant="ghost" onClick={dismiss} className="pointer-events-auto text-muted">
                  Later
                </Button>
              </div>
            )}
          </div>
          {!busy && (
            <IconButton size="icon-sm" aria-label="Dismiss update notice" onClick={dismiss} className="pointer-events-auto shrink-0 text-muted hover:text-foreground">
              <X />
            </IconButton>
          )}
        </div>
      </motion.div>
    </AnimatePresence>
  );
}

export default UpdateBadge;
