import type { Content } from '../data/content.ts';
import { normalizePrompt } from './checker.ts';
import type { Question, WorkedExample } from './types.ts';

/**
 * Help grows one step at a time and only ever shows supplied, checked material:
 * 1 the question's own hint, 2 a solved example of the same topic, 3 the beginning of the supplied solution.
 * The full solution is separate and is recorded as shown.
 */
export type AssistStep = 'hint' | 'example' | 'partial';

/** Splits a supplied solution into its written steps without changing a character of it. */
export function solutionSteps(solution: string): string[] {
  const out: string[] = [];
  for (const sentence of solution.split(/(?<=[։;])\s+/)) {
    let depth = 0, from = 0;
    for (let i = 0; i < sentence.length; i++) {
      const c = sentence[i]!;
      if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) depth--;
      else if (c === '=' && depth === 0 && i > from && !'<>≤≥≠'.includes(sentence[i - 1]!)) { out.push(sentence.slice(from, i)); from = i; }
    }
    out.push(sentence.slice(from) + ' ');
  }
  return out.filter((s) => s.trim());
}
const bare = (s: string) => normalizePrompt(s).replace(/[\s։․.;,]+/g, '');
/** The start of the solution, or null when there is nothing to show without giving the answer away. */
export function partialSolution(q: Pick<Question, 'question' | 'solution' | 'answer'>): string | null {
  const steps = solutionSteps(q.solution), answer = bare(q.answer);
  for (let n = steps.length - 1; n >= 1; n--) {
    // A cut after «20x=240, x» would leave a loose «, x»: the text ends with the last complete statement.
    const text = steps.slice(0, n).join('').trim().replace(/[,;]\s*[a-zA-Zα-ω]?$/u, '');
    const known = bare(q.question), shown = bare(text);
    // Text that only repeats the question helps nobody; text that already contains the answer is not a partial solution.
    if (shown.length < 3 || known.includes(shown)) return null;
    if (!contains(shown, answer)) return text;
  }
  return null;
}
/** Whole-token search, so that the answer 2 is not "found" inside 12. */
function contains(text: string, answer: string): boolean {
  if (!answer) return false;
  for (let i = text.indexOf(answer); i >= 0; i = text.indexOf(answer, i + 1)) {
    const before = text[i - 1] ?? '', after = text[i + answer.length] ?? '';
    if (!(/\d/.test(before) && /^\d/.test(answer)) && !(/\d/.test(after) && /\d$/.test(answer))) return true;
  }
  return false;
}
/** A solved example of the topic that is not the question itself. */
export function relatedExample(content: Content, q: Question): WorkedExample | null {
  const all = content.lesson.get(q.lessonId)?.workedExamples ?? [], own = normalizePrompt(q.question);
  return all.find((x) => normalizePrompt(x.question) !== own) ?? null;
}
/** The kinds of help that really exist for this question, in order. */
export function assistSteps(content: Content, q: Question): AssistStep[] {
  return [...(q.hint.trim() ? ['hint' as const] : []), ...(relatedExample(content, q) ? ['example' as const] : []), ...(partialSolution(q) ? ['partial' as const] : [])];
}
