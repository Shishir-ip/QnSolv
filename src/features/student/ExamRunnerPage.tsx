import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CloudOff,
  LayoutGrid,
  List,
  Loader2,
  Lock,
  Maximize,
  RefreshCw,
  Send,
  Square,
  WifiOff,
} from 'lucide-react';
import type { Answer, AntiCheatSettings, Question } from '@shared/types';
import type { FinishAttemptResponse } from '@shared/api-contract';
import { isAnswered } from '@shared/questions';
import { ApiError, apiPost } from '@/api/client';
import { loadStudentExam } from '@/data/exams';
import { useAuth } from '@/stores/authStore';
import { useNetwork } from '@/stores/netStore';
import { confirm } from '@/stores/confirmStore';
import { describeError, toast } from '@/stores/toastStore';
import { Badge, Kbd } from '@/components/ui/Badge';
import { Button, buttonLinkClass } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Drawer } from '@/components/ui/Overlay';
import { PageLoader, Progress } from '@/components/ui/Navigation';
import { AnswerInput, FlagButton, MarksTag, PassagePanel, QuestionImages, QuestionMediaView, RichText } from '@/components/exam';
import { useDocumentTitle, useEvent, useNow, useVisibilityChangeCount } from '@/lib/hooks';
import { formatClock, formatRelative, pluralize } from '@/lib/format';
import { hapticError, hapticSelection, hapticSuccess, hapticTap } from '@/lib/haptics';
import { setCaptureBlock } from '@/lib/captureBlock';
import { FULLSCREEN_CHANGE_EVENTS, exitFullscreen, fullscreenElement, requestFullscreen } from '@/lib/fullscreen';
import { isNative } from '@/platform';
import { cn } from '@/lib/cn';
import { useBackGuard, useBeforeUnload, useSubmission } from './hooks';
import { AttemptSaver, mergeAnswers, writeVisibilityCount, type SaveSnapshot } from './runnerSaver';
import {
  buildScreens,
  countAnswered,
  paletteState,
  positionLabel,
  questionLabel,
  totalQuestions,
  type RunnerScreen,
} from './runnerScreens';
import { cachedExamSettings } from './settingsCache';
import { examPath, resultPath } from './paths';
import { LoadFailed, OfflineBanner } from './common';

const SAVE_LABELS: Record<SaveSnapshot['state'], string> = {
  idle: 'All changes saved',
  saving: 'Saving…',
  saved: 'Saved',
  offline: 'Saved on this device',
  error: 'Could not sync',
};

// Stable identity: useSyncExternalStore re-renders forever if getSnapshot returns
// a fresh object each call, so the no-saver fallback must be a shared constant.
const IDLE_SNAPSHOT: SaveSnapshot = { state: 'idle', savedAt: null, pending: 0 };

export function ExamRunnerPage() {
  const { examId = '', submissionId = '' } = useParams();
  const reduceMotion = useAuth((s) => s.record?.settings.reduceMotion ?? false);
  const online = useNetwork((s) => s.online);
  const subLive = useSubmission(submissionId);
  const [examData, setExamData] = useState<{ title: string; kind: 'exam' | 'survey'; showQuestionMarks: boolean; confirmSubmit: boolean; antiCheat: AntiCheatSettings | undefined; questions: Question[] } | null>(null);
  const [examError, setExamError] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [timeUp, setTimeUp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [view, setView] = useState<'single' | 'list'>(() => {
    try {
      return localStorage.getItem('qnsolv.runnerView') === 'list' ? 'list' : 'single';
    } catch {
      return 'single';
    }
  });

  const [fsWarning, setFsWarning] = useState(false);

  const saverRef = useRef<AttemptSaver | null>(null);
  const autoFinishingRef = useRef(false);
  const lastVisRef = useRef(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const hadFullscreenRef = useRef(false);
  const copyToastShownRef = useRef(false);
  const captureNoteShownRef = useRef(false);

  useDocumentTitle(examData ? `${examData.title} — ${examData.kind === 'survey' ? 'Survey' : 'Exam'}` : 'Exam');

  const loadExam = useCallback(async () => {
    if (!examId) return;
    setExamError(null);
    try {
      const { exam, questions } = await loadStudentExam(examId);
      setExamData({
        title: exam.title,
        kind: exam.kind ?? 'exam',
        showQuestionMarks: exam.settings.showQuestionMarks,
        confirmSubmit: exam.settings.confirmSubmit,
        antiCheat: exam.settings.antiCheat,
        questions,
      });
    } catch (err) {
      setExamError(describeError(err, 'Could not load the exam questions.'));
    }
  }, [examId]);

  useEffect(() => {
    void loadExam();
  }, [loadExam]);

  const sub = subLive.data;
  const settings = cachedExamSettings(examId);
  const antiCheat = examData?.antiCheat;
  const isSurvey = examData?.kind === 'survey';

  if (!saverRef.current && submissionId && sub) {
    saverRef.current = new AttemptSaver(submissionId, sub.lastSavedAt !== null);
  }

  const saver = saverRef.current;
  const saveSnap: SaveSnapshot = useSyncExternalStore(
    useCallback((cb) => (saver ? saver.subscribe(cb) : () => {}), [saver]),
    useCallback(() => (saver ? saver.getSnapshot() : IDLE_SNAPSHOT), [saver]),
  );

  useEffect(() => {
    if (saver && sub) saver.sync(sub);
  }, [saver, sub]);

  useEffect(() => {
    saver?.setOnline(online);
  }, [saver, online]);

  useEffect(() => {
    return () => {
      saverRef.current?.dispose();
      saverRef.current = null;
    };
  }, [submissionId]);

  const answers = useMemo<Record<string, Answer | undefined>>(
    () => (sub && saver ? mergeAnswers(sub.answers, saver) : (sub?.answers ?? {})),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sub, saver, saveSnap],
  );
  const flagged = useMemo(
    () => (saver ? (saver.pendingFlags() ?? sub?.flagged ?? []) : (sub?.flagged ?? [])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [saver, sub, saveSnap],
  );

  const screens = useMemo<RunnerScreen[]>(
    () => (examData && sub ? buildScreens(examData.questions, sub.order, sub.optionOrders) : []),
    [examData, sub],
  );

  const isOpen = sub?.status === 'inProgress' && !timeUp;
  const now = useNow(isOpen && sub?.endsAt != null ? 1000 : 60_000);
  const remainingSec = sub?.endsAt != null ? Math.max(0, Math.ceil((sub.endsAt - now) / 1000)) : null;

  const finish = useCallback(
    async (automatic: boolean) => {
      if (autoFinishingRef.current || submitting || !sub) return;
      autoFinishingRef.current = true;
      setSubmitting(true);
      // location.replace() below never unmounts React, so proctoring locks must be
      // released here explicitly or they would leak into the next exam.
      if (antiCheat?.fullscreen && fullscreenElement()) void exitFullscreen().catch(() => {});
      if (antiCheat?.blockCapture) void setCaptureBlock(false);
      try {
        await saver?.flushAll(4000);
        await apiPost<FinishAttemptResponse>('/api/attempts/finish', { submissionId });
        if (automatic) hapticError();
        else hapticSuccess();
        window.location.replace(resultPath(examId, submissionId));
      } catch (err) {
        autoFinishingRef.current = false;
        setSubmitting(false);
        if (err instanceof ApiError && (err.code === 'already_finished' || err.code === 'time_expired' || err.status === 409)) {
          window.location.replace(resultPath(examId, submissionId));
          return;
        }
        toast.error(automatic ? 'Time is up — could not submit' : 'Could not submit exam', describeError(err));
      }
    },
    [antiCheat?.blockCapture, antiCheat?.fullscreen, examId, saver, sub, submissionId, submitting],
  );

  useEffect(() => {
    if (remainingSec === 0 && sub?.status === 'inProgress' && !timeUp) {
      setTimeUp(true);
      void finish(true);
    }
  }, [remainingSec, sub?.status, timeUp, finish]);

  const visibilityChanges = useVisibilityChangeCount(Boolean(isOpen));
  useEffect(() => {
    if (!isOpen || !sub || visibilityChanges <= lastVisRef.current) return;
    lastVisRef.current = visibilityChanges;
    void writeVisibilityCount(submissionId, sub.visibilityChanges + 1, sub.lastSavedAt !== null);
  }, [isOpen, sub, submissionId, visibilityChanges]);

  /* ── Proctoring: fullscreen lock, copy/paste block, capture block ── */

  const enterFullscreen = useEvent(() => {
    const target = rootRef.current ?? document.documentElement;
    void requestFullscreen(target).then(() => setFsWarning(false)).catch(() => setFsWarning(true));
  });

  const onFullscreenChange = useEvent(() => {
    if (fullscreenElement()) {
      hadFullscreenRef.current = true;
      setFsWarning(false);
      return;
    }
    // Ignore the exit we trigger ourselves when submitting.
    if (!hadFullscreenRef.current || autoFinishingRef.current || submitting) return;
    hadFullscreenRef.current = false;
    setFsWarning(true);
    // Leaving fullscreen is a focus loss, recorded exactly like a tab switch.
    const s = subLive.data;
    if (s) void writeVisibilityCount(submissionId, s.visibilityChanges + 1, s.lastSavedAt !== null);
  });

  useEffect(() => {
    if (!antiCheat?.fullscreen || !isOpen) return;
    // Browsers require a user gesture for fullscreen; if the automatic request is
    // denied the banner below offers a manual button (which is a gesture).
    enterFullscreen();
    for (const ev of FULLSCREEN_CHANGE_EVENTS) document.addEventListener(ev, onFullscreenChange);
    return () => {
      for (const ev of FULLSCREEN_CHANGE_EVENTS) document.removeEventListener(ev, onFullscreenChange);
      if (fullscreenElement()) void exitFullscreen().catch(() => {});
    };
  }, [antiCheat?.fullscreen, isOpen, enterFullscreen, onFullscreenChange]);

  useEffect(() => {
    if (!antiCheat?.blockCopyPaste || !isOpen) return;
    const root = rootRef.current;
    if (!root) return;
    const block = (e: Event) => {
      e.preventDefault();
      if (!copyToastShownRef.current) {
        copyToastShownRef.current = true;
        toast.info('Copy, paste and right-click are disabled during this exam.');
      }
    };
    const events = ['copy', 'cut', 'paste', 'contextmenu', 'dragstart'] as const;
    for (const ev of events) root.addEventListener(ev, block);
    return () => {
      for (const ev of events) root.removeEventListener(ev, block);
    };
    // examData: the root element only exists once the main view has rendered.
  }, [antiCheat?.blockCopyPaste, isOpen, examData]);

  useEffect(() => {
    if (!antiCheat?.blockCapture || !isOpen) return;
    void setCaptureBlock(true);
    if (!isNative && !captureNoteShownRef.current) {
      captureNoteShownRef.current = true;
      toast.info('Capture protection is active in the Android app.', 'Browsers cannot fully block screenshots — avoid capturing this exam.');
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'PrintScreen') toast.warning('Screenshots are not allowed during this exam.');
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      void setCaptureBlock(false);
    };
  }, [antiCheat?.blockCapture, isOpen]);

  const requestSubmit = useCallback(async () => {
    if (!isOpen || submitting) return;
    const total = totalQuestions(screens);
    const done = countAnswered(screens, answers);
    const missing = total - done;
    if (examData?.confirmSubmit !== false) {
      const survey = examData?.kind === 'survey';
      const ok = await confirm({
        title: missing > 0
          ? `Submit with ${pluralize(missing, 'unanswered question')}?`
          : survey ? 'Submit your responses?' : 'Submit your exam?',
        description:
          missing > 0
            ? 'Once submitted, you cannot change your answers.'
            : survey
              ? 'All questions are answered. You cannot edit your responses after submitting.'
              : 'All questions are answered. You cannot edit your answers after submitting.',
        confirmLabel: 'Submit now',
        cancelLabel: 'Keep reviewing',
        icon: Send,
      });
      if (!ok) return;
    }
    await finish(false);
  }, [answers, examData?.confirmSubmit, examData?.kind, finish, isOpen, screens, submitting]);

  const leave = useBackGuard(() => {
    if (!isOpen) {
      leave(examPath(examId));
      return;
    }
    void confirm({
      title: 'Leave this exam?',
      description: 'The timer will keep running while you are away. Your saved answers will still be here when you return.',
      confirmLabel: 'Leave exam',
      cancelLabel: 'Stay',
      icon: AlertTriangle,
    }).then((ok) => {
      if (ok) leave(examPath(examId));
    });
  });

  useBeforeUnload(isOpen && !submitting, 'Your exam is still in progress. Leave this page?');

  const clampedIndex = Math.min(index, Math.max(0, screens.length - 1));
  const currentScreen = screens[clampedIndex] ?? null;

  const goTo = useCallback(
    (next: number) => {
      const bounded = Math.max(0, Math.min(screens.length - 1, next));
      setIndex(bounded);
      setPaletteOpen(false);
      hapticSelection();
      if (view === 'list') {
        const target = screens[bounded];
        if (target) document.getElementById(`screen-${target.key}`)?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
      } else {
        window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
      }
    },
    [reduceMotion, screens, view],
  );

  const changeView = useCallback(
    (next: 'single' | 'list') => {
      if (next === view) return;
      setView(next);
      try {
        localStorage.setItem('qnsolv.runnerView', next);
      } catch {
        /* private mode */
      }
      hapticSelection();
      requestAnimationFrame(() => {
        if (next === 'list') {
          const target = screens[clampedIndex];
          if (target) document.getElementById(`screen-${target.key}`)?.scrollIntoView({ behavior: 'auto', block: 'start' });
        } else {
          window.scrollTo({ top: 0, behavior: 'auto' });
        }
      });
    },
    [clampedIndex, screens, view],
  );

  // In list view, keep the palette / header position in sync with what is on screen.
  useEffect(() => {
    if (view !== 'list') return;
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        let active = 0;
        for (let i = 0; i < screens.length; i++) {
          const el = document.getElementById(`screen-${screens[i]!.key}`);
          if (el && el.getBoundingClientRect().top <= 140) active = i;
        }
        setIndex((prev) => (prev === active ? prev : active));
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [view, screens]);

  const toggleFlag = useCallback(
    (questionId: string) => {
      if (!isOpen) return;
      hapticTap();
      const next = flagged.includes(questionId) ? flagged.filter((id) => id !== questionId) : [...flagged, questionId];
      saver?.setFlags(next);
    },
    [flagged, isOpen, saver],
  );

  useEffect(() => {
    if (!isOpen || paletteOpen || view === 'list') return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target as HTMLElement | null)?.isContentEditable) return;
      if (e.key === 'ArrowLeft' && clampedIndex > 0) {
        e.preventDefault();
        goTo(clampedIndex - 1);
      } else if (e.key === 'ArrowRight' && clampedIndex < screens.length - 1) {
        e.preventDefault();
        goTo(clampedIndex + 1);
      } else if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey && currentScreen) {
        const targetQ = currentScreen.questions[0];
        if (targetQ) {
          e.preventDefault();
          toggleFlag(targetQ.id);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [clampedIndex, currentScreen, goTo, isOpen, paletteOpen, screens.length, toggleFlag, view]);

  if (subLive.failed || examError) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <LoadFailed title="Could not load this attempt" message={examError ?? 'Your attempt could not be loaded. Check your connection and try again.'} onRetry={() => { subLive.retry(); void loadExam(); }} />
      </div>
    );
  }

  if (!sub || !examData) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-background p-6">
        <PageLoader label="Preparing your exam…" />
      </div>
    );
  }

  if (sub.status !== 'inProgress' && !timeUp) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-lg flex-col items-center justify-center px-6 text-center">
        <span className="grid size-14 place-items-center rounded-2xl border border-line bg-surface-2 text-muted">
          <Lock className="size-6" aria-hidden />
        </span>
        <h1 className="mt-5 text-2xl font-semibold tracking-[-0.025em] text-foreground">This attempt is closed</h1>
        <p className="mt-2 text-sm leading-6 text-muted">
          Your answers have already been submitted and locked. You can review your submission on the result page.
        </p>
        <a href={resultPath(examId, submissionId)} className={buttonLinkClass('primary', 'lg', 'mt-6')}>
          View result
        </a>
      </div>
    );
  }

  const totalQ = totalQuestions(screens);
  const answeredQ = countAnswered(screens, answers);
  const progressPct = totalQ > 0 ? Math.round((answeredQ / totalQ) * 100) : 0;
  const lowTime = remainingSec !== null && remainingSec <= 300;
  const criticalTime = remainingSec !== null && remainingSec <= 60;

  const paletteContent = (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-xs text-muted">
        <span>{answeredQ} of {totalQ} answered</span>
        <span>{flagged.length} flagged</span>
      </div>
      <Progress value={progressPct} size="sm" />
      <div className="grid grid-cols-5 gap-2">
        {screens.map((screen, i) => {
          const state = paletteState(screen, answers, i === clampedIndex);
          const isFlagged = screen.questions.some((q) => flagged.includes(q.id));
          return (
            <button
              key={screen.key}
              type="button"
              onClick={() => goTo(i)}
              aria-label={`Question ${questionLabel(screen, i)}${state === 'answered' ? ', answered' : state === 'partly' ? ', partly answered' : ', unanswered'}${isFlagged ? ', flagged' : ''}`}
              aria-current={i === clampedIndex ? 'step' : undefined}
              className={cn(
                'relative flex h-10 items-center justify-center rounded-lg border text-xs font-semibold transition-colors',
                state === 'current' && 'border-ink bg-ink text-ink-foreground',
                state === 'answered' && 'border-success bg-success text-ink-foreground',
                state === 'partly' && 'border-warning bg-warning text-ink-foreground',
                state === 'unanswered' && 'border-line bg-surface text-muted hover:border-line-strong hover:text-foreground',
              )}
            >
              {questionLabel(screen, i)}
              {isFlagged && <span className="absolute -right-1 -top-1 size-2.5 rounded-full border border-background bg-warning" aria-hidden />}
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1.5 pt-2 text-[11px] text-muted">
        <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-ink" /> Current</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-success" /> Answered</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-warning" /> Partly</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm border border-line bg-surface" /> Unanswered</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-warning" /> Flagged</span>
      </div>
      <Button variant="primary" className="w-full" loading={submitting} disabled={!isOpen} onClick={() => void requestSubmit()}>
        <Send aria-hidden /> {isSurvey ? 'Submit responses' : 'Submit exam'}
      </Button>
    </div>
  );

  const setAnswerFor = (question: Question, next: Answer | undefined) => {
    if (!isOpen) return;
    saver?.setAnswer(question, next);
  };

  /** Renders one screen (a passage + its sub-questions, or a single question). Shared by both views. */
  const renderScreen = (screen: RunnerScreen) => (
    <>
      {screen.passage && (
        <Card className="p-5 sm:p-6">
          <div className="mb-3 flex items-center justify-between gap-2">
            <Badge>Passage · Question {screen.number}</Badge>
            <span className="text-xs text-muted">{pluralize(screen.questions.length, 'sub-question')}</span>
          </div>
          <PassagePanel text={screen.passage.passage} images={screen.passage.passageImages} />
        </Card>
      )}

      {screen.questions.map((q, qi) => {
        const qFlagged = flagged.includes(q.id);
        const answered = isAnswered(q, answers[q.id]);
        const numberLabel = screen.passage ? `${screen.number}.${qi + 1}` : String(screen.number);
        return (
          <Card key={q.id} className="p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex h-7 items-center rounded-md bg-ink px-2.5 text-xs font-semibold text-ink-foreground">
                  Q{numberLabel}
                </span>
                {!isSurvey && examData.showQuestionMarks && <MarksTag marks={q.marks} show negative={q.negativeMarks ?? settings?.negativeMarks} />}
                {q.required && <Badge tone="neutral">Required</Badge>}
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    'inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold',
                    answered ? 'bg-success text-ink-foreground' : 'bg-surface-2 text-muted',
                  )}
                >
                  {answered ? <CheckCircle2 className="size-3.5" aria-hidden /> : <span className="size-1.5 rounded-full bg-current" aria-hidden />}
                  {answered ? 'Answered' : 'Unanswered'}
                </span>
                <FlagButton active={qFlagged} disabled={!isOpen} onClick={() => toggleFlag(q.id)} />
              </div>
            </div>

            {q.statement.trim() && <RichText text={q.statement} className="mt-4 text-[15px] leading-7 text-foreground" />}
            {q.images.length > 0 && <QuestionImages images={q.images} className="mt-4" />}
            <QuestionMediaView media={q.media} className="mt-4" />

            <div className="mt-5">
              <AnswerInput
                question={q}
                value={answers[q.id]}
                onChange={(next) => setAnswerFor(q, next)}
                disabled={!isOpen || submitting}
              />
            </div>
          </Card>
        );
      })}
    </>
  );

  return (
    <div ref={rootRef} className="flex min-h-dvh flex-col bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur safe-top">
        <div className="mx-auto flex h-15 max-w-6xl items-center justify-between gap-3 px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => leave(examPath(examId))}
              aria-label="Leave exam"
              className="grid size-9 shrink-0 place-items-center rounded-lg border border-line text-muted transition-colors hover:border-line-strong hover:text-foreground"
            >
              <ChevronLeft className="size-4" aria-hidden />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-semibold text-foreground sm:text-base">{examData.title}</h1>
              <p className="text-xs text-muted">
                {positionLabel(screens, clampedIndex)} · {answeredQ}/{totalQ} answered
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {remainingSec !== null && (
              <div
                role="timer"
                aria-live={criticalTime ? 'assertive' : 'off'}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-sm font-semibold tabular-nums',
                  criticalTime
                    ? 'border-danger/40 bg-danger-soft text-danger'
                    : lowTime
                      ? 'border-warning/40 bg-warning-soft text-warning'
                      : 'border-line bg-surface-2 text-foreground',
                )}
              >
                <Clock className="size-3.5" aria-hidden />
                {formatClock(remainingSec)}
              </div>
            )}

            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Open question list"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-xs font-medium text-foreground transition-colors hover:border-line-strong lg:hidden"
            >
              <LayoutGrid className="size-4" aria-hidden />
              <span className="hidden sm:inline">Questions</span>
            </button>
          </div>
        </div>
        <Progress value={progressPct} size="sm" className="rounded-none" />
      </header>

      {antiCheat?.fullscreen && fsWarning && isOpen && (
        <div role="alert" className="border-b border-warning/40 bg-warning-soft px-4 py-2.5">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium text-warning sm:text-sm">Fullscreen is required for this exam — leaving it is recorded.</p>
            <Button size="sm" variant="primary" onClick={enterFullscreen}>
              <Maximize aria-hidden /> Enter fullscreen
            </Button>
          </div>
        </div>
      )}

      {!online && <OfflineBanner text={`You're offline. Answers are kept on this device${saveSnap.pending ? ` (${saveSnap.pending} waiting to sync)` : ''} and will upload when you reconnect.`} />}

      <div className="mx-auto grid w-full max-w-6xl flex-1 gap-6 px-4 py-6 lg:grid-cols-[minmax(0,1fr)_280px] lg:items-start">
        <main className="min-w-0 pb-24 lg:pb-8">
          <div className="sticky top-[calc(4rem+env(safe-area-inset-top))] z-20 -mx-4 mb-4 flex items-center justify-between gap-3 border-b border-line bg-background/95 px-4 py-2 backdrop-blur">
            <div role="group" aria-label="Question layout" className="inline-flex rounded-lg border border-line bg-surface p-0.5">
              <button
                type="button"
                aria-pressed={view === 'single'}
                onClick={() => changeView('single')}
                className={cn(
                  'inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition-colors',
                  view === 'single' ? 'bg-ink text-ink-foreground' : 'text-muted hover:text-foreground',
                )}
              >
                <Square className="size-3.5" aria-hidden /> One by one
              </button>
              <button
                type="button"
                aria-pressed={view === 'list'}
                onClick={() => changeView('list')}
                className={cn(
                  'inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition-colors',
                  view === 'list' ? 'bg-ink text-ink-foreground' : 'text-muted hover:text-foreground',
                )}
              >
                <List className="size-3.5" aria-hidden /> List
              </button>
            </div>
            <span className="hidden text-xs text-muted sm:inline">{answeredQ}/{totalQ} answered</span>
          </div>

          {view === 'single' ? (
            <AnimatePresence mode="wait" initial={false}>
              {currentScreen && (
                <motion.div
                  key={currentScreen.key}
                  initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduceMotion ? undefined : { opacity: 0, y: -6 }}
                  transition={{ duration: 0.18 }}
                  className="space-y-5"
                >
                  {renderScreen(currentScreen)}
                </motion.div>
              )}
            </AnimatePresence>
          ) : (
            <div className="space-y-6">
              {screens.map((screen) => (
                <div key={screen.key} id={`screen-${screen.key}`} className="scroll-mt-24 space-y-5">
                  {renderScreen(screen)}
                </div>
              ))}
            </div>
          )}

          {view === 'single' ? (
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
              <Button variant="secondary" size="lg" disabled={clampedIndex === 0} onClick={() => goTo(clampedIndex - 1)}>
                <ChevronLeft aria-hidden /> Previous
              </Button>

              <div className="flex items-center gap-2">
                <span className="hidden items-center gap-1 text-xs text-muted sm:inline-flex">
                  <Kbd>←</Kbd> <Kbd>→</Kbd> navigate · <Kbd>F</Kbd> flag
                </span>
                {clampedIndex < screens.length - 1 ? (
                  <Button variant="primary" size="lg" onClick={() => goTo(clampedIndex + 1)}>
                    Next <ChevronRight aria-hidden />
                  </Button>
                ) : (
                  <Button variant="primary" size="lg" loading={submitting} disabled={!isOpen} onClick={() => void requestSubmit()}>
                    <Send aria-hidden /> {isSurvey ? 'Submit responses' : 'Submit exam'}
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-muted">{answeredQ} of {totalQ} answered · scroll to review every question</span>
              <Button variant="primary" size="lg" loading={submitting} disabled={!isOpen} onClick={() => void requestSubmit()}>
                <Send aria-hidden /> {isSurvey ? 'Submit responses' : 'Submit exam'}
              </Button>
            </div>
          )}
        </main>

        <aside className="sticky top-21 hidden space-y-4 lg:block">
          <Card className="p-4">
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted">Questions</h2>
            {paletteContent}
          </Card>
        </aside>
      </div>

      <footer className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto flex h-11 max-w-6xl items-center justify-between gap-3 px-4 text-xs text-muted">
          <span className="inline-flex items-center gap-1.5">
            {saveSnap.state === 'saving' && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
            {saveSnap.state === 'saved' && <CheckCircle2 className="size-3.5 text-success" aria-hidden />}
            {saveSnap.state === 'offline' && <WifiOff className="size-3.5 text-warning" aria-hidden />}
            {saveSnap.state === 'error' && <CloudOff className="size-3.5 text-danger" aria-hidden />}
            <span>
              {SAVE_LABELS[saveSnap.state]}
              {saveSnap.savedAt && saveSnap.state === 'saved' ? ` · ${formatRelative(saveSnap.savedAt, now)}` : ''}
              {saveSnap.pending > 0 ? ` · ${saveSnap.pending} pending` : ''}
            </span>
          </span>
          {saveSnap.state === 'error' && (
            <button type="button" onClick={() => saver?.retry()} className="inline-flex items-center gap-1 font-medium text-foreground underline">
              <RefreshCw className="size-3" aria-hidden /> Retry
            </button>
          )}
          {sub.visibilityChanges > 0 && (
            <span className="hidden text-muted-2 sm:inline">Tab switches: {sub.visibilityChanges}</span>
          )}
        </div>
      </footer>

      <Drawer open={paletteOpen} onClose={() => setPaletteOpen(false)} title="Questions" description={`${answeredQ} of ${totalQ} answered`}>
        {paletteContent}
      </Drawer>

      {timeUp && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-background/95 p-6 backdrop-blur-sm" role="alertdialog" aria-modal="true" aria-labelledby="time-up-heading">
          <div className="w-full max-w-sm rounded-2xl border border-line bg-surface p-6 text-center shadow-float">
            <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-danger-soft text-danger">
              {submitting ? <Loader2 className="size-6 animate-spin" aria-hidden /> : <Clock className="size-6" aria-hidden />}
            </span>
            <h2 id="time-up-heading" className="mt-4 text-xl font-semibold text-foreground">Time is up</h2>
            <p className="mt-2 text-sm leading-6 text-muted">
              The exam clock has ended and answering is locked. {submitting ? 'Submitting your saved answers now…' : 'Your saved answers are ready to submit.'}
            </p>
            {!submitting && (
              <Button className="mt-5 w-full" onClick={() => void finish(true)}>
                Submit saved answers
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
