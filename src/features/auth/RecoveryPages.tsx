import { useEffect, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import { ArrowLeft, CheckCircle2, KeyRound, Mail } from 'lucide-react';
import { authErrorMessage, validateEmail, validatePassword } from '@shared/account';
import { useAuth } from '@/stores/authStore';
import { Button } from '@/components/ui/Button';
import { Field, Input, PasswordInput } from '@/components/ui/Field';
import { useDocumentTitle } from '@/lib/hooks';
import { AuthLayout } from './AuthPage';
import { completePasswordReset, confirmEmailVerification, requestPasswordReset, validateResetCode } from './service';

export function SuccessMark() {
  return (
    <motion.span
      initial={{ scale: 0.4, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ type: 'spring', stiffness: 320, damping: 18, delay: 0.1 }}
      className="mx-auto grid size-16 place-items-center rounded-full bg-success-soft text-success"
    >
      <CheckCircle2 className="size-8" aria-hidden />
    </motion.span>
  );
}

export function ForgotPage() {
  useDocumentTitle('Reset password');
  const location = useLocation();
  const navigate = useNavigate();
  const [email, setEmail] = useState((location.state as { email?: string } | null)?.email ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const invalid = validateEmail(email);
    if (invalid) return setError(invalid);
    setBusy(true);
    setError(null);
    try {
      await requestPasswordReset(email);
      setSent(true);
    } catch (err) {
      setError(authErrorMessage((err as { code?: string })?.code));
      setBusy(false);
    }
  };

  return (
    <AuthLayout>
      {sent ? (
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="text-center">
          <SuccessMark />
          <h2 className="mt-5 text-2xl font-semibold tracking-[-0.025em] text-foreground">Check your inbox</h2>
          <p className="mx-auto mt-2 max-w-xs text-sm leading-6 text-muted">
            If an account exists for <span className="font-medium text-foreground">{email}</span>, a reset link is on its way. The link expires in 1 hour.
          </p>
          <div className="mt-7 space-y-3">
            <Button size="lg" className="w-full" onClick={() => navigate('/login', { replace: true })}>
              Back to sign in
            </Button>
            <Button variant="ghost" className="w-full" loading={busy} onClick={() => void submit(new Event('submit') as unknown as FormEvent)}>
              Resend email
            </Button>
          </div>
        </motion.div>
      ) : (
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
          <button type="button" onClick={() => navigate('/login', { replace: true })} className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-muted transition-colors hover:text-foreground">
            <ArrowLeft className="size-4" aria-hidden /> Back
          </button>
          <span className="grid size-12 place-items-center rounded-xl bg-surface-2 text-foreground">
            <KeyRound className="size-5" aria-hidden />
          </span>
          <h2 className="mt-5 text-2xl font-semibold tracking-[-0.025em] text-foreground">Forgot your password?</h2>
          <p className="mt-1.5 text-sm leading-6 text-muted">Enter your email and we'll send you a link to set a new one.</p>

          <form onSubmit={submit} className="mt-7 space-y-4" noValidate>
            <Field label="Email" htmlFor="forgot-email" error={error ?? undefined}>
              <Input id="forgot-email" type="email" inputMode="email" autoComplete="email" icon={<Mail />} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@school.edu" autoCapitalize="none" spellCheck={false} disabled={busy} invalid={!!error} autoFocus />
            </Field>
            <Button type="submit" size="lg" loading={busy} className="w-full">
              Send reset link
            </Button>
          </form>
        </motion.div>
      )}
    </AuthLayout>
  );
}

/** Handles the links Firebase emails out: password resets and address verification. */
export function ResetPage() {
  useDocumentTitle('Reset password');
  const params = new URLSearchParams(useLocation().search);
  const mode = params.get('mode');
  const code = params.get('oobCode') ?? '';
  const navigate = useNavigate();
  const { user, record, markEmailVerified } = useAuth();

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [done, setDone] = useState<'reset' | 'verified' | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!code) return;
    (async () => {
      try {
        if (mode === 'resetPassword') {
          setEmail(await validateResetCode(code));
        } else if (mode === 'verifyEmail') {
          await confirmEmailVerification(code);
          if (!cancelled) {
            setDone('verified');
            if (user) {
              await user.reload();
              if (user.emailVerified && record) markEmailVerified();
            }
          }
        } else {
          setError('This link is not valid. Request a new one from the app.');
        }
      } catch (err) {
        if (!cancelled) setError(authErrorMessage((err as { code?: string })?.code, 'This link is invalid or has expired.'));
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, mode]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const invalid = validatePassword(password) ?? (password !== confirm ? 'Passwords do not match' : null);
    if (invalid) return setError(invalid);
    setBusy(true);
    setError(null);
    try {
      await completePasswordReset(code, password);
      setDone('reset');
    } catch (err) {
      setError(authErrorMessage((err as { code?: string })?.code));
      setBusy(false);
    }
  };

  return (
    <AuthLayout>
      {done === 'verified' ? (
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="text-center">
          <SuccessMark />
          <h2 className="mt-5 text-2xl font-semibold tracking-[-0.025em] text-foreground">Email verified</h2>
          <p className="mt-2 text-sm text-muted">Thanks for confirming your address. You're all set.</p>
          <Button size="lg" className="mt-7 w-full" onClick={() => navigate(record ? '/profile' : '/login', { replace: true })}>
            Continue
          </Button>
        </motion.div>
      ) : done === 'reset' ? (
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="text-center">
          <SuccessMark />
          <h2 className="mt-5 text-2xl font-semibold tracking-[-0.025em] text-foreground">Password updated</h2>
          <p className="mt-2 text-sm text-muted">Use your new password next time you sign in.</p>
          <Button size="lg" className="mt-7 w-full" onClick={() => navigate('/login', { replace: true })}>
            Sign in
          </Button>
        </motion.div>
      ) : mode === 'resetPassword' && email !== null ? (
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
          <span className="grid size-12 place-items-center rounded-xl bg-surface-2 text-foreground">
            <KeyRound className="size-5" aria-hidden />
          </span>
          <h2 className="mt-5 text-2xl font-semibold tracking-[-0.025em] text-foreground">Choose a new password</h2>
          <p className="mt-1.5 text-sm text-muted">For <span className="font-medium text-foreground">{email}</span></p>
          <form onSubmit={submit} className="mt-7 space-y-4" noValidate>
            <Field label="New password" htmlFor="reset-password" error={error ?? undefined}>
              <PasswordInput id="reset-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" disabled={busy} invalid={!!error} autoFocus />
            </Field>
            <Field label="Confirm new password" htmlFor="reset-confirm">
              <PasswordInput id="reset-confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Repeat the password" disabled={busy} />
            </Field>
            <Button type="submit" size="lg" loading={busy} className="w-full">
              Update password
            </Button>
          </form>
        </motion.div>
      ) : (
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="text-center">
          <span className="mx-auto grid size-16 place-items-center rounded-full bg-danger-soft text-danger">
            <KeyRound className="size-7" aria-hidden />
          </span>
          <h2 className="mt-5 text-2xl font-semibold tracking-[-0.025em] text-foreground">Link not valid</h2>
          <p className="mt-2 text-sm leading-6 text-muted">{error ?? 'Checking your link…'}</p>
          <Button variant="secondary" size="lg" className="mt-7 w-full" onClick={() => navigate('/forgot', { replace: true })}>
            Request a new link
          </Button>
        </motion.div>
      )}
    </AuthLayout>
  );
}
