import { useEffect, useRef, useState, type FormEvent } from 'react';
import { KeyRound } from 'lucide-react';
import { LIMITS } from '@shared/constants';
import { Button } from '@/components/ui/Button';
import { Field, PasswordInput } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Overlay';
import { useMediaQuery } from '@/lib/hooks';
import { motion } from 'motion/react';
import { hapticError } from '@/lib/haptics';

export interface PasswordResult {
  ok: boolean;
  message?: string;
}

/** Wrong guesses before the dialog suggests asking the teacher instead. */
const TRIES_BEFORE_HINT = 3;

/**
 * Asks for the password of a shared exam. The password is only ever checked on the server;
 * this component validates the length and shows what came back.
 */
export function ExamPasswordModal({
  open,
  examTitle,
  busy,
  onClose,
  onSubmit,
}: {
  open: boolean;
  examTitle?: string | null;
  busy: boolean;
  onClose: () => void;
  onSubmit: (password: string) => Promise<PasswordResult>;
}) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<{ text: string; key: number } | null>(null);
  const [tries, setTries] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const isDesktop = useMediaQuery('(min-width: 640px)');

  // The dialog's own focus pass lands on the close button; move it to the field once that is done.
  useEffect(() => {
    if (!open || !isDesktop) return;
    const id = window.requestAnimationFrame(() => window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true })));
    return () => window.cancelAnimationFrame(id);
  }, [open, isDesktop]);

  const close = () => {
    if (busy) return;
    setPassword('');
    setError(null);
    setTries(0);
    onClose();
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (password.length < LIMITS.minPasswordLength) {
      setError({ text: `At least ${LIMITS.minPasswordLength} characters`, key: Date.now() });
      return;
    }
    if (password.length > LIMITS.maxPasswordLength) {
      setError({ text: `At most ${LIMITS.maxPasswordLength} characters`, key: Date.now() });
      return;
    }
    const result = await onSubmit(password);
    if (result.ok) return;
    void hapticError();
    setTries((n) => n + 1);
    setError({ text: result.message ?? 'That password is not correct.', key: Date.now() });
  };

  return (
    <Modal
      open={open}
      onClose={close}
      size="sm"
      title="Enter the exam password"
      description={examTitle ? `Your teacher protected “${examTitle}” with a password.` : 'Your teacher protected this exam with a password.'}
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form="exam-password-form" loading={busy}>
            Unlock exam
          </Button>
        </>
      }
    >
      <form id="exam-password-form" onSubmit={submit} className="space-y-3" noValidate>
        <Field
          label="Password"
          htmlFor="exam-password"
          hint={tries >= TRIES_BEFORE_HINT ? 'Still not working? Ask your teacher for the password.' : `${LIMITS.minPasswordLength}–${LIMITS.maxPasswordLength} characters, exactly as your teacher gave it.`}
        >
          <PasswordInput
            ref={inputRef}
            id="exam-password"
            value={password}
            invalid={!!error}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="Exam password"
            disabled={busy}
            icon={<KeyRound />}
            onChange={(e) => {
              setPassword(e.target.value);
              if (error) setError(null);
            }}
          />
        </Field>
        {error && (
          <motion.p
            key={error.key}
            role="alert"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            className="animate-shake rounded-lg border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-[13px] leading-5 font-medium text-danger"
          >
            {error.text}
          </motion.p>
        )}
      </form>
    </Modal>
  );
}
