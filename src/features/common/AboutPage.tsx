import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, ChartColumn, ClipboardCheck, Download, FileText, ShieldCheck, Timer, Trophy } from 'lucide-react';
import { APP_NAME } from '@shared/constants';
import { APP_VERSION, GITHUB_ISSUES_URL, GITHUB_URL, isNative, platformName } from '@/platform';
import { useUpdate } from '@/lib/update';
import { openExternal } from '@/lib/share';
import { GithubIcon } from '@/components/brand/BrandIcons';
import { Logo } from '@/components/brand/Logo';
import { Badge } from '@/components/ui/Badge';
import { Button, buttonLinkClass } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { PageHeader } from '@/components/kit/PageHeader';
import { useDocumentTitle } from '@/lib/hooks';

const FEATURES = [
  { icon: FileText, title: '13 question types', text: 'MCQ, written, numeric, matching, ordering, hotspots, passages and more — with images.' },
  { icon: Timer, title: 'Server-enforced timing', text: 'The clock lives on the server, so closing the tab never buys extra time.' },
  { icon: ClipboardCheck, title: 'Fair marking', text: 'Objective answers grade themselves; written answers get your marks and comments.' },
  { icon: Trophy, title: 'Leaderboards', text: 'Class rankings you control — live, after the deadline, or hidden entirely.' },
  { icon: ChartColumn, title: 'Analytics', text: 'Attempts, averages, pass rates and the questions your class finds hardest.' },
  { icon: ShieldCheck, title: 'Private by design', text: 'Correct answers live in a separate key the server releases only when you allow it.' },
];

export function AboutPage() {
  useDocumentTitle('About');
  const check = useUpdate((s) => s.check);
  const available = useUpdate((s) => s.available);
  const release = useUpdate((s) => s.release);

  useEffect(() => {
    void check();
  }, [check]);

  return (
    <>
      <PageHeader title={`About ${APP_NAME}`} description="Questions, solved." />

      <Card>
        <CardContent className="flex flex-col items-start gap-5 p-6 sm:flex-row sm:items-center">
          <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-ink text-ink-foreground">
            <Logo size="md" showText={false} className="text-ink-foreground [&_svg]:size-9" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-semibold tracking-[-0.02em] text-foreground">{APP_NAME}</h2>
              <Badge>v{APP_VERSION}</Badge>
              <Badge tone="neutral">{platformName}</Badge>
              {available && release && <Badge tone="success" dot>v{release.version} available</Badge>}
            </div>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
              {APP_NAME} is a calm, black-and-white exam workspace. Teachers build exams in minutes, share them with a link or a
              class list, and mark written answers with ease. Students answer under a fair, server-enforced clock and get
              clear results — on the web or in the Android app, from one code base.
            </p>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map((feature) => (
          <Card key={feature.title} className="p-4">
            <span className="grid size-9 place-items-center rounded-lg bg-surface-3 text-foreground [&_svg]:size-[18px]">
              <feature.icon aria-hidden />
            </span>
            <h3 className="mt-3 text-sm font-semibold text-foreground">{feature.title}</h3>
            <p className="mt-1 text-[13px] leading-5 text-muted">{feature.text}</p>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Get the app</CardTitle>
              <CardDescription>
                {isNative ? 'You are running the installed app.' : 'Install QnSolv on your phone, or keep using the browser.'}
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Link to="/download" className={buttonLinkClass('primary', 'md')}>
              <Download aria-hidden /> Download page
            </Link>
            {available && (
              <Link to="/settings" className={buttonLinkClass('secondary', 'md')}>
                Update in settings
              </Link>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Open source</CardTitle>
              <CardDescription>Read the code, report a bug, or follow along.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => openExternal(GITHUB_URL)}>
              <GithubIcon /> GitHub <ArrowUpRight aria-hidden />
            </Button>
            <Button variant="ghost" onClick={() => openExternal(GITHUB_ISSUES_URL)}>
              Report an issue <ArrowUpRight aria-hidden />
            </Button>
          </CardContent>
        </Card>
      </div>

      <p className="text-xs leading-5 text-muted-2">
        Made with care for teachers and students. Your data stays yours: delete your account any time from Settings and
        everything tied to it is removed.
      </p>
    </>
  );
}

export default AboutPage;