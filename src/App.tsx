import { Component, useEffect, useState, type ErrorInfo, type ReactNode } from 'react';
import { BrowserRouter, useNavigate } from 'react-router-dom';
import { Startup } from '@/components/brand/Startup';
import { Toaster, ConfirmHost } from '@/components/ui/Feedback';
import { Lightbox } from '@/components/ui/Lightbox';
import { Button } from '@/components/ui/Button';
import { LogoMark } from '@/components/brand/Logo';
import { useAuth } from '@/stores/authStore';
import { watchConnectivity } from '@/stores/netStore';
import { firebaseConfigured } from '@/env';
import { isNative } from '@/platform';
import { watchDeepLinks } from '@/lib/deeplink';
import { watchNativeChrome } from '@/lib/nativeChrome';
import { registerPush, watchNativePush } from '@/lib/push';
import { useSessionBootstrap } from '@/features/shell/session';
import { UpdateBadge } from '@/features/common/UpdateBadge';
import { AppRoutes } from './router';

/** Catches render errors and offers a way back instead of a blank page. */
class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('QnSolv crashed', error, info);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="grid min-h-dvh place-items-center bg-background px-6 text-center">
        <div className="max-w-sm">
          <LogoMark size={48} className="mx-auto text-foreground" />
          <h1 className="mt-5 text-xl font-semibold tracking-[-0.02em] text-foreground">Something went wrong</h1>
          <p className="mt-2 text-sm leading-6 text-muted">
            QnSolv hit an unexpected error. Your work is saved on the server — reloading usually fixes it.
          </p>
          <Button className="mt-6" onClick={() => window.location.reload()}>
            Reload QnSolv
          </Button>
        </div>
      </div>
    );
  }
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <BootGate />
      </BrowserRouter>
    </ErrorBoundary>
  );
}

/** Boots Firebase listeners, the native splash and the start animation. */
function BootGate() {
  const init = useAuth((s) => s.init);
  const [introDone, setIntroDone] = useState(false);

  useEffect(() => {
    init();
    watchConnectivity();
    const stopChrome = watchNativeChrome();
    if (isNative) {
      // The native splash hands over to the web start animation once the first frame is painted.
      void import('@capacitor/splash-screen').then(({ SplashScreen }) =>
        requestAnimationFrame(() => SplashScreen.hide({ fadeOutDuration: 220 }).catch(() => {})),
      );
    }
    return stopChrome;
  }, [init]);

  useSessionBootstrap();

  if (!firebaseConfigured) return <ConfigErrorScreen />;

  const uid = useAuth((s) => s.user?.uid);
  const pushEnabled = useAuth((s) => s.record?.settings.pushNotifications ?? false);
  const navigate = useNavigate();

  useEffect(() => watchDeepLinks((path) => navigate(path)), [navigate]);

  useEffect(() => {
    if (!uid) return;
    return watchNativePush(uid);
  }, [uid]);

  useEffect(() => {
    if (!uid || !pushEnabled) return;
    void registerPush(uid);
  }, [uid, pushEnabled]);

  return (
    <>
      <AppRoutes />
      {!introDone && <Startup onDone={() => setIntroDone(true)} />}
      <UpdateBadge />
      <Toaster />
      <ConfirmHost />
      <Lightbox />
    </>
  );
}

function ConfigErrorScreen() {
  return (
    <div className="grid min-h-dvh place-items-center bg-background px-6 text-center">
      <div className="max-w-md">
        <LogoMark size={56} className="mx-auto text-foreground" />
        <h1 className="mt-5 text-xl font-semibold tracking-[-0.02em] text-foreground">QnSolv isn't configured yet</h1>
        <p className="mt-2 text-sm leading-6 text-muted">
          Firebase settings are missing. Copy <code className="rounded-xs bg-surface-3 px-1.5 py-0.5 font-mono text-xs">.env.example</code> to{' '}
          <code className="rounded-xs bg-surface-3 px-1.5 py-0.5 font-mono text-xs">.env</code>, add your Firebase web app settings and restart.
        </p>
      </div>
    </div>
  );
}
