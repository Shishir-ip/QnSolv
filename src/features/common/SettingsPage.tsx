import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Download, ExternalLink, LogOut, Monitor, Moon, RefreshCw, Smartphone, Sun, Trash2, TriangleAlert } from 'lucide-react';
import { FacebookIcon, GithubIcon, InstagramIcon } from '@/components/brand/BrandIcons';
import type { ThemePreference } from '@shared/types';
import type { DeleteAccountResponse } from '@shared/api-contract';
import { authErrorMessage } from '@shared/account';
import { apiPost, ApiError } from '@/api/client';
import { APP_VERSION, isNative, platformName } from '@/platform';
import { useAuth } from '@/stores/authStore';
import { useTheme } from '@/stores/themeStore';
import { describeError, toast } from '@/stores/toastStore';
import { confirm } from '@/stores/confirmStore';
import { useUpdate } from '@/lib/update';
import { setHapticsEnabled } from '@/lib/haptics';
import { registerPush, unregisterWebPush } from '@/lib/push';
import { hasPasswordProvider, reauthenticateWithPassword, signInWithGoogle } from '@/features/auth/service';
import { Button, buttonLinkClass } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Segmented, Switch } from '@/components/ui/Controls';
import { Field, PasswordInput } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Overlay';
import { Progress } from '@/components/ui/Navigation';
import { PageHeader } from '@/components/kit/PageHeader';
import { formatRelative } from '@/lib/format';
import { useDocumentTitle } from '@/lib/hooks';

const THEME_OPTIONS: Array<{ value: ThemePreference; label: string; icon: ReactNode }> = [
  { value: 'system', label: 'System', icon: <Monitor aria-hidden /> },
  { value: 'light', label: 'Light', icon: <Sun aria-hidden /> },
  { value: 'dark', label: 'Dark', icon: <Moon aria-hidden /> },
];

export function SettingsPage() {
  useDocumentTitle('Settings');
  const navigate = useNavigate();
  const uid = useAuth((s) => s.user?.uid);
  const user = useAuth((s) => s.user);
  const record = useAuth((s) => s.record);
  const patchSettings = useAuth((s) => s.patchSettings);
  const signOut = useAuth((s) => s.signOut);

  const theme = useTheme((s) => s.theme);
  const setTheme = useTheme((s) => s.setTheme);
  const reduceMotion = useTheme((s) => s.reduceMotion);
  const setReduceMotion = useTheme((s) => s.setReduceMotion);

  const release = useUpdate((s) => s.release);
  const available = useUpdate((s) => s.available);
  const checking = useUpdate((s) => s.checking);
  const updateError = useUpdate((s) => s.error);
  const checkedAt = useUpdate((s) => s.checkedAt);
  const phase = useUpdate((s) => s.phase);
  const progress = useUpdate((s) => s.progress);
  const check = useUpdate((s) => s.check);
  const downloadAndInstall = useUpdate((s) => s.downloadAndInstall);

  const [pushBusy, setPushBusy] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [reauthOpen, setReauthOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const settings = record?.settings;

  // The saved account settings win when this page opens, so every device agrees.
  useEffect(() => {
    if (!settings) return;
    setTheme(settings.theme);
    setReduceMotion(settings.reduceMotion);
    setHapticsEnabled(settings.haptics);
    // Runs once per signed-in account, not on every settings write.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]);

  useEffect(() => {
    // Only the Android app installs updates; the web is always the latest deployment.
    if (isNative) void check();
  }, [check]);

  if (!record || !settings) return null;

  const changeTheme = (next: ThemePreference) => {
    setTheme(next);
    patchSettings({ theme: next }).catch((err) => toast.error('Could not save your theme', describeError(err)));
  };

  const changeReduceMotion = (next: boolean) => {
    setReduceMotion(next);
    patchSettings({ reduceMotion: next }).catch((err) => toast.error('Could not save the setting', describeError(err)));
  };

  const changeHaptics = (next: boolean) => {
    setHapticsEnabled(next);
    patchSettings({ haptics: next }).catch((err) => toast.error('Could not save the setting', describeError(err)));
  };

  const changePush = async (next: boolean) => {
    setPushBusy(true);
    try {
      await patchSettings({ pushNotifications: next });
      if (next && uid) {
        const granted = await registerPush(uid);
        if (granted) toast.success('Notifications on', 'You will hear about new exams and marks.');
        else toast.warning('Permission not granted', 'Allow notifications in your browser or device settings, then try again.');
      } else if (!next && uid) {
        await unregisterWebPush(uid);
        toast.info('Notifications off');
      }
    } catch (err) {
      toast.error('Could not update notifications', describeError(err));
    } finally {
      setPushBusy(false);
    }
  };

  const doSignOut = async () => {
    setSigningOut(true);
    try {
      if (uid) await unregisterWebPush(uid).catch(() => {});
      await signOut();
      navigate('/login');
      toast.info('Signed out', 'See you next time.');
    } catch (err) {
      toast.error('Could not sign out', describeError(err));
    } finally {
      setSigningOut(false);
    }
  };

  const deleteAccount = async () => {
    const ok = await confirm({
      title: 'Delete your account?',
      description:
        'This permanently removes your profile, exams, attempts and results. There is no way back. Sign in again right before deleting if asked.',
      confirmLabel: 'Continue',
      destructive: true,
      typedConfirmation: 'DELETE',
      icon: Trash2,
    });
    if (!ok || !user) return;

    if (hasPasswordProvider(user)) {
      setPassword('');
      setPasswordError(null);
      setReauthOpen(true);
      return;
    }
    // Google-only accounts re-authenticate through the same provider.
    setDeleting(true);
    try {
      await signInWithGoogle();
      await finishDelete();
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      toast.error('Could not verify it is you', authErrorMessage((err as { code?: string })?.code, describeError(err)));
    } finally {
      setDeleting(false);
    }
  };

  const finishDelete = async () => {
    setDeleting(true);
    try {
      await apiPost<DeleteAccountResponse>('/api/account/delete', { confirm: 'DELETE' });
      await signOut().catch(() => {});
      toast.success('Account deleted', 'Everything tied to your account has been removed.');
      navigate('/');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'reauth_required') {
        toast.warning('Sign in again first', 'For your safety, deletion needs a very recent sign-in.');
      } else {
        toast.error('Could not delete your account', describeError(err));
      }
    } finally {
      setDeleting(false);
    }
  };

  const confirmReauth = async () => {
    if (!user || !record.email) return;
    if (!password) {
      setPasswordError('Enter your password');
      return;
    }
    setDeleting(true);
    try {
      await reauthenticateWithPassword(user, record.email, password);
      setReauthOpen(false);
      await finishDelete();
    } catch (err) {
      setPasswordError(authErrorMessage((err as { code?: string })?.code, 'That password did not match. Try again.'));
    } finally {
      setDeleting(false);
    }
  };

  const startUpdate = async () => {
    try {
      await downloadAndInstall();
    } catch (err) {
      toast.error('Update failed', describeError(err));
    }
  };

  return (
    <>
      <PageHeader title="Settings" description="Appearance, notifications, updates and your account." />

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Appearance</CardTitle>
            <CardDescription>Black on white, white on black — your choice.</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-foreground">Theme</p>
              <p className="mt-0.5 text-xs text-muted">System follows your device setting.</p>
            </div>
            <Segmented<ThemePreference> options={THEME_OPTIONS} value={theme} onChange={changeTheme} ariaLabel="Theme" />
          </div>
          <Switch
            checked={reduceMotion}
            onChange={changeReduceMotion}
            label="Reduce motion"
            description="Minimise animations across the app. Your device's reduced-motion setting is always respected."
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Notifications & feedback</CardTitle>
            <CardDescription>How QnSolv gets your attention.</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <Switch
            checked={settings.pushNotifications}
            onChange={(next) => void changePush(next)}
            disabled={pushBusy}
            label="Push notifications"
            description="New exams, marking results and reminders — even when the app is closed."
          />
          {isNative && (
            <Switch
              checked={settings.haptics}
              onChange={changeHaptics}
              label="Haptic feedback"
              description="Small vibrations for taps and selections."
            />
          )}
        </CardContent>
      </Card>

      {isNative && (
      <Card>
        <CardHeader>
          <div>
            <CardTitle>App updates</CardTitle>
            <CardDescription>
              You are on v{APP_VERSION} ({platformName}).
              {checkedAt !== null && ` Last checked ${formatRelative(checkedAt)}.`}
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {updateError && (
            <p role="alert" className="flex items-start gap-2 text-[13px] leading-5 text-danger">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {updateError}
            </p>
          )}
          {available && release ? (
            <>
              <p className="text-sm text-foreground">
                <span className="font-semibold">v{release.version} is available.</span>{' '}
                <span className="text-muted">{release.notes.trim().split('\n')[0] || 'A newer version is ready to install.'}</span>
              </p>
              {phase === 'downloading' && (
                <div>
                  <Progress value={progress} label="Downloading update" />
                  <p className="mt-1 text-xs text-muted tabular" aria-live="polite">Downloading… {progress}%</p>
                </div>
              )}
              {phase === 'installing' && <p className="text-xs text-muted">Opening the installer…</p>}
              {phase === 'idle' &&
                (isNative ? (
                  <Button onClick={() => void startUpdate()} disabled={!release.apkUrl}>
                    <Download aria-hidden /> Download & install
                  </Button>
                ) : (
                  <Link to="/download" className={buttonLinkClass('primary', 'md')}>
                    <Download aria-hidden /> Get the update
                  </Link>
                ))}
            </>
          ) : (
            !updateError && <p className="text-sm text-muted">{checking ? 'Checking for updates…' : 'You are up to date.'}</p>
          )}
          <Button variant="secondary" onClick={() => void check({ force: true })} loading={checking}>
            <RefreshCw aria-hidden /> Check for updates
          </Button>
        </CardContent>
      </Card>
      )}

      <Card>
        <CardHeader>
          <div>
            <CardTitle>About & links</CardTitle>
            <CardDescription>
              QnSolv v{APP_VERSION} ({platformName}) — questions, solved.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <nav aria-label="About and links" className="divide-y divide-line">
            {!isNative && (
              <Link to="/download" className="flex items-center gap-3 px-5 py-3.5 text-sm font-medium text-foreground transition-colors hover:bg-surface-2/60">
                <Smartphone className="size-4 shrink-0 text-muted" aria-hidden />
                <span className="min-w-0 flex-1">
                  Get the Android app
                  <span className="block text-xs font-normal text-muted">Download the APK and install it on your phone.</span>
                </span>
                <ExternalLink className="size-3.5 shrink-0 text-muted" aria-hidden />
              </Link>
            )}
            <a href="https://github.com/Shishir-ip/QnSolv" target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 px-5 py-3.5 text-sm font-medium text-foreground transition-colors hover:bg-surface-2/60">
              <GithubIcon className="size-4 shrink-0 text-muted" aria-hidden />
              <span className="min-w-0 flex-1">
                Project repository
                <span className="block text-xs font-normal text-muted">Source code, releases and changelogs on GitHub.</span>
              </span>
              <ExternalLink className="size-3.5 shrink-0 text-muted" aria-hidden />
            </a>
            <a href="https://github.com/Shishir-ip" target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 px-5 py-3.5 text-sm font-medium text-foreground transition-colors hover:bg-surface-2/60">
              <GithubIcon className="size-4 shrink-0 text-muted" aria-hidden />
              <span className="min-w-0 flex-1">
                Developer — Shishir
                <span className="block text-xs font-normal text-muted">github.com/Shishir-ip</span>
              </span>
              <ExternalLink className="size-3.5 shrink-0 text-muted" aria-hidden />
            </a>
            <a href="https://www.instagram.com/shiishiirr_" target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 px-5 py-3.5 text-sm font-medium text-foreground transition-colors hover:bg-surface-2/60">
              <InstagramIcon className="size-4 shrink-0 text-muted" aria-hidden />
              <span className="min-w-0 flex-1">
                Instagram
                <span className="block text-xs font-normal text-muted">@shiishiirr_ — say hello.</span>
              </span>
              <ExternalLink className="size-3.5 shrink-0 text-muted" aria-hidden />
            </a>
            <a href="https://www.facebook.com/imshishr" target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 px-5 py-3.5 text-sm font-medium text-foreground transition-colors hover:bg-surface-2/60">
              <FacebookIcon className="size-4 shrink-0 text-muted" aria-hidden />
              <span className="min-w-0 flex-1">
                Facebook
                <span className="block text-xs font-normal text-muted">facebook.com/imshishr</span>
              </span>
              <ExternalLink className="size-3.5 shrink-0 text-muted" aria-hidden />
            </a>
          </nav>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Account</CardTitle>
            <CardDescription>{record.email ?? `Signed in with ${record.provider}`}</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/profile" className={buttonLinkClass('secondary', 'md')}>
              Edit profile
            </Link>
            <Button variant="secondary" onClick={() => void doSignOut()} loading={signingOut}>
              <LogOut aria-hidden /> Sign out
            </Button>
          </div>
          <div className="rounded-lg border border-danger/30 bg-danger-soft/40 p-4">
            <p className="text-sm font-semibold text-danger">Danger zone</p>
            <p className="mt-1 text-[13px] leading-5 text-muted">
              Deleting your account removes your profile, every exam you created and every attempt you made. This cannot be undone.
            </p>
            <Button variant="danger" className="mt-3" onClick={() => void deleteAccount()} loading={deleting && !reauthOpen}>
              <Trash2 aria-hidden /> Delete account
            </Button>
          </div>
        </CardContent>
      </Card>

      <Modal
        open={reauthOpen}
        onClose={() => !deleting && setReauthOpen(false)}
        title="Confirm it is you"
        description="Enter your password to permanently delete this account."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setReauthOpen(false)} disabled={deleting}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => void confirmReauth()} loading={deleting}>
              Delete forever
            </Button>
          </>
        }
      >
        <Field label="Password" error={passwordError} htmlFor="delete-password">
          <PasswordInput
            id="delete-password"
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              setPasswordError(null);
            }}
            autoComplete="current-password"
            invalid={!!passwordError}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void confirmReauth();
            }}
          />
        </Field>
      </Modal>
    </>
  );
}

export default SettingsPage;