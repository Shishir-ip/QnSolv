import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  ArrowRight,
  Bell,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronRight,
  EyeOff,
  GraduationCap,
  Image as ImageIcon,
  Lock,
  MonitorSmartphone,
  Moon,
  ShieldCheck,
  Sun,
  Trophy,
  X,
} from 'lucide-react';
import { Logo, LogoMark } from '@/components/brand/Logo';
import { GithubIcon } from '@/components/brand/BrandIcons';
import { Button, buttonLinkClass } from '@/components/ui/Button';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { useTheme } from '@/stores/themeStore';
import { useAuth } from '@/stores/authStore';
import { APP_VERSION, GITHUB_URL, isNative } from '@/platform';
import { apiGet } from '@/api/client';
import { usePageMeta } from '@/lib/seo';
import { homeFor } from '@/features/shell/nav';
import { cn } from '@/lib/cn';

const EASE = [0.22, 1, 0.36, 1] as const;

const STEPS = [
  { title: 'Create', text: 'Build an exam with any mix of question types, set the timer, deadline and when answers unlock.', icon: GraduationCap },
  { title: 'Share', text: 'Assign it to students by name or username, or copy one link. Add a password if you like.', icon: Lock },
  { title: 'Review', text: 'Objective questions mark themselves. Grade written work side by side with the model answer.', icon: ShieldCheck },
] as const;

const QUESTION_TYPES = [
  'Multiple choice', 'Multiple answers', 'True / False', 'Short answer', 'Broad answer',
  'Photo answers', 'Fill in the blanks', 'Numeric', 'Matching', 'Ordering', 'Grid', 'Mark on image', 'Passages',
];

const SHOWCASE = [
  {
    id: 'build',
    label: 'Build',
    icon: GraduationCap,
    img: '/landing/builder-questions.png',
    alt: 'The QnSolv exam builder with the question editor open',
    caption: 'A guided wizard walks you from details to publish — and flags anything you missed before students ever see it.',
  },
  {
    id: 'answer',
    label: 'Answer',
    icon: MonitorSmartphone,
    img: '/landing/runner.png',
    alt: 'A student answering an exam in the QnSolv runner',
    caption: 'One question at a time or a full list, a live timer, and photo attachments for written work — on any screen.',
  },
  {
    id: 'grade',
    label: 'Grade',
    icon: ShieldCheck,
    img: '/landing/grading.png',
    alt: 'A teacher grading a submission with Correct, Half and Wrong marks',
    caption: 'Objective questions mark themselves. Written work gets Correct / Half / Wrong with the model answer beside it.',
  },
] as const;

const FAQ = [
  {
    q: 'What is QnSolv?',
    a: 'QnSolv is a free online exam platform for teachers and students. Teachers build timed exams with 13 question types and share them by link or assign them to students. Students answer on the web or the Android app and get marks, leaderboards and results.',
  },
  {
    q: 'Is QnSolv free?',
    a: 'Yes. Creating exams, taking them, grading, leaderboards and analytics are free for teachers and students, on the website and in the Android app.',
  },
  {
    q: 'What question types does QnSolv support?',
    a: 'Multiple choice, multiple answers, true/false, short answer, broad written answers, photo answers, fill in the blanks, numeric, matching, ordering, grid, mark on image, and passages with sub-questions.',
  },
  {
    q: 'How do students join an exam?',
    a: 'The teacher shares one link (optionally password-protected) or assigns the exam to students by name or username. Students sign in, open the exam and start; the timer runs per attempt.',
  },
  {
    q: 'How are exams graded?',
    a: 'Objective questions are marked automatically on submit. Written and photo answers are reviewed by the teacher with Correct, Half or Wrong marks beside the model answer.',
  },
  {
    q: 'Does QnSolv work on phones and tablets?',
    a: 'Yes. The website adapts to any screen and a native Android app is available. One account keeps exams, attempts and results in sync across devices.',
  },
] as const;

function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div className="mx-auto mt-10 max-w-3xl divide-y divide-line rounded-2xl border border-line bg-surface shadow-card">
      {FAQ.map(({ q, a }, i) => {
        const isOpen = open === i;
        return (
          <div key={q}>
            <h3>
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpen(isOpen ? null : i)}
                className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-[15px] font-medium text-foreground transition-colors hover:bg-surface-2/60 sm:px-6"
              >
                {q}
                <ChevronDown aria-hidden className={cn('size-4 shrink-0 text-muted transition-transform duration-300', isOpen && 'rotate-180')} />
              </button>
            </h3>
            <AnimatePresence initial={false}>
              {isOpen && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.28, ease: EASE }}
                  className="overflow-hidden"
                >
                  <p className="px-5 pb-5 text-sm leading-6 text-muted sm:px-6">{a}</p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
}

/* ── Live demo exam (hero) ─────────────────────────────────────────── */

const DEMO_QUESTIONS = [
  {
    prompt: 'Which of the following is a vector quantity?',
    options: ['Mass', 'Temperature', 'Velocity', 'Speed'],
    answer: 2,
    explain: 'Velocity has both magnitude and direction — that is what makes it a vector.',
  },
  {
    prompt: '7 × 8 = ?',
    options: ['54', '56', '64', '48'],
    answer: 1,
    explain: '7 × 8 = 56.',
  },
  {
    prompt: 'Water boils at 100 °C at sea level.',
    options: ['True', 'False'],
    answer: 0,
    explain: 'At standard atmospheric pressure, water boils at 100 °C.',
  },
];

function formatClock(total: number) {
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function DemoExam() {
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [seconds, setSeconds] = useState(18 * 60 + 42);

  useEffect(() => {
    const t = setInterval(() => setSeconds((s) => (s > 0 ? s - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, []);

  const q = DEMO_QUESTIONS[idx];
  const revealed = picked !== null;
  const correct = revealed && picked === q.answer;

  const next = () => {
    setPicked(null);
    setIdx((i) => (i + 1) % DEMO_QUESTIONS.length);
  };

  return (
    <div className="relative z-10 overflow-hidden rounded-2xl border border-line bg-surface text-left shadow-float">
      <div className="flex items-center gap-1.5 border-b border-line px-4 py-3">
        <span className="size-2.5 rounded-full bg-surface-3" />
        <span className="size-2.5 rounded-full bg-surface-3" />
        <span className="size-2.5 rounded-full bg-surface-3" />
        <span className="ml-3 hidden rounded-md bg-surface-2 px-3 py-1 text-xs text-muted sm:block">qnsolv.app · Physics Midterm</span>
        <span className="ml-auto font-mono text-sm font-semibold text-foreground tabular">{formatClock(seconds)}</span>
      </div>
      <div className="p-5 sm:p-7">
        <div className="flex items-center gap-2">
          <Badge tone="info">Question {idx + 1} of {DEMO_QUESTIONS.length}</Badge>
          <div className="ml-auto flex items-center gap-1.5" aria-hidden>
            {DEMO_QUESTIONS.map((_, i) => (
              <span
                key={i}
                className={cn(
                  'size-2.5 rounded-full transition-colors duration-300',
                  i < idx || (i === idx && revealed) ? 'bg-success' : i === idx ? 'bg-ink' : 'border border-line-strong',
                )}
              />
            ))}
          </div>
        </div>
        <AnimatePresence mode="wait">
          <motion.div
            key={idx}
            initial={{ opacity: 0, x: 14 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -14 }}
            transition={{ duration: 0.28, ease: EASE }}
          >
            <p className="mt-4 text-[15px] leading-7 font-medium text-foreground">{q.prompt}</p>
            <ul className="mt-4 space-y-2">
              {q.options.map((option, i) => {
                const isAnswer = i === q.answer;
                const isPicked = i === picked;
                return (
                  <li key={option}>
                    <button
                      type="button"
                      onClick={() => !revealed && setPicked(i)}
                      aria-pressed={isPicked}
                      disabled={revealed}
                      className={cn(
                        'flex w-full items-center gap-3 rounded-lg border px-3.5 py-2.5 text-sm transition-all duration-200',
                        !revealed && 'border-line hover:border-line-strong hover:bg-surface-2 active:scale-[0.99]',
                        revealed && isAnswer && 'border-success bg-success-soft',
                        revealed && isPicked && !isAnswer && 'border-danger bg-danger-soft',
                        revealed && !isPicked && !isAnswer && 'border-line opacity-60',
                      )}
                    >
                      <span
                        className={cn(
                          'grid size-5 shrink-0 place-items-center rounded-full border text-[11px] font-medium',
                          revealed && isAnswer ? 'border-success bg-success text-white' : revealed && isPicked ? 'border-danger bg-danger text-white' : 'border-line-strong text-muted',
                        )}
                      >
                        {revealed && isAnswer ? <Check className="size-3" aria-hidden /> : revealed && isPicked ? <X className="size-3" aria-hidden /> : String.fromCharCode(65 + i)}
                      </span>
                      <span className="text-foreground">{option}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </motion.div>
        </AnimatePresence>
        <div className="mt-4 flex min-h-10 items-center gap-3">
          <AnimatePresence mode="wait">
            {revealed ? (
              <motion.div
                key={`feedback-${idx}`}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.25 }}
                className="flex flex-1 flex-wrap items-center gap-x-3 gap-y-1"
              >
                <Badge tone={correct ? 'success' : 'danger'} dot>
                  {correct ? 'Correct — nicely done' : `Not quite — the answer is ${String.fromCharCode(65 + q.answer)}`}
                </Badge>
                <span className="text-xs leading-5 text-muted">{q.explain}</span>
                <Button size="sm" variant="secondary" className="ml-auto" onClick={next}>
                  Next question <ChevronRight />
                </Button>
              </motion.div>
            ) : (
              <motion.p key={`hint-${idx}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="text-xs text-muted">
                Tap an option — this card works like the real exam.
              </motion.p>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

/* ── Page ──────────────────────────────────────────────────────────── */

export function LandingPage() {
  usePageMeta({
    title: 'QnSolv — Free Online Exam Platform & MCQ Test Maker',
    description:
      'QnSolv is a free online exam platform: teachers build timed MCQ, written and photo-answer exams, students solve them with auto-grading, live leaderboards and results. Web + Android app.',
    path: '/',
  });
  const status = useAuth((s) => s.status);
  const record = useAuth((s) => s.record);
  const isDark = useTheme((s) => s.isDark);
  const toggle = useTheme((s) => s.toggle);
  const navigate = useNavigate();
  const go = (to: string) => navigate(to);
  const [tab, setTab] = useState<(typeof SHOWCASE)[number]['id']>('build');
  const active = SHOWCASE.find((s) => s.id === tab) ?? SHOWCASE[0];

  useEffect(() => {
    if (status === 'ready') navigate(homeFor(record?.role), { replace: true });
  }, [status, record?.role, navigate]);

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-dvh bg-background text-foreground">
        <header className="sticky top-0 z-40 border-b border-line/60 bg-background/80 backdrop-blur-md safe-top">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5 lg:px-8">
            <Link to="/" aria-label="QnSolv home">
              <Logo />
            </Link>
            <nav className="hidden items-center gap-7 text-sm font-medium text-muted md:flex">
              <a href="#features" className="transition-colors hover:text-foreground">Features</a>
              <a href="#how" className="transition-colors hover:text-foreground">How it works</a>
              <a href="#faq" className="transition-colors hover:text-foreground">FAQ</a>
              <Link to="/download" className="transition-colors hover:text-foreground">Get the app</Link>
            </nav>
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="icon-sm" aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'} onClick={toggle} className="text-muted hover:text-foreground">
                {isDark ? <Sun /> : <Moon />}
              </Button>
              <Button variant="ghost" className="hidden sm:inline-flex" onClick={() => go('/login')}>
                Sign in
              </Button>
              <Button onClick={() => go('/signup')}>Get started</Button>
            </div>
          </div>
        </header>

        <main>
          {/* ───── Hero ───── */}
          <section className="relative overflow-hidden">
            <div aria-hidden className="pointer-events-none absolute inset-0 bg-dot-grid opacity-70 [mask-image:radial-gradient(75%_60%_at_50%_0%,black,transparent)]" />
            <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: 'radial-gradient(60% 50% at 50% 0%, var(--surface-2) 0%, transparent 70%)' }} />
            <div className="relative mx-auto flex max-w-6xl flex-col items-center px-5 pt-14 pb-16 text-center sm:pt-20 lg:px-8">
              <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
                <span className="inline-flex h-7 items-center gap-2 rounded-full border border-line bg-surface/80 px-3.5 text-xs font-medium text-muted backdrop-blur">
                  <span className="size-1.5 rounded-full bg-success" aria-hidden />
                  Free for teachers and students · Web + Android
                </span>
              </motion.div>
              <motion.h1
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, ease: EASE, delay: 0.1 }}
                className="mt-6 max-w-3xl text-[40px] leading-[1.05] font-semibold tracking-[-0.04em] text-foreground sm:text-6xl lg:text-7xl"
              >
                <span className="sr-only">QnSolv — free online exam platform for teachers and students. </span>
                Questions,{' '}
                <span className="relative inline-block">
                  solved.
                  <motion.svg
                    aria-hidden
                    viewBox="0 0 200 12"
                    fill="none"
                    className="absolute -bottom-2 left-0 h-3 w-full text-foreground sm:-bottom-3"
                    initial="hidden"
                    animate="visible"
                  >
                    <motion.path
                      d="M3 8 Q 100 -2 197 7"
                      stroke="currentColor"
                      strokeWidth="4"
                      strokeLinecap="round"
                      variants={{ hidden: { pathLength: 0, opacity: 0 }, visible: { pathLength: 1, opacity: 1 } }}
                      transition={{ delay: 0.7, duration: 0.7, ease: EASE }}
                    />
                  </motion.svg>
                </span>
              </motion.h1>
              <motion.p initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.22 }} className="mt-6 max-w-xl text-base leading-7 text-muted sm:text-lg">
                QnSolv is a free online exam platform. Teachers build and share timed exams — MCQs, written and photo answers. Students solve them with auto-grading, live leaderboards and results, on the web and on Android.
              </motion.p>
              <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.32 }} className="mt-8 flex flex-wrap items-center justify-center gap-3">
                <Button size="lg" onClick={() => go('/signup')}>
                  Create free account <ArrowRight />
                </Button>
                <Button size="lg" variant="secondary" onClick={() => go('/login')}>
                  Sign in
                </Button>
                {!isNative && (
                  <Link to="/download" className={buttonLinkClass('secondary', 'lg')}>
                    Get the Android app
                  </Link>
                )}
              </motion.div>

              {/* Live demo + floating cards */}
              <motion.div
                initial={{ opacity: 0, y: 28 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.7, ease: EASE, delay: 0.45 }}
                className="relative mt-14 w-full max-w-2xl"
              >
                <div aria-hidden className="pointer-events-none absolute -left-52 top-8 z-0 hidden w-48 -rotate-3 xl:block">
                  <div className="animate-float rounded-2xl border border-line bg-surface p-4 shadow-card">
                    <div className="flex items-center gap-2.5">
                      <Avatar name="Neymar jr." src="/landing/neymar.png" size="sm" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">Neymar jr.</p>
                        <p className="text-[11px] text-muted">Physics Midterm</p>
                      </div>
                    </div>
                    <div className="mt-3 flex items-center justify-between">
                      <Badge tone="success" dot>91%</Badge>
                      <span className="text-[11px] font-medium text-muted">Rank 3 of 48</span>
                    </div>
                  </div>
                </div>
                <div aria-hidden className="pointer-events-none absolute -right-52 bottom-6 z-0 hidden w-48 rotate-2 xl:block">
                  <div className="animate-float-late rounded-2xl border border-line bg-surface p-4 shadow-card">
                    <p className="text-[11px] font-medium text-muted uppercase">Live leaderboard</p>
                    <ul className="mt-2.5 space-y-2">
                      {[
                        ['Cristiano R.', '98%', true],
                        ['Lionel M.', '95%', false],
                        ['Neymar jr.', '91%', false],
                      ].map(([name, score, top]) => (
                        <li key={name as string} className="flex items-center gap-2 text-xs">
                          <span className={cn('flex-1 truncate', top ? 'font-semibold text-foreground' : 'text-muted')}>{name}</span>
                          <span className={cn('font-medium tabular', top ? 'text-success' : 'text-muted')}>{score}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
                <DemoExam />
                <p className="mt-4 text-xs text-muted">A real question card — try it. The full exam feels just like this.</p>
              </motion.div>
            </div>
          </section>

          {/* ───── Question-type marquee ───── */}
          <section aria-label="Supported question types" className="border-y border-line bg-surface-2/50 py-5">
            <div className="mask-fade-x overflow-hidden">
              <div className="animate-marquee flex w-max items-center gap-8 hover:[animation-play-state:paused]">
                {[0, 1].map((copy) => (
                  <div key={copy} aria-hidden={copy === 1} className="flex items-center gap-8">
                    {QUESTION_TYPES.map((type) => (
                      <span key={type} className="flex items-center gap-8 text-sm font-medium whitespace-nowrap text-muted">
                        {type}
                        <LogoMark size={12} className="text-line-strong" />
                      </span>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* ───── Product showcase ───── */}
          <section className="mx-auto max-w-6xl px-5 py-20 lg:px-8">
            <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-80px' }} transition={{ duration: 0.6, ease: EASE }} className="text-center">
              <h2 className="text-3xl font-semibold tracking-[-0.03em] text-foreground sm:text-4xl">See it in action</h2>
              <p className="mx-auto mt-3 max-w-lg text-[15px] leading-7 text-muted">Real screens from the product — build an exam, answer it, grade it.</p>
              <div className="mt-7 inline-flex items-center gap-1 rounded-full border border-line bg-surface p-1" role="tablist" aria-label="Product views">
                {SHOWCASE.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={tab === id}
                    onClick={() => setTab(id)}
                    className={cn(
                      'relative inline-flex h-9 items-center gap-2 rounded-full px-4 text-sm font-medium transition-colors duration-200 [&_svg]:size-4',
                      tab === id ? 'text-ink-foreground' : 'text-muted hover:text-foreground',
                    )}
                  >
                    {tab === id && (
                      <motion.span layoutId="showcase-pill" className="absolute inset-0 rounded-full bg-ink" transition={{ type: 'spring', stiffness: 400, damping: 32 }} />
                    )}
                    <span className="relative z-10 inline-flex items-center gap-2">
                      <Icon aria-hidden /> {label}
                    </span>
                  </button>
                ))}
              </div>
            </motion.div>
            <div className="relative mx-auto mt-10 max-w-4xl">
              <AnimatePresence mode="wait">
                <motion.figure
                  key={active.id}
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.32, ease: EASE }}
                  className="relative"
                >
                  <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-float">
                    <div className="flex items-center gap-1.5 border-b border-line px-4 py-3">
                      <span className="size-2.5 rounded-full bg-surface-3" />
                      <span className="size-2.5 rounded-full bg-surface-3" />
                      <span className="size-2.5 rounded-full bg-surface-3" />
                      <span className="ml-3 hidden rounded-md bg-surface-2 px-3 py-1 text-xs text-muted sm:block">qnsolv.app · {active.label}</span>
                    </div>
                    <img src={active.img} alt={active.alt} loading="lazy" className="aspect-[1280/800] w-full object-cover object-top" />
                  </div>
                  {active.id === 'answer' && (
                    <div aria-hidden className="absolute -right-6 -bottom-10 hidden w-40 rotate-2 rounded-[28px] border border-line bg-surface p-1.5 shadow-float lg:block">
                      <img src="/landing/mobile-runner.png" alt="" loading="lazy" className="w-full rounded-[22px]" />
                    </div>
                  )}
                  <figcaption className="mt-6 flex items-start justify-center gap-2.5 text-center text-sm leading-6 text-muted">
                    <active.icon className="mt-0.5 size-4 shrink-0" aria-hidden />
                    <span className="max-w-xl">{active.caption}</span>
                  </figcaption>
                </motion.figure>
              </AnimatePresence>
            </div>
          </section>

          {/* ───── Features ───── */}
          <section id="features" className="border-t border-line bg-surface-2/40">
            <div className="mx-auto max-w-6xl px-5 py-20 lg:px-8">
              <h2 className="text-center text-3xl font-semibold tracking-[-0.03em] text-foreground sm:text-4xl">Everything an exam needs. Nothing it doesn't.</h2>
              <p className="mx-auto mt-3 max-w-xl text-center text-[15px] leading-7 text-muted">Built by studying what the best exam tools do right, then keeping only what teachers and students actually use.</p>
              <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {/* 13 question types — wide card with type chips */}
                <motion.div
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: '-60px' }}
                  transition={{ duration: 0.45, ease: 'easeOut' }}
                  className="rounded-2xl border border-line bg-surface p-6 shadow-card transition-all duration-300 hover:-translate-y-1 hover:border-line-strong sm:col-span-2"
                >
                  <span className="grid size-10 place-items-center rounded-xl bg-surface-2 text-foreground [&_svg]:size-5">
                    <ImageIcon aria-hidden strokeWidth={1.75} />
                  </span>
                  <h3 className="mt-4 text-[15px] font-semibold text-foreground">13 question types</h3>
                  <p className="mt-1.5 text-sm leading-6 text-muted">From quick MCQs to passages with sub-questions and photos of handwritten work — mix them freely in one exam.</p>
                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {QUESTION_TYPES.map((type) => (
                      <span key={type} className="rounded-full border border-line bg-surface-2/60 px-2.5 py-1 text-xs font-medium text-muted transition-colors hover:border-line-strong hover:text-foreground">
                        {type}
                      </span>
                    ))}
                  </div>
                </motion.div>

                {/* Timers — animated countdown bar */}
                <motion.div
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: '-60px' }}
                  transition={{ duration: 0.45, delay: 0.07, ease: 'easeOut' }}
                  className="rounded-2xl border border-line bg-surface p-6 shadow-card transition-all duration-300 hover:-translate-y-1 hover:border-line-strong"
                >
                  <span className="grid size-10 place-items-center rounded-xl bg-surface-2 text-foreground [&_svg]:size-5">
                    <CalendarClock aria-hidden strokeWidth={1.75} />
                  </span>
                  <h3 className="mt-4 text-[15px] font-semibold text-foreground">Timers, deadlines and windows</h3>
                  <p className="mt-1.5 text-sm leading-6 text-muted">The clock starts when a student begins and ends exactly on time. Open and close dates keep exams in order.</p>
                  <div className="mt-4 rounded-xl border border-line bg-surface-2/60 p-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-muted">Time remaining</span>
                      <span className="font-mono font-semibold text-foreground tabular">18:42</span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-3">
                      <motion.div
                        initial={{ scaleX: 1 }}
                        whileInView={{ scaleX: 0.42 }}
                        viewport={{ once: true }}
                        transition={{ duration: 1.8, ease: 'easeInOut', delay: 0.3 }}
                        className="h-full w-full origin-left rounded-full bg-ink"
                      />
                    </div>
                  </div>
                </motion.div>

                {/* Assign / share */}
                <motion.div
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: '-60px' }}
                  transition={{ duration: 0.45, ease: 'easeOut' }}
                  className="rounded-2xl border border-line bg-surface p-6 shadow-card transition-all duration-300 hover:-translate-y-1 hover:border-line-strong"
                >
                  <span className="grid size-10 place-items-center rounded-xl bg-surface-2 text-foreground [&_svg]:size-5">
                    <Bell aria-hidden strokeWidth={1.75} />
                  </span>
                  <h3 className="mt-4 text-[15px] font-semibold text-foreground">Assign or share a link</h3>
                  <p className="mt-1.5 text-sm leading-6 text-muted">Search students by username, name or ID, or drop a link. Password-protect a link whenever you need to.</p>
                </motion.div>

                {/* Leaderboards — animated bars */}
                <motion.div
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: '-60px' }}
                  transition={{ duration: 0.45, delay: 0.07, ease: 'easeOut' }}
                  className="rounded-2xl border border-line bg-surface p-6 shadow-card transition-all duration-300 hover:-translate-y-1 hover:border-line-strong"
                >
                  <span className="grid size-10 place-items-center rounded-xl bg-surface-2 text-foreground [&_svg]:size-5">
                    <Trophy aria-hidden strokeWidth={1.75} />
                  </span>
                  <h3 className="mt-4 text-[15px] font-semibold text-foreground">Leaderboards and analytics</h3>
                  <p className="mt-1.5 text-sm leading-6 text-muted">Per-exam ranks, most-missed questions and each student's overall performance at a glance.</p>
                  <div className="mt-4 flex h-16 items-end gap-2 rounded-xl border border-line bg-surface-2/60 p-3" aria-hidden>
                    {[0.9, 0.62, 0.78, 0.45, 0.68].map((h, i) => (
                      <motion.div
                        key={i}
                        initial={{ scaleY: 0 }}
                        whileInView={{ scaleY: 1 }}
                        viewport={{ once: true }}
                        transition={{ duration: 0.6, delay: 0.2 + i * 0.09, ease: EASE }}
                        style={{ height: `${h * 100}%` }}
                        className={cn('w-full origin-bottom rounded-sm', i === 0 ? 'bg-ink' : 'bg-line-strong')}
                      />
                    ))}
                  </div>
                </motion.div>

                {/* Hidden answers */}
                <motion.div
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: '-60px' }}
                  transition={{ duration: 0.45, delay: 0.14, ease: 'easeOut' }}
                  className="rounded-2xl border border-line bg-surface p-6 shadow-card transition-all duration-300 hover:-translate-y-1 hover:border-line-strong"
                >
                  <span className="grid size-10 place-items-center rounded-xl bg-surface-2 text-foreground [&_svg]:size-5">
                    <EyeOff aria-hidden strokeWidth={1.75} />
                  </span>
                  <h3 className="mt-4 text-[15px] font-semibold text-foreground">Answers stay hidden</h3>
                  <p className="mt-1.5 text-sm leading-6 text-muted">Correct answers are released only when you say so: after finishing, after the deadline, after review, or never.</p>
                </motion.div>

                {/* Web + Android — full-width strip */}
                <motion.div
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: '-60px' }}
                  transition={{ duration: 0.45, ease: 'easeOut' }}
                  className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-6 shadow-card transition-all duration-300 hover:-translate-y-1 hover:border-line-strong sm:col-span-2 sm:flex-row sm:items-center lg:col-span-3"
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-2 text-foreground [&_svg]:size-5">
                    <MonitorSmartphone aria-hidden strokeWidth={1.75} />
                  </span>
                  <div className="flex-1">
                    <h3 className="text-[15px] font-semibold text-foreground">Web and Android</h3>
                    <p className="mt-1 text-sm leading-6 text-muted">The same exams everywhere. A link opens in the browser on a PC or in the app on a phone — one account, everything in sync.</p>
                  </div>
                  {!isNative && (
                    <Link to="/download" className={buttonLinkClass('secondary', 'md', 'shrink-0')}>
                      Get the app <ArrowRight />
                    </Link>
                  )}
                </motion.div>
              </div>
            </div>
          </section>

          {/* ───── How it works ───── */}
          <section id="how" className="border-t border-line">
            <div className="mx-auto max-w-6xl px-5 py-20 lg:px-8">
              <div className="text-center">
                <h2 className="text-3xl font-semibold tracking-[-0.03em] text-foreground sm:text-4xl">From question to result in three steps</h2>
                <p className="mx-auto mt-3 max-w-md text-[15px] leading-7 text-muted">No classes to set up, no codes to type. Sign in and start.</p>
              </div>
              <ol className="mt-12 grid gap-4 lg:grid-cols-3">
                {STEPS.map(({ title, text, icon: Icon }, i) => (
                  <motion.li
                    key={title}
                    initial={{ opacity: 0, y: 18 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, margin: '-60px' }}
                    transition={{ duration: 0.5, delay: i * 0.12, ease: EASE }}
                    className="relative rounded-2xl border border-line bg-surface p-6 shadow-card"
                  >
                    <div className="flex items-center gap-3">
                      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-ink text-sm font-semibold text-ink-foreground">{i + 1}</span>
                      <p className="flex items-center gap-2 text-[15px] font-semibold text-foreground">
                        {title} <Icon className="size-4 text-muted" aria-hidden />
                      </p>
                    </div>
                    <p className="mt-3 text-sm leading-6 text-muted">{text}</p>
                    {i < STEPS.length - 1 && (
                      <ChevronRight aria-hidden className="absolute top-1/2 -right-3.5 hidden size-5 -translate-y-1/2 text-line-strong lg:block" />
                    )}
                  </motion.li>
                ))}
              </ol>
            </div>
          </section>

          {/* ───── FAQ ───── */}
          <section id="faq" className="border-t border-line bg-surface-2/40">
            <div className="mx-auto max-w-6xl px-5 py-20 lg:px-8">
              <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-80px' }} transition={{ duration: 0.6, ease: EASE }} className="text-center">
                <h2 className="text-3xl font-semibold tracking-[-0.03em] text-foreground sm:text-4xl">Questions about QnSolv</h2>
                <p className="mx-auto mt-3 max-w-lg text-[15px] leading-7 text-muted">Everything teachers and students ask before their first exam.</p>
              </motion.div>
              <Faq />
            </div>
          </section>

          {/* ───── Closing ───── */}
          <section className="mx-auto max-w-6xl px-5 pt-20 pb-20 lg:px-8">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-80px' }}
              transition={{ duration: 0.6, ease: EASE }}
              className="relative overflow-hidden rounded-3xl border border-line bg-surface px-6 py-16 text-center shadow-card"
            >
              <div aria-hidden className="pointer-events-none absolute inset-0 bg-dot-grid opacity-60 [mask-image:radial-gradient(60%_80%_at_50%_50%,black,transparent)]" />
              <div className="relative">
                <LogoMark size={44} className="mx-auto text-foreground" />
                <h2 className="mt-5 text-3xl font-semibold tracking-[-0.03em] text-foreground sm:text-4xl">Ready when you are.</h2>
                <p className="mx-auto mt-3 max-w-md text-[15px] leading-7 text-muted">One account works on the website and in the Android app. Your exams follow you.</p>
                <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                  <Button size="lg" onClick={() => go('/signup')}>
                    Create free account <ArrowRight />
                  </Button>
                  {!isNative && (
                    <Link to="/download" className={buttonLinkClass('secondary', 'lg')}>
                      Download for Android
                    </Link>
                  )}
                </div>
              </div>
            </motion.div>
          </section>
        </main>

        <footer className="border-t border-line">
          <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-5 py-8 text-sm text-muted sm:flex-row lg:px-8">
            <Logo size="sm" />
            <p>© {new Date().getFullYear()} QnSolv · v{APP_VERSION}</p>
            <div className="flex items-center gap-5">
              <Link to="/download" className="font-medium transition-colors hover:text-foreground">Get the app</Link>
              <Link to="/privacy" className="font-medium transition-colors hover:text-foreground">Privacy</Link>
              <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 font-medium transition-colors hover:text-foreground">
                <GithubIcon className="size-4" /> GitHub
              </a>
            </div>
          </div>
        </footer>
      </div>
    </MotionConfig>
  );
}

export interface ReleaseInfo {
  version: string;
  notes: string;
  publishedAt: number;
  apkUrl: string | null;
  apkSize: number | null;
  pageUrl: string;
}

/** Latest published app release, cached in memory for the session. */
export function useLatestRelease() {
  const [release, setRelease] = useState<ReleaseInfo | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let cancelled = false;
    apiGet<ReleaseInfo>('/api/releases/latest')
      .then((data) => !cancelled && setRelease(data))
      .catch(() => undefined)
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);
  return { release, loading };
}