import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, ArrowRight, GraduationCap, UserRound } from 'lucide-react';
import type { Role } from '@shared/types';
import { authErrorMessage, cleanName, validateName, validateUsername } from '@shared/account';
import { useAuth } from '@/stores/authStore';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';
import { RadioCard } from '@/components/ui/Controls';
import { AuthLayout, useNextPath } from './AuthPage';
import { SuccessMark } from './RecoveryPages';
import { UsernameField } from './UsernameField';
import { UsernameTakenError } from '@/data/onboarding';
import { useDocumentTitle } from '@/lib/hooks';
import { homeFor } from '@/features/shell/nav';

type Step = 'role' | 'profile' | 'done';

/** First-run setup: choose a role, then pick a display name and a username. */
export function OnboardingPage() {
  useDocumentTitle('Set up your profile');
  const { user, status, completeProfile } = useAuth();
  const navigate = useNavigate();
  const next = useNextPath();
  const [step, setStep] = useState<Step>('role');
  const [role, setRole] = useState<Role | null>(null);
  const [name, setName] = useState(user?.displayName ?? '');
  const [username, setUsername] = useState(suggestFrom(user?.displayName ?? user?.email ?? ''));
  const [usernameValid, setUsernameValid] = useState(false);
  const [forcedTaken, setForcedTaken] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (status === 'signedOut') navigate('/login', { replace: true });
    else if (status === 'ready') navigate(next ?? homeFor(role), { replace: true });
  }, [status, navigate, next, role]);

  useEffect(() => {
    if (step !== 'done') return;
    const timer = window.setTimeout(() => navigate(next ?? homeFor(role), { replace: true }), 1900);
    return () => window.clearTimeout(timer);
  }, [step, navigate, next, role]);

  const progress = (n: number) => (step === 'role' ? n === 1 : step === 'profile' ? n <= 2 : true);

  const submitProfile = async () => {
    const nameProblem = validateName(name);
    setNameError(nameProblem);
    if (nameProblem) return;
    const usernameError = validateUsername(username);
    if (usernameError || !usernameValid) return setError(usernameError ?? 'Please choose an available username');
    setBusy(true);
    setError(null);
    setForcedTaken(null);
    try {
      await completeProfile({ role: role as Role, name: cleanName(name), username });
      setStep('done');
    } catch (err) {
      if (err instanceof UsernameTakenError) {
        setForcedTaken(err.username);
        setError(`@${err.username} was just taken by someone else. Pick another one.`);
      } else {
        setError(authErrorMessage(undefined, err instanceof Error ? err.message : 'Could not save your profile. Please try again.'));
      }
      setBusy(false);
    }
  };

  return (
    <AuthLayout>
      <div className="mb-6 flex items-center gap-2" aria-label={`Step ${step === 'role' ? 1 : step === 'profile' ? 2 : 3} of 3`}>
        {[1, 2, 3].map((n) => (
          <span key={n} className="h-1 flex-1 overflow-hidden rounded-full bg-surface-3">
            <motion.span
              initial={false}
              animate={{ width: progress(n) ? '100%' : '0%' }}
              transition={{ duration: 0.4, ease: 'easeOut' }}
              className="block h-full rounded-full bg-foreground"
            />
          </span>
        ))}
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {step === 'role' && (
          <motion.div key="role" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: 0.25 }}>
            <h2 className="text-2xl font-semibold tracking-[-0.025em] text-foreground">How will you use QnSolv?</h2>
            <p className="mt-1.5 text-sm leading-6 text-muted">This decides your workspace. You can't change it later, so pick what fits best.</p>
            <div className="mt-6 space-y-3" role="radiogroup" aria-label="Account type">
              <RadioCard checked={role === 'student'} onSelect={() => setRole('student')} name="role" value="student" icon={<GraduationCap />} label="I'm a student" description="Receive exams, answer under the timer, see your marks and rank." />
              <RadioCard checked={role === 'teacher'} onSelect={() => setRole('teacher')} name="role" value="teacher" icon={<UserRound />} label="I'm a teacher" description="Create exams, assign students, grade written work and track progress." />
            </div>
            <Button size="lg" className="mt-7 w-full" disabled={!role} onClick={() => setStep('profile')}>
              Continue <ArrowRight aria-hidden />
            </Button>
          </motion.div>
        )}

        {step === 'profile' && (
          <motion.div key="profile" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: 0.25 }}>
            <button type="button" onClick={() => setStep('role')} className="mb-5 inline-flex items-center gap-1.5 text-sm font-medium text-muted transition-colors hover:text-foreground">
              <ArrowLeft className="size-4" aria-hidden /> Back
            </button>
            <h2 className="text-2xl font-semibold tracking-[-0.025em] text-foreground">Nice to meet you</h2>
            <p className="mt-1.5 text-sm leading-6 text-muted">Your name is what people see. Your username is how teachers and students find you.</p>

            <div className="mt-6 space-y-4">
              <Field label="Full name" htmlFor="ob-name" error={nameError}>
                <Input
                  id="ob-name"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setNameError(null);
                  }}
                  placeholder="Enter your full name"
                  autoComplete="name"
                  autoCapitalize="words"
                  maxLength={60}
                  invalid={!!nameError}
                />
              </Field>
              <UsernameField
                value={username}
                onChange={(v) => {
                  setUsername(v);
                  setForcedTaken(null);
                  setError(null);
                }}
                onValidityChange={(valid) => setUsernameValid(valid)}
                forcedTaken={forcedTaken}
                hint="4–24 characters. Letters, numbers and underscores."
              />
              {error && (
                <motion.p role="alert" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="rounded-lg border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-[13px] font-medium text-danger">
                  {error}
                </motion.p>
              )}
            </div>

            <Button size="lg" className="mt-7 w-full" loading={busy} onClick={() => void submitProfile()} disabled={!usernameValid || busy}>
              Create my profile <ArrowRight aria-hidden />
            </Button>
          </motion.div>
        )}

        {step === 'done' && (
          <motion.div key="done" initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} className="py-6 text-center">
            <SuccessMark />
            <h2 className="mt-5 text-2xl font-semibold tracking-[-0.025em] text-foreground">You're all set, {name.split(' ')[0]}</h2>
            <p className="mt-2 text-sm text-muted">
              Opening your {role} workspace<span className="animate-pulse">…</span>
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </AuthLayout>
  );
}

function suggestFrom(seed: string): string {
  const base = seed
    .split(/[@\s._-]+/)[0]
    ?.toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 14);
  if (base && base.length >= 4 && /^[a-z]/.test(base)) return base;
  return '';
}
