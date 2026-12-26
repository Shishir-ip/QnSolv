import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { motion } from 'motion/react';
import { ArrowRight, CheckCircle2, KeyRound, Lock, ShieldAlert, UserRound } from 'lucide-react';
import type { GuestJoinResponse, LinkInfoResponse, LinkJoinResponse } from '@shared/api-contract';
import { ApiError, apiPost } from '@/api/client';
import { getAccess, getExam, getInboxEntry } from '@/data/exams';
import { useAuth } from '@/stores/authStore';
import { Badge } from '@/components/ui/Badge';
import { Button, buttonLinkClass } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Field, Input } from '@/components/ui/Field';
import { EmptyState, PageLoader } from '@/components/ui/Navigation';
import { ExamPasswordModal } from '@/features/student/PasswordModal';
import { homeFor } from '@/features/shell/nav';
import { examPath } from '@/features/student/paths';

const GUEST_KEY = 'qnsolv.guestJoin';

interface GuestDraft {
  name: string;
  class: string;
  studentId: string;
  extra: string;
}

function readDraft(): GuestDraft | null {
  try {
    const raw = sessionStorage.getItem(GUEST_KEY);
    return raw ? (JSON.parse(raw) as GuestDraft) : null;
  } catch {
    return null;
  }
}

export function JoinExamPage() {
  const { examId = '' } = useParams();
  const navigate = useNavigate();
  const { user, record, status, signInAsGuest } = useAuth();

  const [state, setState] = useState<'loading' | 'guestForm' | 'password' | 'joined' | 'error' | 'needSignIn'>('loading');
  const [info, setInfo] = useState<LinkInfoResponse | null>(null);
  const [examTitle, setExamTitle] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [pwdBusy, setPwdBusy] = useState(false);
  const [pwdError, setPwdError] = useState<string | undefined>();
  const [guestBusy, setGuestBusy] = useState(false);
  const [guestError, setGuestError] = useState<string | undefined>();
  const [draft, setDraft] = useState<GuestDraft>(() => readDraft() ?? { name: '', class: '', studentId: '', extra: '' });
  const joiningRef = useRef(false);

  /* Signed-in students and teachers: the original link flow. */
  useEffect(() => {
    if (!examId || status !== 'ready' || !user || !record) return;
    let cancelled = false;

    const run = async () => {
      if (record.role === 'teacher') {
        const exam = await getExam(examId).catch(() => null);
        if (cancelled) return;
        if (exam && exam.ownerUid === user.uid) {
          navigate(`/teacher/exams/${examId}/results`, { replace: true });
          return;
        }
        setState('error');
        setErrorMsg('Only student accounts can open and take exams. Share this link with your students instead.');
        return;
      }

      const inbox = await getInboxEntry(user.uid, examId).catch(() => null);
      if (cancelled) return;
      if (inbox) setExamTitle(inbox.title);

      const existing = await getAccess(examId, user.uid).catch(() => null);
      if (cancelled) return;
      if (existing) {
        setState('joined');
        return;
      }

      try {
        await apiPost<LinkJoinResponse>('/api/link/join', { examId });
        if (!cancelled) setState('joined');
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.code === 'wrong_password') {
          setPwdError(undefined);
          setState('password');
        } else if (err instanceof ApiError && err.code === 'link_disabled') {
          setErrorMsg('Link sharing is turned off for this exam. Ask your teacher to assign it directly to your account.');
          setState('error');
        } else {
          setErrorMsg(err instanceof Error ? err.message : 'This exam link is invalid or no longer active.');
          setState('error');
        }
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [examId, navigate, record, status, user]);

  /* Visitors and anonymous guests: public link info, then the guest join form. */
  useEffect(() => {
    if (!examId || (status !== 'signedOut' && status !== 'guest')) return;
    let cancelled = false;

    const run = async () => {
      try {
        const res = await apiPost<LinkInfoResponse>('/api/link/info', { examId });
        if (cancelled) return;
        setInfo(res);
        setExamTitle(res.title);
        if (!res.published) {
          setErrorMsg('This exam link is not active. It may have been removed or unpublished.');
          setState('error');
          return;
        }
        if (!res.publicAccess) {
          setState('needSignIn');
          return;
        }
        const saved = readDraft();
        if (status === 'guest' && saved?.name && !joiningRef.current) {
          joiningRef.current = true;
          try {
            await apiPost<GuestJoinResponse>('/api/link/guest-join', {
              examId,
              name: saved.name,
              class: saved.class || undefined,
              studentId: saved.studentId || undefined,
              extra: saved.extra || undefined,
            });
            if (!cancelled) setState('joined');
          } catch (err) {
            if (cancelled) return;
            if (err instanceof ApiError && err.code === 'wrong_password') {
              setPwdError(undefined);
              setState('password');
            } else {
              setGuestError(err instanceof Error ? err.message : 'Could not join this exam.');
              setState('guestForm');
            }
          } finally {
            joiningRef.current = false;
          }
          return;
        }
        setState('guestForm');
      } catch (err) {
        if (cancelled) return;
        setErrorMsg(err instanceof Error ? err.message : 'This exam link is invalid or no longer active.');
        setState('error');
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [examId, status]);

  const submitPassword = async (password: string): Promise<{ ok: boolean; message?: string }> => {
    setPwdBusy(true);
    setPwdError(undefined);
    try {
      if (status === 'guest') {
        const saved = readDraft();
        await apiPost<GuestJoinResponse>('/api/link/guest-join', {
          examId,
          name: saved?.name ?? draft.name,
          password,
          class: (saved?.class ?? draft.class) || undefined,
          studentId: (saved?.studentId ?? draft.studentId) || undefined,
          extra: (saved?.extra ?? draft.extra) || undefined,
        });
      } else {
        await apiPost<LinkJoinResponse>('/api/link/join', { examId, password });
      }
      setState('joined');
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Incorrect password.';
      setPwdError(msg);
      return { ok: false, message: msg };
    } finally {
      setPwdBusy(false);
    }
  };

  const submitGuest = async () => {
    const name = draft.name.trim();
    if (name.length < 2) {
      setGuestError('Please enter your name (at least 2 characters).');
      return;
    }
    setGuestBusy(true);
    setGuestError(undefined);
    const payload = { examId, name, class: draft.class.trim() || undefined, studentId: draft.studentId.trim() || undefined, extra: draft.extra.trim() || undefined };
    sessionStorage.setItem(GUEST_KEY, JSON.stringify({ name, class: draft.class.trim(), studentId: draft.studentId.trim(), extra: draft.extra.trim() }));
    try {
      if (status === 'guest') {
        await apiPost<GuestJoinResponse>('/api/link/guest-join', payload);
        setState('joined');
      } else {
        // The anonymous session lands in the guest effect above, which completes the join.
        await signInAsGuest();
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === 'wrong_password') {
        setPwdError(undefined);
        setState('password');
      } else {
        setGuestError(err instanceof Error ? err.message : 'Could not join this exam.');
      }
    } finally {
      setGuestBusy(false);
    }
  };

  if (status === 'loading' || state === 'loading') {
    return (
      <div className="py-16">
        <PageLoader label="Opening exam link…" />
      </div>
    );
  }

  const isGuest = status === 'guest';
  const fields = info?.guestFields ?? { class: false, studentId: false, extra: false };

  return (
    <div className="mx-auto max-w-lg px-4 py-10">
      {state === 'joined' && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
          <Card className="p-7 text-center">
            <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-success-soft text-success">
              <CheckCircle2 className="size-7" aria-hidden />
            </span>
            <h1 className="mt-5 text-2xl font-semibold tracking-[-0.025em] text-foreground">You're in</h1>
            <p className="mt-2 text-sm leading-6 text-muted">
              {examTitle ? `"${examTitle}" is ready for you.` : 'This exam is ready for you.'}
              {isGuest && ' You are taking it as a guest — no account needed.'}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              <Link to={examPath(examId)} className={buttonLinkClass('primary', 'lg')}>
                Open exam <ArrowRight aria-hidden />
              </Link>
              {!isGuest && (
                <Link to={homeFor(record?.role)} className={buttonLinkClass('secondary', 'lg')}>
                  Later
                </Link>
              )}
            </div>
          </Card>
        </motion.div>
      )}

      {state === 'guestForm' && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
          <Card className="p-7">
            <span className="grid size-12 place-items-center rounded-2xl bg-surface-2 text-foreground">
              <UserRound className="size-6" aria-hidden />
            </span>
            <h1 className="mt-4 text-xl font-semibold tracking-[-0.02em] text-foreground">
              {info?.kind === 'survey' ? 'Join this survey' : 'Join this exam'}
            </h1>
            <p className="mt-1.5 text-sm leading-6 text-muted">
              {examTitle ? `"${examTitle}" — ` : ''}no account needed. Enter your name to begin
              {info?.requirePassword ? ' and enter the password your teacher shared.' : '.'}
            </p>
            <form
              className="mt-5 space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                void submitGuest();
              }}
            >
              <Field label="Your name" required htmlFor="guest-name" error={guestError}>
                <Input
                  id="guest-name"
                  value={draft.name}
                  onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                  placeholder="Enter your full name"
                  maxLength={80}
                  autoFocus
                />
              </Field>
              {fields.class && (
                <Field label="Class / section (optional)" htmlFor="guest-class">
                  <Input
                    id="guest-class"
                    value={draft.class}
                    onChange={(e) => setDraft((d) => ({ ...d, class: e.target.value }))}
                    placeholder="e.g. Class 10 — B"
                    maxLength={60}
                  />
                </Field>
              )}
              {fields.studentId && (
                <Field label="Student ID (optional)" htmlFor="guest-studentid">
                  <Input
                    id="guest-studentid"
                    value={draft.studentId}
                    onChange={(e) => setDraft((d) => ({ ...d, studentId: e.target.value }))}
                    placeholder="e.g. 2026-045"
                    maxLength={60}
                  />
                </Field>
              )}
              {fields.extra && (
                <Field label="Anything else (optional)" htmlFor="guest-extra">
                  <Input
                    id="guest-extra"
                    value={draft.extra}
                    onChange={(e) => setDraft((d) => ({ ...d, extra: e.target.value }))}
                    placeholder="Roll number, group, etc."
                    maxLength={120}
                  />
                </Field>
              )}
              <Button type="submit" size="lg" className="w-full" loading={guestBusy}>
                Continue <ArrowRight aria-hidden />
              </Button>
            </form>
            <p className="mt-4 text-center text-xs text-muted">
              Want to keep your results across devices?{' '}
              <Link to={`/signup?next=${encodeURIComponent(`/e/${examId}`)}`} className="font-medium text-foreground underline underline-offset-2">
                Create a free account
              </Link>
            </p>
          </Card>
        </motion.div>
      )}

      {state === 'needSignIn' && (
        <Card>
          <EmptyState
            icon={Lock}
            title="Sign in to join"
            description={examTitle ? `"${examTitle}" is not open to guests. Sign in with a student account to join.` : 'This exam is not open to guests. Sign in with a student account to join.'}
            action={
              <Link to={`/login?next=${encodeURIComponent(`/e/${examId}`)}`} className={buttonLinkClass('primary', 'md')}>
                Sign in
              </Link>
            }
          />
        </Card>
      )}

      {state === 'error' && (
        <Card>
          <EmptyState
            icon={errorMsg.includes('student') ? ShieldAlert : Lock}
            title="Cannot open this exam"
            description={errorMsg}
            action={
              record ? (
                <Link to={homeFor(record.role)} className={buttonLinkClass('secondary', 'md')}>
                  Go to workspace
                </Link>
              ) : (
                <Link to="/" className={buttonLinkClass('secondary', 'md')}>
                  Go home
                </Link>
              )
            }
          />
        </Card>
      )}

      <ExamPasswordModal
        open={state === 'password'}
        examTitle={examTitle}
        busy={pwdBusy}
        onClose={() => navigate(record ? homeFor(record.role) : '/', { replace: true })}
        onSubmit={submitPassword}
      />
      <span className="hidden">
        <KeyRound aria-hidden />
        <Badge>{pwdError}</Badge>
        <Button variant="ghost" onClick={() => void submitPassword('')} />
      </span>
    </div>
  );
}