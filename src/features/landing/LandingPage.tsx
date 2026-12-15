import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Bell,
  CalendarClock,
  GraduationCap,
  Image as ImageIcon,
  Lock,
  MonitorSmartphone,
  Moon,
  ShieldCheck,
  Sun,
  Trophy,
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
import { useDocumentTitle, useMediaQuery } from '@/lib/hooks';
import { homeFor } from '@/features/shell/nav';

const STEPS: Array<{ title: string; text: string; icon: typeof GraduationCap }> = [
  { title: 'Create', text: 'Build an exam with any mix of question types, set the timer, deadline and when answers unlock.', icon: GraduationCap },
  { title: 'Share', text: 'Assign it to students by name or username, or copy one link. Add a password if you like.', icon: Lock },
  { title: 'Review', text: 'Objective questions mark themselves. Grade written work side by side with the model answer.', icon: ShieldCheck },
];

const FEATURES = [
  { icon: ImageIcon, title: '13 question types', text: 'MCQs, multiple answers, true/false, short, broad and photo answers, fill-in-the-blanks, numeric, matching, ordering, grids, mark-on-image and passages with sub-questions.' },
  { icon: CalendarClock, title: 'Timers, deadlines and windows', text: 'The clock starts when a student begins and ends exactly on time. Open and close dates keep exams in order.' },
  { icon: Bell, title: 'Assign or share a link', text: 'Search students by username, name or ID, or drop a link. Password-protect a link whenever you need to.' },
  { icon: Trophy, title: 'Leaderboards and analytics', text: "Per-exam ranks, most-missed questions and each student's overall performance at a glance." },
  { icon: Lock, title: 'Answers stay hidden', text: 'Correct answers are released only when you say so: after finishing, after the deadline, after review, or never.' },
  { icon: MonitorSmartphone, title: 'Web and Android', text: 'The same exams everywhere. A link opens in the browser on a PC or in the app on a phone.' },
] as const;

export function LandingPage() {
  useDocumentTitle();
  const status = useAuth((s) => s.status);
  const record = useAuth((s) => s.record);
  const isDark = useTheme((s) => s.isDark);
  const toggle = useTheme((s) => s.toggle);
  const reduce = useMediaQuery('(prefers-reduced-motion: reduce)');
  const navigate = useNavigate();
  const go = (to: string) => navigate(to);

  useEffect(() => {
    if (status === 'ready') navigate(homeFor(record?.role), { replace: true });
  }, [status, record?.role, navigate]);

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="sticky top-0 z-40 border-b border-line/60 bg-background/80 backdrop-blur-md safe-top">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5 lg:px-8">
          <Link to="/" aria-label="QnSolv home">
            <Logo />
          </Link>
          <nav className="hidden items-center gap-7 text-sm font-medium text-muted md:flex">
            <a href="#features" className="transition-colors hover:text-foreground">Features</a>
            <a href="#how" className="transition-colors hover:text-foreground">How it works</a>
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
          <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: 'radial-gradient(60% 50% at 50% 0%, var(--surface-2) 0%, transparent 70%)' }} />
          <div className="relative mx-auto flex max-w-6xl flex-col items-center px-5 pt-16 pb-20 text-center sm:pt-24 lg:px-8">
            <AnimatePresence>
              {!reduce && (
                <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 220, damping: 18, delay: 0.1 }}>
                  <LogoMark size={72} className="text-foreground" />
                </motion.div>
              )}
            </AnimatePresence>
            <motion.h1
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1], delay: 0.2 }}
              className="mt-7 max-w-3xl text-[40px] leading-[1.05] font-semibold tracking-[-0.04em] text-foreground sm:text-6xl lg:text-7xl"
            >
              Questions, <span className="text-muted">solved.</span>
            </motion.h1>
            <motion.p initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.32 }} className="mt-6 max-w-xl text-base leading-7 text-muted sm:text-lg">
              Teachers share exams. Students answer them. Timers, marks, leaderboards and results — handled quietly, on the web and on Android.
            </motion.p>
            <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.42 }} className="mt-9 flex flex-wrap items-center justify-center gap-3">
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
            <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.6 }} className="mt-5 text-xs text-muted">
              Free for teachers and students · Google or email sign-in
            </motion.p>
          </div>
        </section>

        {/* ───── Product preview ───── */}
        <section className="border-y border-line bg-surface-2/50">
          <div className="mx-auto max-w-6xl px-5 py-16 lg:px-8">
            <motion.div initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-80px' }} transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }} className="mx-auto max-w-4xl overflow-hidden rounded-2xl border border-line bg-surface shadow-float">
              <div className="flex items-center gap-1.5 border-b border-line px-4 py-3">
                <span className="size-2.5 rounded-full bg-surface-3" />
                <span className="size-2.5 rounded-full bg-surface-3" />
                <span className="size-2.5 rounded-full bg-surface-3" />
                <span className="ml-3 hidden rounded-md bg-surface-2 px-3 py-1 text-xs text-muted sm:block">qnsolv.app · Physics Midterm</span>
              </div>
              <div className="grid gap-6 p-5 sm:grid-cols-[1fr_260px] sm:p-7">
                <div>
                  <div className="flex items-center gap-2">
                    <Badge tone="info">Question 4 of 20</Badge>
                    <span className="ml-auto font-mono text-sm font-semibold text-foreground tabular">18:42</span>
                  </div>
                  <p className="mt-4 text-[15px] leading-7 text-foreground">Which of the following is a vector quantity?</p>
                  <ul className="mt-4 space-y-2">
                    {['Mass', 'Temperature', 'Velocity', 'Speed'].map((option, i) => (
                      <li key={option} className={`flex items-center gap-3 rounded-lg border px-3.5 py-2.5 text-sm ${i === 2 ? 'border-foreground bg-surface-2' : 'border-line'}`}>
                        <span className="grid size-5 place-items-center rounded-full border border-line-strong text-[11px] font-medium text-muted">{String.fromCharCode(65 + i)}</span>
                        {option}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-xl border border-line bg-surface-2/60 p-4">
                  <p className="text-xs font-medium text-muted uppercase">Leaderboard</p>
                  <ul className="mt-3 space-y-3">
                    {[
                      ['Nusrat J.', '98%'],
                      ['Tanvir A.', '95%'],
                      ['Mim A.', '91%'],
                    ].map(([name, score], i) => (
                      <li key={name} className="flex items-center gap-3 text-sm">
                        <span className="w-4 text-xs font-semibold text-muted tabular">{i + 1}</span>
                        <Avatar name={name} size="xs" />
                        <span className="flex-1 text-foreground">{name}</span>
                        <span className="font-medium text-foreground tabular">{score}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </motion.div>
          </div>
        </section>

        {/* ───── Features ───── */}
        <section id="features" className="mx-auto max-w-6xl px-5 py-20 lg:px-8">
          <h2 className="text-center text-3xl font-semibold tracking-[-0.03em] text-foreground sm:text-4xl">Everything an exam needs. Nothing it doesn't.</h2>
          <p className="mx-auto mt-3 max-w-xl text-center text-[15px] leading-7 text-muted">Built by studying what the best exam tools do right, then keeping only what teachers and students actually use.</p>
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feature, i) => (
              <motion.div
                key={feature.title}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '-60px' }}
                transition={{ duration: 0.45, delay: (i % 3) * 0.07, ease: 'easeOut' }}
                className="rounded-2xl border border-line bg-surface p-6 shadow-card"
              >
                <span className="grid size-10 place-items-center rounded-xl bg-surface-2 text-foreground [&_svg]:size-5">
                  <feature.icon aria-hidden strokeWidth={1.75} />
                </span>
                <h3 className="mt-4 text-[15px] font-semibold text-foreground">{feature.title}</h3>
                <p className="mt-1.5 text-sm leading-6 text-muted">{feature.text}</p>
              </motion.div>
            ))}
          </div>
        </section>

        {/* ───── How it works ───── */}
        <section id="how" className="border-y border-line bg-surface-2/50">
          <div className="mx-auto max-w-6xl px-5 py-20 lg:px-8">
            <div className="grid gap-10 lg:grid-cols-[1fr_1.2fr] lg:items-center">
              <div>
                <h2 className="text-3xl font-semibold tracking-[-0.03em] text-foreground sm:text-4xl">From question to result in three steps</h2>
                <p className="mt-3 text-[15px] leading-7 text-muted">No classes to set up, no codes to type. Sign in and start.</p>
              </div>
              <ol className="space-y-3">
                {STEPS.map(({ title, text, icon: Icon }, i) => {
                  return (
                    <li key={String(title)} className="flex gap-4 rounded-2xl border border-line bg-surface p-5">
                      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-ink text-sm font-semibold text-ink-foreground">{i + 1}</span>
                      <div>
                        <p className="flex items-center gap-2 text-[15px] font-semibold text-foreground">
                          {title} <Icon className="size-4 text-muted" aria-hidden />
                        </p>
                        <p className="mt-1 text-sm leading-6 text-muted">{text}</p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>
          </div>
        </section>

        {/* ───── Closing ───── */}
        <section className="mx-auto max-w-6xl px-5 py-20 text-center lg:px-8">
          <h2 className="text-3xl font-semibold tracking-[-0.03em] text-foreground sm:text-4xl">Ready when you are.</h2>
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
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-5 py-8 text-sm text-muted sm:flex-row lg:px-8">
          <Logo size="sm" />
          <p>© {new Date().getFullYear()} QnSolv · v{APP_VERSION}</p>
          <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 font-medium transition-colors hover:text-foreground">
            <GithubIcon className="size-4" /> GitHub
          </a>
        </div>
      </footer>
    </div>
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
