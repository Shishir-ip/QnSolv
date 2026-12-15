import type { Answer, PassageQuestion, Question } from '@shared/types';
import { applyOptionOrder, flattenForAttempt, isAnswered } from '@shared/questions';

/**
 * One page of the exam. A top-level question is a screen on its own; a passage is a screen
 * that carries its sub-questions, exactly as they follow it in the attempt's order.
 */
export interface RunnerScreen {
  key: string;
  /** 1-based number shown to the student; a passage takes one number, its children are "4.1, 4.2…". */
  number: number;
  passage: PassageQuestion | null;
  /** The questions the student answers on this screen, in display order. */
  questions: Question[];
}

/** Builds the screens for an attempt from the server-issued question and option orders. */
export function buildScreens(sortedQuestions: Question[], order: string[], optionOrders: Record<string, string[]>): RunnerScreen[] {
  const byId = new Map(sortedQuestions.map((q) => [q.id, q]));
  const ids = order.length > 0 ? order : flattenForAttempt(sortedQuestions).map((q) => q.id);
  const asShown = (q: Question): Question => applyOptionOrder(q, optionOrders[q.id]);
  const placed = new Set<string>();
  const screens: RunnerScreen[] = [];

  for (let i = 0; i < ids.length; i++) {
    const id = ids[i]!;
    if (placed.has(id)) continue;
    const question = byId.get(id);
    if (!question) continue;
    placed.add(id);

    if (question.type === 'passage') {
      const children: Question[] = [];
      for (let j = i + 1; j < ids.length; j++) {
        const child = byId.get(ids[j]!);
        if (!child || child.parentId !== id) break;
        children.push(asShown(child));
        placed.add(child.id);
      }
      screens.push({ key: id, number: screens.length + 1, passage: asShown(question) as PassageQuestion, questions: children });
    } else {
      screens.push({ key: id, number: screens.length + 1, passage: null, questions: [asShown(question)] });
    }
  }
  return screens;
}

/** The label shown next to a question: "3", or "4.2" inside a passage. */
export function questionLabel(screen: RunnerScreen, index: number): string {
  return screen.passage ? `${screen.number}.${index + 1}` : String(screen.number);
}

/** "Question 3 of 12" — plain questions count one, a passage with its sub-questions counts once. */
export function positionLabel(screens: RunnerScreen[], index: number): string {
  return `Question ${screens[index]?.number ?? index + 1} of ${screens.length}`;
}

export function countAnswered(screens: RunnerScreen[], answers: Record<string, Answer | undefined>): number {
  let answered = 0;
  for (const screen of screens) {
    for (const question of screen.questions) if (isAnswered(question, answers[question.id])) answered += 1;
  }
  return answered;
}

export function totalQuestions(screens: RunnerScreen[]): number {
  return screens.reduce((sum, screen) => sum + screen.questions.length, 0);
}

/** Screen index that shows a question, or -1 when the attempt does not contain it. */
export function screenOfQuestion(screens: RunnerScreen[], questionId: string): number {
  return screens.findIndex((screen) => screen.questions.some((question) => question.id === questionId));
}

export type PaletteState = 'current' | 'answered' | 'partly' | 'unanswered';

export function paletteState(screen: RunnerScreen, answers: Record<string, Answer | undefined>, current: boolean): PaletteState {
  if (current) return 'current';
  let answered = 0;
  for (const question of screen.questions) if (isAnswered(question, answers[question.id])) answered += 1;
  if (answered === 0) return 'unanswered';
  // A passage counts as answered only once every sub-question is.
  return answered === screen.questions.length ? 'answered' : 'partly';
}
