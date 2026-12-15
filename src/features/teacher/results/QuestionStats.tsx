/* Per-question analytics for one exam: how much of each question's marks the class earned. */
import { useMemo, useState } from 'react';
import { Layers } from 'lucide-react';
import type { PassageQuestion, Question, Verdict } from '@shared/types';
import { flattenForAttempt } from '@shared/questions';
import { Segmented } from '@/components/ui/Controls';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/Navigation';
import { typeLabel } from '@/components/exam';
import { formatMarks, pluralize } from '@/lib/format';
import { preview } from '../lib/text';
import { compareNumbers, type QuestionStat, statRatio } from '../lib/stats';
import { FadeUp, VERDICTS, VerdictBar, VerdictLegend, emptyCounts } from '../lib/ui';

interface Item {
  question: Question;
  stat: QuestionStat | null;
}

interface Group {
  key: string;
  passage: PassageQuestion | null;
  items: Item[];
  awarded: number;
  max: number;
  attempts: number;
  counts: Record<Verdict, number>;
}

function emptyTotals(): Pick<Group, 'awarded' | 'max' | 'attempts' | 'counts'> {
  return { awarded: 0, max: 0, attempts: 0, counts: emptyCounts() };
}

function aggregate(items: Item[]): Pick<Group, 'awarded' | 'max' | 'attempts' | 'counts'> {
  const totals = emptyTotals();
  for (const { stat } of items) {
    if (!stat) continue;
    totals.awarded += stat.awarded;
    totals.max += stat.max;
    totals.attempts += stat.attempts;
    for (const verdict of VERDICTS) totals.counts[verdict] += stat.counts[verdict];
  }
  return totals;
}

function ratioOf(group: Pick<Group, 'awarded' | 'max'>): number | null {
  return group.max > 0 ? (group.awarded / group.max) * 100 : null;
}

/** Top-level questions in exam order; a passage groups the sub-questions beneath it. */
function buildGroups(questions: Question[], stats: Map<string, QuestionStat>): Group[] {
  const groups: Group[] = [];
  for (const question of flattenForAttempt(questions)) {
    if (question.type === 'passage') {
      groups.push({ key: question.id, passage: question, items: [], ...emptyTotals() });
      continue;
    }
    const item: Item = { question, stat: stats.get(question.id) ?? null };
    const parent = question.parentId ? groups.find((group) => group.passage?.id === question.parentId) : undefined;
    if (parent) parent.items.push(item);
    else groups.push({ key: question.id, passage: null, items: [item], ...emptyTotals() });
  }
  return groups.map((group) => ({ ...group, ...aggregate(group.items) }));
}

function Earned({ ratio }: { ratio: number | null }) {
  return (
    <div className="shrink-0 sm:w-28 sm:text-right">
      <p className="text-lg leading-6 font-semibold text-foreground tabular">{ratio === null ? '—' : `${Math.round(ratio)}%`}</p>
      <p className="text-xs text-muted">of marks earned</p>
    </div>
  );
}

function StatLine({ item }: { item: Item }) {
  const { question, stat } = item;
  return (
    <div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:gap-6">
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted">
            {typeLabel(question)} · {formatMarks(question.marks)} {question.marks === 1 ? 'mark' : 'marks'}
          </p>
          <p className="mt-1 line-clamp-3 text-[15px] leading-6 text-foreground">{preview(question.statement, 220) || <span className="text-muted-2">No question text</span>}</p>
        </div>
        <Earned ratio={stat ? statRatio(stat) : null} />
      </div>
      <div className="mt-3 space-y-2">
        <VerdictBar counts={stat?.counts ?? emptyCounts()} total={stat?.attempts ?? 0} />
        <VerdictLegend counts={stat?.counts ?? emptyCounts()} />
      </div>
    </div>
  );
}

type Order = 'missed' | 'exam';

export function QuestionStats({ questions, stats, attempts }: { questions: Question[]; stats: Map<string, QuestionStat>; attempts: number }) {
  const [order, setOrder] = useState<Order>('missed');
  const groups = useMemo(() => buildGroups(questions, stats), [questions, stats]);
  // Hardest first: the lowest share of marks earned. Questions nobody has answered yet go last.
  const visible = useMemo(() => (order === 'missed' ? [...groups].sort((a, b) => compareNumbers(ratioOf(a), ratioOf(b), 'asc')) : groups), [groups, order]);

  if (groups.length === 0) {
    return (
      <Card className="print-full">
        <EmptyState icon={Layers} title="No questions yet" description="Add questions to the exam to see how the class did on each one." />
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted">Share of marks earned per question across {pluralize(attempts, 'finished attempt')}. Lower means harder.</p>
        <Segmented<Order>
          size="sm"
          ariaLabel="Question order"
          value={order}
          onChange={setOrder}
          options={[
            { value: 'missed', label: 'Most missed' },
            { value: 'exam', label: 'Exam order' },
          ]}
        />
      </div>

      <ul className="space-y-2">
        {visible.map((group, index) => (
          <FadeUp key={group.key} index={index} as="li">
            {group.passage ? (
              <article className="overflow-hidden rounded-xl border border-line bg-surface">
                <header className="border-b border-line bg-surface-2/60 px-4 py-3 sm:px-5">
                  <p className="text-xs font-medium text-muted">
                    {typeLabel(group.passage)} · {formatMarks(group.items.reduce((sum, item) => sum + item.question.marks, 0))} marks ·{' '}
                    {pluralize(group.items.length, 'sub-question')}
                  </p>
                  <p className="mt-1 line-clamp-2 text-sm font-medium leading-6 text-foreground">{preview(group.passage.passage, 160) || 'Passage'}</p>
                  <div className="mt-3 space-y-2">
                    <VerdictBar counts={group.counts} total={group.attempts} />
                    <VerdictLegend counts={group.counts} />
                  </div>
                </header>
                <ul className="divide-y divide-line">
                  {group.items.map((item) => (
                    <li key={item.question.id} className="px-4 py-4 sm:px-5">
                      <StatLine item={item} />
                    </li>
                  ))}
                </ul>
              </article>
            ) : (
              <article className="rounded-xl border border-line bg-surface p-4 sm:p-5">
                <StatLine item={group.items[0]!} />
              </article>
            )}
          </FadeUp>
        ))}
      </ul>
    </div>
  );
}
