import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { motion } from 'motion/react';
import { ArrowRight, CheckCircle2, KeyRound, Lock, ShieldAlert } from 'lucide-react';
import type { LinkJoinResponse } from '@shared/api-contract';
import { ApiError, apiPost } from '@/api/client';
import { getAccess, getExam, getInboxEntry } from '@/data/exams';
import { useAuth } from '@/stores/authStore';
import { Badge } from '@/components/ui/Badge';
import { Button, buttonLinkClass } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState, PageLoader } from '@/components/ui/Navigation';
import { ExamPasswordModal } from '@/features/student/PasswordModal';
import { homeFor } from '@/features/shell/nav';
import { examPath } from '@/features/student/paths';

export function JoinExamPage() {
  const { examId = '' } = useParams();
  const navigate = useNavigate();
  const { user, record } = useAuth();

  const [state, setState] = useState<'loading' | 'password' | 'joined' | 'error' | 'teacherOwn'>('loading');
  const [examTitle, setExamTitle] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [pwdBusy, setPwdBusy] = useState(false);
  const [pwdError, setPwdError] = useState<string | undefined>();

  useEffect(() => {
    if (!examId || !user || !record) return;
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
  }, [examId, navigate, record, user]);

  const submitPassword = async (password: string): Promise<{ ok: boolean; message?: string }> => {
    setPwdBusy(true);
    setPwdError(undefined);
    try {
      await apiPost<LinkJoinResponse>('/api/link/join', { examId, password });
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

  if (state === 'loading') {
    return (
      <div className="py-16">
        <PageLoader label="Opening exam link…" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg py-10">
      {state === 'joined' && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
          <Card className="p-7 text-center">
            <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-success-soft text-success">
              <CheckCircle2 className="size-7" aria-hidden />
            </span>
            <h1 className="mt-5 text-2xl font-semibold tracking-[-0.025em] text-foreground">You're in</h1>
            <p className="mt-2 text-sm leading-6 text-muted">
              {examTitle ? `"${examTitle}" has been added to your exams.` : 'This exam has been added to your list.'}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              <Link to={examPath(examId)} className={buttonLinkClass('primary', 'lg')}>
                Open exam <ArrowRight aria-hidden />
              </Link>
              <Link to={homeFor(record?.role)} className={buttonLinkClass('secondary', 'lg')}>
                Later
              </Link>
            </div>
          </Card>
        </motion.div>
      )}

      {state === 'error' && (
        <Card>
          <EmptyState
            icon={errorMsg.includes('student') ? ShieldAlert : Lock}
            title="Cannot open this exam"
            description={errorMsg}
            action={
              <Link to={homeFor(record?.role)} className={buttonLinkClass('secondary', 'md')}>
                Go to workspace
              </Link>
            }
          />
        </Card>
      )}

      <ExamPasswordModal
        open={state === 'password'}
        examTitle={examTitle}
        busy={pwdBusy}
        onClose={() => navigate(homeFor(record?.role), { replace: true })}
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
