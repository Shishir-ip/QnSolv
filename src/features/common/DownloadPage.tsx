import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Check, Download, Globe, MonitorSmartphone, RefreshCw, Smartphone, TriangleAlert } from 'lucide-react';
import type { LatestReleaseResponse } from '@shared/api-contract';
import { APP_NAME } from '@shared/constants';
import { APP_VERSION, GITHUB_URL, SITE_URL, isNative, isStandalone } from '@/platform';
import { fetchLatestRelease, useUpdate } from '@/lib/update';
import { openExternal } from '@/lib/share';
import { renderRich } from '@/lib/markdown';
import { qrMatrix } from '@/lib/qr';
import { useAsync } from '@/lib/hooks';
import { usePageMeta } from '@/lib/seo';
import { describeError, toast } from '@/stores/toastStore';
import { AndroidIcon, GithubIcon } from '@/components/brand/BrandIcons';
import { Logo } from '@/components/brand/Logo';
import { Badge } from '@/components/ui/Badge';
import { Button, buttonLinkClass } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Progress, Skeleton } from '@/components/ui/Navigation';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

/** Scannable QR for the website, drawn as one SVG path. */
function SiteQr({ className }: { className?: string }) {
  const matrix = useMemo(() => qrMatrix(SITE_URL), []);
  const path = useMemo(() => {
    const parts: string[] = [];
    matrix.forEach((row, y) => {
      row.forEach((dark, x) => {
        if (dark) parts.push(`M${x} ${y}h1v1h-1z`);
      });
    });
    return parts.join('');
  }, [matrix]);
  const dim = matrix.length;
  return (
    <svg viewBox={`0 0 ${dim} ${dim}`} width="100%" height="100%" role="img" aria-label={`QR code linking to ${SITE_URL}`} className={className}>
      <rect width={dim} height={dim} fill="#ffffff" />
      <path d={path} fill="#0a0a0a" />
    </svg>
  );
}

function ReleaseNotes({ notes }: { notes: string }) {
  const lines = notes.trim().split('\n').filter((line) => line.trim());
  if (lines.length === 0) return null;
  return (
    <div className="space-y-1.5 rounded-lg border border-line bg-surface-2/60 p-3.5">
      <p className="text-xs font-semibold tracking-wide text-muted uppercase">What’s new</p>
      <ul className="space-y-1 text-[13px] leading-5 text-foreground">
        {lines.slice(0, 12).map((line, index) => (
          <li key={index}>{renderRich(line.replace(/^[-*]\s+/, '• '))}</li>
        ))}
      </ul>
    </div>
  );
}

export function DownloadPage() {
  usePageMeta({
    title: 'Download QnSolv for Android — free exam app for teachers & students',
    description:
      'Get the QnSolv Android app (APK) or install the web app. Create, share and take timed exams with auto-grading, leaderboards and results — free, synced with qnsolv.vercel.app.',
    path: '/download',
  });
  const releaseState = useAsync<LatestReleaseResponse>(() => fetchLatestRelease(), []);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(isStandalone());

  const check = useUpdate((s) => s.check);
  const available = useUpdate((s) => s.available);
  const phase = useUpdate((s) => s.phase);
  const progress = useUpdate((s) => s.progress);
  const downloadAndInstall = useUpdate((s) => s.downloadAndInstall);

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setInstallPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  useEffect(() => {
    if (isNative) void check();
  }, [check]);

  const installPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      toast.success('Installing QnSolv', 'Look for it on your home screen.');
      setInstallPrompt(null);
    }
  };

  const updateInApp = async () => {
    try {
      await downloadAndInstall();
    } catch (err) {
      toast.error('Update failed', describeError(err));
    }
  };

  const release = releaseState.data;
  const apkReady = !!release?.apkUrl;

  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b border-line">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-4">
          <Link to="/" aria-label="QnSolv home" className="rounded-xs outline-none focus-visible:ring-2 focus-visible:ring-foreground">
            <Logo size="sm" />
          </Link>
          <Link to="/" className={buttonLinkClass('secondary', 'sm')}>
            <Globe aria-hidden /> Open web app
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-6 px-4 py-10">
        <div className="text-center">
          <h1 className="text-3xl font-semibold tracking-[-0.03em] text-foreground">Get {APP_NAME}</h1>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted">
            One account everywhere — take and mark exams in the browser, or install the app for a faster, full-screen experience.
          </p>
        </div>

        {isNative ? (
          <Card>
            <CardHeader>
              <div>
                <CardTitle>You already have the app</CardTitle>
                <CardDescription>Running v{APP_VERSION} on your device.</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {available && release ? (
                <>
                  <p className="text-sm text-foreground">
                    <span className="font-semibold">v{release.version} is ready.</span>{' '}
                    <span className="text-muted">Install it without leaving the app.</span>
                  </p>
                  {phase === 'downloading' && (
                    <div>
                      <Progress value={progress} label="Downloading update" />
                      <p className="mt-1 text-xs text-muted tabular" aria-live="polite">Downloading… {progress}%</p>
                    </div>
                  )}
                  {phase === 'installing' && <p className="text-xs text-muted">Opening the installer…</p>}
                  {phase === 'idle' && (
                    <Button onClick={() => void updateInApp()} disabled={!release.apkUrl}>
                      <Download aria-hidden /> Update to v{release.version}
                    </Button>
                  )}
                </>
              ) : (
                <p className="text-sm text-muted">You are up to date.</p>
              )}
              <Button variant="secondary" onClick={() => void check({ force: true })}>
                <RefreshCw aria-hidden /> Check for updates
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <Card className="flex flex-col">
              <CardHeader>
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <AndroidIcon /> Android app
                  </CardTitle>
                  <CardDescription>Direct APK download — no store account needed.</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col gap-3">
                {releaseState.loading && (
                  <>
                    <Skeleton className="h-5 w-32" />
                    <Skeleton className="h-10 w-full" />
                    <Skeleton className="h-16 w-full" />
                  </>
                )}
                {releaseState.error && !releaseState.loading && (
                  <div role="alert" className="space-y-2">
                    <p className="flex items-start gap-2 text-[13px] leading-5 text-danger">
                      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                      {releaseState.error}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button variant="secondary" size="sm" onClick={() => void releaseState.refresh()}>
                        <RefreshCw aria-hidden /> Try again
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => openExternal(`${GITHUB_URL}/releases`)}>
                        GitHub releases <ArrowUpRight aria-hidden />
                      </Button>
                    </div>
                  </div>
                )}
                {release && !releaseState.loading && (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="success" dot>v{release.version}</Badge>
                      {release.apkSize !== null && <span className="text-xs text-muted">{formatBytes(release.apkSize)}</span>}
                      <span className="text-xs text-muted-2">
                        {new Date(release.publishedAt).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' })}
                      </span>
                    </div>
                    {apkReady ? (
                      <Button onClick={() => openExternal(release.apkUrl!)}>
                        <Download aria-hidden /> Download APK
                      </Button>
                    ) : (
                      <p className="text-[13px] leading-5 text-muted">
                        This release has no APK attached. Check the release page for other downloads.
                      </p>
                    )}
                    <ReleaseNotes notes={release.notes} />
                    <button
                      type="button"
                      onClick={() => openExternal(release.pageUrl)}
                      className="mt-auto inline-flex items-center gap-1 self-start rounded-xs text-[13px] font-medium text-info underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-foreground"
                    >
                      Release page <ArrowUpRight className="size-3.5" aria-hidden />
                    </button>
                  </>
                )}
                <p className="text-xs leading-5 text-muted-2">
                  Android will ask to allow installs from your browser once. The APK is signed by the QnSolv developer.
                </p>
              </CardContent>
            </Card>

            <Card className="flex flex-col">
              <CardHeader>
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <MonitorSmartphone className="size-5" aria-hidden /> Web app
                  </CardTitle>
                  <CardDescription>Works in any modern browser — install it like an app.</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col items-start gap-3">
                {installed ? (
                  <Badge tone="success">
                    <Check className="size-3.5" aria-hidden /> Installed on this device
                  </Badge>
                ) : installPrompt ? (
                  <Button onClick={() => void installPwa()}>
                    <Smartphone aria-hidden /> Install QnSolv
                  </Button>
                ) : (
                  <p className="text-[13px] leading-5 text-muted">
                    Open QnSolv in Chrome or Edge and choose <span className="font-medium text-foreground">Install</span> from the menu.
                    On iPhone: Share → <span className="font-medium text-foreground">Add to Home Screen</span>.
                  </p>
                )}
                <Link to="/" className={buttonLinkClass('secondary', 'md')}>
                  <Globe aria-hidden /> Use it in the browser
                </Link>
                <div className="mt-auto flex w-full flex-col items-center gap-3 rounded-lg border border-line bg-surface-2/60 p-4">
                  <div className="w-44 rounded-xl bg-white p-3 sm:w-52">
                    <SiteQr className="block aspect-square" />
                  </div>
                  <p className="max-w-xs text-center text-xs leading-5 text-muted">
                    Scan with your phone camera to open <span className="font-medium text-foreground">{SITE_URL.replace(/^https?:\/\//, '')}</span> on the go.
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-muted-2">
          <span>Web build v{APP_VERSION}</span>
          <button
            type="button"
            onClick={() => openExternal(GITHUB_URL)}
            className="inline-flex items-center gap-1.5 rounded-xs font-medium text-muted underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-foreground"
          >
            <GithubIcon /> Source on GitHub
          </button>
        </div>
      </main>
    </div>
  );
}

export default DownloadPage;