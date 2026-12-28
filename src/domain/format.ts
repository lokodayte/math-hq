import type { Question } from './types.ts';

/** What kind of thing the answer is. It tells how to write an answer, never what the answer is. */
export const FORMATS = ['number', 'unit', 'pair', 'interval', 'inequality', 'equation', 'list', 'word', 'expression'] as const;
export type AnswerFormat = (typeof FORMATS)[number];
const NUMBER = /^[−-]?(\d+([,.]\d+)?|\d+\/\d+|\d+ \d+\/\d+)$/;
export function answerFormat(q: Pick<Question, 'answer'>): AnswerFormat {
  const a = q.answer.trim();
  if (NUMBER.test(a)) return 'number';
  if (/[∞∪[\]]/.test(a)) return 'interval';
  if (/^\([^()]*[,;][^()]*\)$/.test(a)) return 'pair';
  if (/[<>≤≥]/.test(a) && a.length > 1) return 'inequality';
  if (/=/.test(a) && a.length > 1) return 'equation';
  if (/^[−-]?[\d,./ ]+ ?([ա-և]+[²³]?(\/[ա-և]+)?|°|%)$/.test(a)) return 'unit';
  if (/[ա-և]{2,}/i.test(a)) return 'word';
  if (/;|, /.test(a)) return 'list';
  return 'expression';
}
