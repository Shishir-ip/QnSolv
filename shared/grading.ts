import type { Answer, AnswerKey, GradingSummary, Question, QuestionResult, Verdict, ReviewEntry } from './types.js';
import { countBlanks, isAnswered, normalizeText, parseNumber } from './questions.js';

const round2 = (n: number) => Math.round(n * 100) / 100;
const round3 = (n: number) => Math.round(n * 1000) / 1000;

function result(awarded: number, max: number, answered: boolean, manual: boolean): QuestionResult {
  const a = round3(awarded);
  let verdict: Verdict;
  if (!answered) verdict = 'unanswered';
  else if (manual) verdict = 'pending';
  else if (max > 0 && a >= max) verdict = 'correct';
  else if (a <= 0) verdict = 'wrong';
  else verdict = 'partial';
  return { awarded: a, max, verdict };
}

const unanswered = (max: number) => result(0, max, false, false);

/**
 * Marks a single question. This function runs on the server for official results and is
 * reused in the teacher's editor to preview scoring, so it must stay pure.
 *
 * `negativeDefault` is the exam-level penalty applied when the question says "inherit".
 */
export function gradeQuestion(
  q: Question,
  key: AnswerKey | undefined,
  a: Answer | undefined,
  negativeDefault = 0,
): QuestionResult {
  const max = q.marks;
  const neg = q.negativeMarks ?? negativeDefault;

  switch (q.type) {
    case 'mcq':
    case 'multi': {
      if (!key || key.kind !== 'choice') return result(0, max, !!a, true);
      if (!a || a.kind !== 'choice' || a.optionIds.length === 0) return unanswered(max);
      const chosen = new Set(a.optionIds);
      const correctSelected = key.optionIds.filter((id) => chosen.has(id)).length;
      const wrongSelected = chosen.size - correctSelected;
      const allCorrect = key.optionIds.length > 0 && correctSelected === key.optionIds.length && wrongSelected === 0;
      if (q.type === 'mcq') return result(allCorrect ? max : -neg, max, true, false);
      if (allCorrect) return result(max, max, true, false);
      if (q.scoring === 'all') return result(-neg, max, true, false);
      const fraction = (correctSelected - wrongSelected) / key.optionIds.length;
      const score = q.scoring === 'partial' ? max * fraction : Math.max(0, max * fraction);
      return result(score, max, true, false);
    }

    case 'boolean': {
      if (!key || key.kind !== 'boolean') return result(0, max, !!a, true);
      if (!a || a.kind !== 'boolean') return unanswered(max);
      return result(a.value === key.value ? max : -neg, max, true, false);
    }

    case 'short': {
      const text = a && a.kind === 'text' ? a.text : '';
      const images = a && a.kind === 'text' ? (a.images ?? []) : [];
      const answered = text.trim().length > 0 || images.length > 0;
      // No accepted answers means the teacher marks it by hand.
      if (!key || key.kind !== 'text' || key.accepted.length === 0) return result(0, max, answered, true);
      if (!answered) return unanswered(max);
      // Photos without text cannot be auto-matched — the teacher reviews them.
      if (!text.trim()) return result(0, max, true, true);
      const given = normalizeText(text, key.caseSensitive);
      const ok = key.accepted.some((x) => normalizeText(x, key.caseSensitive) === given);
      return result(ok ? max : -neg, max, true, false);
    }

    case 'long':
    case 'upload': {
      const answered =
        !!a &&
        (a.kind === 'long' ? a.text.trim().length > 0 || a.images.length > 0 : a.kind === 'upload' && a.images.length > 0);
      return result(0, max, answered, true);
    }

    case 'fill': {
      if (!key || key.kind !== 'fill') return result(0, max, !!a, true);
      const n = countBlanks(q.statement);
      if (n === 0) return unanswered(max);
      const blanks = a && a.kind === 'fill' ? a.blanks : [];
      const fillImages = a && a.kind === 'fill' ? (a.images ?? []) : [];
      if (!blanks.slice(0, n).some((b) => b.trim().length > 0)) {
        return fillImages.length > 0 ? result(0, max, true, true) : unanswered(max);
      }
      let ok = 0;
      for (let i = 0; i < n; i++) {
        const accepted = key.blanks[i] ?? [];
        const given = blanks[i] ?? '';
        if (given.trim() && accepted.some((x) => normalizeText(x, false) === normalizeText(given, false))) ok++;
      }
      return result((max * ok) / n, max, true, false);
    }

    case 'numeric': {
      if (!key || key.kind !== 'numeric') return result(0, max, !!a, true);
      const value = a && a.kind === 'numeric' ? parseNumber(a.text) : null;
      const numImages = a && a.kind === 'numeric' ? (a.images ?? []) : [];
      if (value === null) return numImages.length > 0 ? result(0, max, true, true) : unanswered(max);
      return result(Math.abs(value - key.value) <= key.tolerance ? max : -neg, max, true, false);
    }

    case 'match': {
      if (!key || key.kind !== 'match') return result(0, max, !!a, true);
      const pairs = a && a.kind === 'match' ? a.pairs : {};
      if (!Object.values(pairs).some(Boolean)) return unanswered(max);
      let ok = 0;
      for (const left of q.left) {
        if (pairs[left.id] && pairs[left.id] === key.pairs[left.id]) ok++;
      }
      return result(q.left.length ? (max * ok) / q.left.length : 0, max, true, false);
    }

    case 'order': {
      if (!key || key.kind !== 'order') return result(0, max, !!a, true);
      const ids = a && a.kind === 'order' ? a.itemIds : [];
      if (ids.length === 0) return unanswered(max);
      const n = key.itemIds.length;
      let ok = 0;
      for (let i = 0; i < Math.min(n, ids.length); i++) {
        if (ids[i] === key.itemIds[i]) ok++;
      }
      if (n > 0 && ok === n) return result(max, max, true, false);
      return result(key.partial && n > 0 ? (max * ok) / n : -neg, max, true, false);
    }

    case 'matrix': {
      if (!key || key.kind !== 'matrix') return result(0, max, !!a, true);
      const rows = a && a.kind === 'matrix' ? a.rows : {};
      if (!Object.values(rows).some(Boolean)) return unanswered(max);
      let ok = 0;
      for (const row of q.rows) {
        if (rows[row.id] && rows[row.id] === key.rows[row.id]) ok++;
      }
      return result(q.rows.length ? (max * ok) / q.rows.length : 0, max, true, false);
    }

    case 'hotspot': {
      if (!key || key.kind !== 'hotspot' || key.manual) return result(0, max, !!a, true);
      const points = a && a.kind === 'hotspot' ? a.points : [];
      if (points.length === 0) return unanswered(max);
      let matched = 0;
      for (const target of key.points) {
        if (points.some((p) => Math.hypot(p.x - target.x, p.y - target.y) <= target.r)) matched++;
      }
      return result(key.points.length ? (max * matched) / key.points.length : 0, max, true, false);
    }

    case 'passage':
      // A passage has no answer of its own; gradeExam() aggregates its sub-questions.
      return { awarded: 0, max: 0, verdict: 'unanswered' };
  }
}

/** Marks a whole exam. Passages roll up the results of their sub-questions. */
export function gradeExam(
  questions: Question[],
  keys: Record<string, AnswerKey>,
  answers: Record<string, Answer>,
  negativeDefault = 0,
  survey = false,
): GradingSummary {
  const perQuestion: Record<string, QuestionResult> = {};
  let obtained = 0;
  let total = 0;
  let correct = 0;
  let wrong = 0;
  let unanswered = 0;
  let pending = 0;
  let pendingMarks = 0;

  for (const q of questions) {
    if (q.type === 'passage') continue;
    // Surveys collect responses, not marks: each answered question counts as one
    // "response point" so the percent reads as a completion rate. No pass/fail.
    const r: QuestionResult = survey
      ? isAnswered(q, answers[q.id])
        ? { awarded: 1, max: 1, verdict: 'correct' }
        : { awarded: 0, max: 1, verdict: 'unanswered' }
      : gradeQuestion(q, keys[q.id], answers[q.id], negativeDefault);
    perQuestion[q.id] = r;
    obtained += r.awarded;
    total += r.max;
    if (r.verdict === 'correct') correct++;
    else if (r.verdict === 'wrong') wrong++;
    else if (r.verdict === 'unanswered') unanswered++;
    else {
      pending++;
      pendingMarks += r.max;
    }
  }

  for (const passage of questions) {
    if (passage.type !== 'passage') continue;
    const rows = passage.children.map((id) => perQuestion[id]).filter((r): r is QuestionResult => !!r);
    const awarded = rows.reduce((sum, r) => sum + r.awarded, 0);
    const max = rows.reduce((sum, r) => sum + r.max, 0);
    const verdict: Verdict = rows.some((r) => r.verdict === 'pending')
      ? 'pending'
      : rows.length > 0 && rows.every((r) => r.verdict === 'correct')
        ? 'correct'
        : awarded <= 0
          ? 'wrong'
          : 'partial';
    perQuestion[passage.id] = { awarded: round3(awarded), max, verdict };
  }

  return {
    obtained: round2(obtained),
    total: round2(total),
    percent: total > 0 ? round2((obtained / total) * 100) : 0,
    correct,
    wrong,
    unanswered,
    pending,
    pendingMarks: round2(pendingMarks),
    perQuestion,
    passed: null,
  };
}

/** Folds a teacher's manual review into a summary and recomputes the totals. */
export function applyReview(
  base: GradingSummary,
  questions: Question[],
  review: Record<string, ReviewEntry>,
  passPercent: number,
): GradingSummary {
  const perQuestion: Record<string, QuestionResult> = { ...base.perQuestion };
  let obtained = 0;
  let correct = 0;
  let wrong = 0;
  let unanswered = 0;
  let pending = 0;
  let pendingMarks = 0;

  for (const q of questions) {
    if (q.type === 'passage') continue;
    const r = perQuestion[q.id] ?? { awarded: 0, max: q.marks, verdict: 'unanswered' as Verdict };
    const entry = review[q.id];
    let next = r;
    if (entry && (r.verdict === 'pending' || entry.awarded !== r.awarded)) {
      const clamped = Math.min(Math.max(entry.awarded, 0), q.marks);
      const verdict: Verdict = clamped >= q.marks && q.marks > 0 ? 'correct' : clamped <= 0 ? 'wrong' : 'partial';
      next = { awarded: round3(clamped), max: q.marks, verdict };
    }
    perQuestion[q.id] = next;
    obtained += next.awarded;
    if (next.verdict === 'correct') correct++;
    else if (next.verdict === 'wrong') wrong++;
    else if (next.verdict === 'unanswered') unanswered++;
    else {
      pending++;
      pendingMarks += next.max;
    }
  }

  for (const passage of questions) {
    if (passage.type !== 'passage') continue;
    const rows = passage.children.map((id) => perQuestion[id]).filter(Boolean);
    const awarded = rows.reduce((sum, r) => sum + r.awarded, 0);
    const max = rows.reduce((sum, r) => sum + r.max, 0);
    const verdict: Verdict = rows.some((r) => r.verdict === 'pending')
      ? 'pending'
      : rows.length > 0 && rows.every((r) => r.verdict === 'correct')
        ? 'correct'
        : awarded <= 0
          ? 'wrong'
          : 'partial';
    perQuestion[passage.id] = { awarded: round3(awarded), max, verdict };
  }

  const total = base.total;
  const percent = total > 0 ? round2((obtained / total) * 100) : 0;
  return {
    obtained: round2(obtained),
    total,
    percent,
    correct,
    wrong,
    unanswered,
    pending,
    pendingMarks: round2(pendingMarks),
    perQuestion,
    passed: passPercent > 0 && pending === 0 ? percent >= passPercent : null,
  };
}

/** Label + colour intent for a verdict, shared by result screens. */
export function percentLabel(percent: number): string {
  return `${Number.isInteger(percent) ? percent : percent.toFixed(2)}%`;
}
