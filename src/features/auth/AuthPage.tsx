import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import { ArrowRight, Lock, Mail } from 'lucide-react';
import { authErrorMessage, validateEmail, validatePassword } from '@shared/account';
import { useAuth } from '@/stores/authStore';
import { Button } from '@/components/ui/Button';
import { Field, Input, PasswordInput } from '@/components/ui/Field';
import { Checkbox } from '@/components/ui/Controls';
import { Logo } from '@/components/brand/Logo';
import { homeFor } from '@/features/shell/nav';
import { signInWithEmail, signInWithGoogle, signUpWithEmail } from './service';
import { useDocumentTitle } from '@/lib/hooks';
import { cn } from '@/lib/cn';
import { APP_VERSION } from '@/platform';

export function GoogleMark({ className }: { className?: string }) {
  return (
    <svg className={cn('size-5', className)} viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23.5 12.3c0-.9-.1-1.5-.3-2.2H12v4.1h6.5c-.1 1.1-.8 2.7-2.4 3.8l3.7 2.9c2.3-2.1 3.7-5.2 3.7-8.6z" />
      <path fill="#34A853" d="M12 24c3.2 0 5.9-1.1 7.9-2.9l-3.7-2.9c-1 .7-2.4 1.2-4.2 1.2-3.1 0-5.8-2.1-6.8-5l-3.9 3C3.3 21.3 7.3 24 12 24z" />
      <path fill="#FBBC05" d="M5.2 14.4c-.2-.7-.4-1.5-.4-2.4s.1-1.7.4-2.4l-3.9-3C.5 8.2 0 10 0 12s.5 3.8 1.3 5.4l3.9-3z" />
      <path fill="#EA4335" d="M12 4.7c2.2 0 3.7 1 4.5 1.8l3.3-3.2C17.9 1.3 15.2 0 12 0 7.3 0 3.3 2.7 1.3 6.6l3.9 3c1-2.9 3.7-4.9 6.8-4.9z" />
    </svg>
  );
}

/** Two-column auth frame: brand panel on wide screens, form on the right. */
export function AuthLayout({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="grid min-h-dvh bg-background lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden border-r border-line bg-surface-2 lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-40 -left-40 size-[560px] rounded-full opacity-60"
          style={{ background: 'radial-gradient(circle, var(--surface-3) 0%, transparent 65%)' }}
        />
        <Logo className="relative" />
        <div className="relative max-w-md">
          <motion.h1
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className="text-[44px] leading-[1.05] font-semibold tracking-[-0.035em] text-foreground"
          >
            Questions,
            <br />
            solved.
          </motion.h1>
          <motion.p initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12, duration: 0.5 }} className="mt-4 text-[15px] leading-7 text-muted">
            Teachers build exams with every kind of question. Students answer them anywhere, on time.
            Marks, leaderboards and results — all in one quiet place.
          </motion.p>
          <motion.ul initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.25, duration: 0.5 }} className="mt-8 space-y-3 text-sm text-foreground">
            {['MCQs, written answers, passages and 13 question types', 'Timers, deadlines and password-protected links', 'Same exams on the web and the Android app'].map((line) => (
              <li key={line} className="flex items-center gap-3">
                <span className="size-1.5 rounded-full bg-foreground" aria-hidden />
                {line}
              </li>
            ))}
          </motion.ul>
        </div>
        <p className="relative text-xs text-muted">QnSolv {APP_VERSION}</p>
      </aside>
      <main className="flex flex-col px-5 py-8 sm:px-10 lg:justify-center lg:px-16 safe-top safe-bottom">
        <div className="mb-8 flex items-center justify-between lg:hidden">
          <Logo />
          <span className="text-xs text-muted-2">v{APP_VERSION}</span>
        </div>
        <div className="mx-auto w-full max-w-100">{children}</div>
        {footer && <p className="mx-auto mt-10 max-w-100 text-center text-xs text-muted">{footer}</p>}
      </main>
    </div>
  );
}

export type AuthMode = 'login' | 'signup';

/** Reads `?next=` so a shared exam link survives the sign-in step. */
export function useNextPath(): string | undefined {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const candidate = (location.state as { next?: string } | null)?.next ?? params.get('next') ?? undefined;
  // Only same-app relative paths are honoured.
  return candidate && candidate.startsWith('/') && !candidate.startsWith('//') ? candidate : undefined;
}

export function AuthPage({ mode }: { mode: AuthMode }) {
  useDocumentTitle(mode === 'login' ? 'Sign in' : 'Create account');
  const { status, record } = useAuth();
  const navigate = useNavigate();
  const next = useNextPath();
  const isLogin = mode === 'login';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [agree, setAgree] = useState(false);
  const [error, setError] = useState<{ text: string; key: number } | null>(null);
  const [busy, setBusy] = useState<'email' | 'google' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const destination = next ?? homeFor(record?.role ?? null);

  useEffect(() => {
    if (status === 'ready') navigate(destination, { replace: true });
    else if (status === 'needsOnboarding') navigate('/onboarding', { replace: true, state: { next } });
  }, [status, destination, navigate, next]);

  const fail = (text: string) => {
    setError({ text, key: Date.now() });
    setBusy(null);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const emailError = validateEmail(email);
    if (emailError) return fail(emailError);
    const passwordError = validatePassword(password);
    if (isLogin ? password.length === 0 : passwordError) return fail(isLogin ? 'Enter your password' : passwordError ?? 'Enter a password');
    if (!isLogin && password !== confirm) return fail('Passwords do not match');
    if (!isLogin && !agree) return fail('Please accept the terms to continue');
    setBusy('email');
    setError(null);
    try {
      if (isLogin) await signInWithEmail(email, password);
      else await signUpWithEmail(email, password);
      // The auth store's status effect performs the redirect.
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (!isLogin && code === 'auth/email-already-in-use') {
        setNotice('An account with this email already exists. Sign in instead.');
      }
      fail(authErrorMessage(code));
    }
  };

  const google = async () => {
    setBusy('google');
    setError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setBusy(null);
        return;
      }
      fail(
        authErrorMessage(
          (err as { code?: string })?.code,
          err instanceof Error && err.message ? err.message : 'Google sign-in did not complete. Please try again.',
        ),
      );
    }
  };

  return (
    <AuthLayout
      footer={
        <>
          {isLogin ? 'New to QnSolv? ' : 'Already have an account? '}
          <button
            type="button"
            className="font-semibold text-foreground underline-offset-4 hover:underline"
            onClick={() => navigate(isLogin ? '/signup' : '/login', { replace: true, state: next ? { next } : undefined })}
          >
            {isLogin ? 'Create an account' : 'Sign in'}
          </button>
        </>
      }
    >
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}>
        <h2 className="text-2xl leading-8 font-semibold tracking-[-0.025em] text-foreground">
          {isLogin ? 'Welcome back' : 'Create your account'}
        </h2>
        <p className="mt-1.5 text-sm text-muted">{isLogin ? 'Sign in to continue to QnSolv.' : 'Takes under a minute. No credit card, no fuss.'}</p>

        <Button variant="secondary" size="lg" loading={busy === 'google'} onClick={google} className="mt-7 w-full">
          <GoogleMark /> Continue with Google
        </Button>

        <div className="my-5 flex items-center gap-3 text-xs text-muted">
          <hr className="flex-1 border-t border-line" />
          or with email
          <hr className="flex-1 border-t border-line" />
        </div>

        {notice && (
          <p className="mb-4 rounded-lg border border-line bg-surface-2 px-3.5 py-2.5 text-[13px] leading-5 text-muted">
            {notice}{' '}
            <button type="button" className="font-semibold text-info underline-offset-4 hover:underline" onClick={() => navigate('/login', { replace: true })}>
              Sign in
            </button>
          </p>
        )}

        <form onSubmit={submit} className="space-y-4" noValidate>
          <Field label="Email" htmlFor="auth-email">
            <Input
              id="auth-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              icon={<Mail />}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@school.edu"
              disabled={!!busy}
              autoCapitalize="none"
              spellCheck={false}
            />
          </Field>
          <Field
            label="Password"
            htmlFor="auth-password"
            labelExtra={
              isLogin ? (
                <button type="button" className="text-xs font-medium text-info underline-offset-4 hover:underline" onClick={() => navigate('/forgot', { state: { email } })}>
                  Forgot password?
                </button>
              ) : undefined
            }
          >
            <PasswordInput
              id="auth-password"
              autoComplete={isLogin ? 'current-password' : 'new-password'}
              icon={<Lock />}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={isLogin ? 'Your password' : 'At least 8 characters'}
              disabled={!!busy}
            />
          </Field>
          {!isLogin && (
            <Field label="Confirm password" htmlFor="auth-confirm">
              <PasswordInput
                id="auth-confirm"
                autoComplete="new-password"
                icon={<Lock />}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder="Repeat your password"
                disabled={!!busy}
              />
            </Field>
          )}

          <AnimateErrorMessage error={error} />

          {!isLogin && (
            <Checkbox checked={agree} onChange={setAgree} disabled={!!busy} label="I agree to use QnSolv honestly and fairly" description="No cheating, no abuse, respect other users." />
          )}

          <Button type="submit" size="lg" loading={busy === 'email'} disabled={busy !== null && busy !== 'email'} className="w-full">
            {isLogin ? 'Sign in' : 'Create account'} <ArrowRight aria-hidden />
          </Button>

          <p className="text-center text-xs leading-5 text-muted">
            You'll stay signed in on this device until you sign out.
          </p>
        </form>
      </motion.div>
    </AuthLayout>
  );
}

function AnimateErrorMessage({ error }: { error: { text: string; key: number } | null }) {
  if (!error) return null;
  return (
    <motion.div
      key={error.key}
      role="alert"
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      className="animate-shake rounded-lg border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-[13px] leading-5 font-medium text-danger"
    >
      {error.text}
    </motion.div>
  );
}
