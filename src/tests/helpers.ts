import { readContent } from '../data/content.node.ts';
import { defaultSettings } from '../domain/defaults.ts';
import { addDays } from '../domain/dates.ts';
import type { ActivityEvent, Attempt, EventType, Question, StudentData } from '../domain/types.ts';

export const { content, variants } = readContent();
let n = 0;
const pad = (x: number) => String(x).padStart(6, '0');
export const at = (day: string) => `${day}T08:${String(Math.floor(n / 60) % 60).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}.${String(n % 1000).padStart(3, '0')}Z`;
export function attempt(q: Question, day: string, over: Partial<Attempt> = {}): Attempt {
  n++;
  return {
    id: `a${pad(n)}`, sessionId: 's1', lessonId: q.lessonId, questionId: q.id, pool: q.pool, context: q.pool === 'mastery' ? 'check' : q.pool === 'review' ? 'review' : q.pool === 'diagnostic' ? 'diagnostic' : 'practice',
    contextId: null, answer: q.answer, expected: q.answer, correctness: 'correct', detail: null, selfVerdict: null, reasoning: null, attemptNumber: 1, hintsUsed: 0, solutionShown: false,
    activeMs: 1000, at: at(day), day, questionVersion: '0.1.0', snapshot: { question: q.question, answer: q.answer, solution: q.solution, hint: q.hint, difficulty: q.difficulty, answerMode: q.answerMode }, params: null, tags: [], ...over,
  };
}
export function event(type: EventType, day: string, lessonId: string | null = null, data: Record<string, unknown> = {}): ActivityEvent {
  n++;
  return { id: `e${pad(n)}`, sessionId: 's1', type, lessonId, questionId: null, at: at(day), day, data };
}
export const pool = (lessonId: string, p: Question['pool']) => content.questionsByLesson.get(lessonId)!.filter((q) => q.pool === p);
export const emptyData = (): StudentData => ({ attempts: [], events: [], sessions: [], settings: { ...defaultSettings(), onboarded: true }, bookmarks: [], notes: {}, plan: null, assignments: [], assignmentProgress: [], results: [], grades: [], misconceptionReviews: [], messages: [], notifications: [] });
/** Real question-bank history that takes one lesson to sampled proficiency on `day`. */
export function proficient(lessonId: string, day: string): Attempt[] {
  return [...pool(lessonId, 'practice').slice(0, 5), ...pool(lessonId, 'mastery').slice(0, 6)].map((q) => attempt(q, day));
}
export { addDays };
