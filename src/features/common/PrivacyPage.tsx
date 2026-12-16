import { Link } from 'react-router-dom';
import { LogoMark } from '@/components/brand/Logo';
import { usePageMeta } from '@/lib/seo';

const UPDATED = '15 December 2026';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="text-base font-semibold tracking-[-0.01em] text-foreground">{title}</h2>
      <div className="mt-2 space-y-2 text-sm leading-6 text-muted">{children}</div>
    </section>
  );
}

export function PrivacyPage() {
  usePageMeta({
    title: 'QnSolv privacy policy — what we collect and why',
    description:
      'How QnSolv handles your data: account details, exam content and photos, what is stored, who can see it, and the control you have over it. Free online exam platform.',
    path: '/privacy',
  });
  return (
    <div className="mx-auto max-w-2xl px-6 py-16">
      <Link to="/" className="inline-flex items-center gap-2 text-foreground">
        <LogoMark size={28} />
        <span className="text-lg font-semibold tracking-[-0.02em]">QnSolv</span>
      </Link>
      <h1 className="mt-8 text-2xl font-semibold tracking-[-0.02em] text-foreground">Privacy policy</h1>
      <p className="mt-2 text-xs text-muted">Last updated: {UPDATED}</p>
      <p className="mt-6 text-sm leading-6 text-muted">
        QnSolv (&ldquo;the app&rdquo;, available at qnsolv.vercel.app and as an Android app) lets teachers build exams
        and students answer them. This policy explains what we collect, why, and the control you have over it.
      </p>

      <Section title="What we collect">
        <p>
          <strong className="text-foreground">Account information.</strong> Your name, username, email address and,
          if you choose to add one, a profile photo. If you sign in with Google, Google shares your name, email
          address and profile picture with us — nothing else (no contacts, no Drive, no Gmail).
        </p>
        <p>
          <strong className="text-foreground">Exam content.</strong> Questions, passages, answer keys and settings
          that teachers create, and the answers, scores and submission timestamps that students produce.
        </p>
        <p>
          <strong className="text-foreground">Technical data.</strong> Standard sign-in and security records kept by
          our authentication provider (Firebase), such as sign-in time and device/browser identifiers used to keep
          your session safe.
        </p>
      </Section>

      <Section title="How we use it">
        <p>
          To run the service: authenticate you, deliver exams, grade submissions, show results and leaderboards to
          the teacher of that exam, and send in-app notifications about exams you take part in. We do not sell your
          data, show ads, or use it for profiling or automated decisions about you.
        </p>
      </Section>

      <Section title="Who can see it">
        <p>
          Teachers see the name/username, answers and scores of students who join their exams. Students see their
          own results and, where the teacher enables it, a leaderboard with names and scores. Other than that, your
          data is private to you. Data is stored in Google Firebase (Firestore) with access restricted by security
          rules; only the app&rsquo;s servers and the people described above can read it.
        </p>
      </Section>

      <Section title="Retention and deletion">
        <p>
          We keep your data while your account exists. You can delete your account at any time in Settings →
          Delete account, which removes your profile and sign-in record. Exam submissions may remain visible to the
          exam&rsquo;s teacher as part of their class records; email us if you want those removed too.
        </p>
      </Section>

      <Section title="Contact">
        <p>
          Questions or data requests: <a className="text-foreground underline" href="mailto:sishishir182@gmail.com">sishishir182@gmail.com</a>.
        </p>
      </Section>

      <p className="mt-10 text-xs text-muted">
        <Link to="/" className="underline">Back to QnSolv</Link>
      </p>
    </div>
  );
}

export default PrivacyPage;