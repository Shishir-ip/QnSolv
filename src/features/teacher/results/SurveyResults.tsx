/* Survey results: response counts and per-question distributions — no marks, no pass/fail. */
import { useMemo, type ReactNode } from 'react';
import { BarChart3, MessageSquareText } from 'lucide-react';
import type { Answer, Question, Submission } from '@shared/types';
import { flattenForAttempt, isAnswered } from '@shared/questions';
import { Card, StatCard } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/Navigation';
import { LETTERS, QuestionImages, RichText, typeLabel } from '@/components/exam';
import { formatNumber, formatPercent, pluralize } from '@/lib/format';
import { FadeUp } from '../lib/ui';

interface SurveyResultsProps {
  questions: Question[];
  subs: Submission[];
}

/** Count how many respondents picked each option of a choice question. */
function choiceCounts(q: Question, answers: Answer[]): { id: string; text: string; count: number }[] {
  const options = q.type === 'mcq' || q.type === 'multi' ? q.options : [];
  return options.map((opt) => ({
    id: opt.id,
    text: opt.text,
    count: answers.filter((a) => a.kind === 'choice' && a.optionIds.includes(opt.id)).length,
  }));
}

function Bar({ label, count, total, letter }: { label: string; count: number; total: number; letter?: string }) {
  const pct = total > 0 ? Math.round((count / total) * 100) : 0;
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="min-w-0 flex-1 truncate text-foreground">
          {letter && <span className="mr-1.5 font-semibold text-muted">{letter}</span>}
          {label}
        </span>
        <span className="shrink-0 text-xs text-muted tabular">
          {formatNumber(count)} · {pct}%
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-surface-2">
        <div className="h-full rounded-full bg-foreground/70 transition-[width] duration-500" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function TextResponses({ q, subs }: { q: Question; subs: Submission[] }) {
  const rows = subs
    .map((s) => {
      const a = s.answers[q.id];
      if (!a) return null;
      const text = a.kind === 'text' || a.kind === 'long' ? a.text : a.kind === 'numeric' ? a.text : a.kind === 'fill' ? a.blanks.filter(Boolean).join(' · ') : '';
      const images = a.kind === 'text' || a.kind === 'long' || a.kind === 'upload' || a.kind === 'fill' || a.kind === 'numeric' ? (a.images ?? []) : [];
      return { text: text.trim(), images, name: s.student.name || 'Anonymous' };
    })
    .filter((row): row is { text: string; images: string[]; name: string } => row !== null && (row.text.length > 0 || row.images.length > 0));
  if (rows.length === 0) return <p className="text-sm text-muted">No written responses yet.</p>;
  return (
    <ul className="space-y-2.5">
      {rows.slice(0, 50).map((row, i) => (
        <li key={i} className="rounded-lg border border-line bg-surface-2/50 p-3">
          <p className="text-xs font-semibold text-muted">{row.name}</p>
          {row.text && <p className="mt-1 text-sm leading-6 text-foreground whitespace-pre-wrap">{row.text}</p>}
          {row.images.length > 0 && <QuestionImages images={row.images} className="mt-2" />}
        </li>
      ))}
      {rows.length > 50 && <p className="text-xs text-muted">Showing the first 50 of {formatNumber(rows.length)} responses.</p>}
    </ul>
  );
}

function QuestionCard({ q, subs, index }: { q: Question; subs: Submission[]; index: number }) {
  const answers = subs.map((s) => s.answers[q.id]).filter((a): a is Answer => Boolean(a));
  const answered = answers.filter((a) => isAnswered(q, a)).length;
  const total = subs.length;

  let body: ReactNode;
  if (q.type === 'mcq' || q.type === 'multi') {
    const counts = choiceCounts(q, answers);
    body = (
      <div className="space-y-2.5">
        {counts.map((c, i) => (
          <Bar key={c.id} label={c.text || `Option ${i + 1}`} count={c.count} total={total} letter={LETTERS[i]} />
        ))}
      </div>
    );
  } else if (q.type === 'boolean') {
    const yes = answers.filter((a) => a.kind === 'boolean' && a.value).length;
    const no = answers.filter((a) => a.kind === 'boolean' && !a.value).length;
    body = (
      <div className="space-y-2.5">
        <Bar label="True / Yes" count={yes} total={total} />
        <Bar label="False / No" count={no} total={total} />
      </div>
    );
  } else if (q.type === 'short' || q.type === 'long' || q.type === 'numeric' || q.type === 'fill' || q.type === 'upload') {
    body = <TextResponses q={q} subs={subs} />;
  } else {
    body = (
      <p className="text-sm text-muted">
        {formatNumber(answered)} {pluralize(answered, 'response')} recorded for this {typeLabel(q).toLowerCase()} question. Open individual responses from the Responses tab to see each one.
      </p>
    );
  }

  return (
    <FadeUp index={index}>
      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="mb-1 text-xs font-medium text-muted">
              {index + 1} · {typeLabel(q)}
            </p>
            <RichText text={q.statement} />
            <QuestionImages images={q.images} className="mt-2" />
          </div>
          <span className="shrink-0 rounded-full border border-line bg-surface-2 px-2.5 py-1 text-xs font-semibold text-muted tabular">
            {formatNumber(answered)}/{formatNumber(total)} answered
          </span>
        </div>
        {body}
      </Card>
    </FadeUp>
  );
}

export function SurveyResults({ questions, subs }: SurveyResultsProps) {
  const flat = useMemo(() => flattenForAttempt(questions), [questions]);
  const submitted = useMemo(() => subs.filter((s) => s.status !== 'inProgress'), [subs]);
  const inProgress = subs.length - submitted.length;
  const completion = useMemo(() => {
    if (submitted.length === 0 || flat.length === 0) return null;
    const sum = submitted.reduce((acc, s) => acc + flat.filter((q) => isAnswered(q, s.answers[q.id])).length, 0);
    return Math.round((sum / (submitted.length * flat.length)) * 100);
  }, [submitted, flat]);

  if (flat.length === 0) {
    return <EmptyState icon={BarChart3} title="No questions yet" description="Add questions to this survey to start collecting responses." />;
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <StatCard label="Responses" value={formatNumber(submitted.length)} hint={inProgress > 0 ? `${formatNumber(inProgress)} in progress` : 'Every submitted response'} icon={MessageSquareText} />
        <StatCard label="Questions" value={formatNumber(flat.length)} hint="Each response covers these" />
        <StatCard
          label="Completion"
          value={completion === null ? '—' : formatPercent(completion)}
          hint={completion === null ? 'No responses yet' : 'Average share of questions answered'}
          tone="success"
        />
      </div>
      {submitted.length === 0 ? (
        <EmptyState icon={BarChart3} title="No responses yet" description="Share the survey link — results appear here as people respond." />
      ) : (
        <div className="space-y-4">
          {flat.map((q, i) => (
            <QuestionCard key={q.id} q={q} subs={submitted} index={i} />
          ))}
        </div>
      )}
    </div>
  );
}
