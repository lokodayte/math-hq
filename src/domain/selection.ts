import type { Content } from '../data/content.ts';
import { freshCheckQuestions, freshReviewQuestions, isUnseen, RULES, type Evidence, type LessonState } from './mastery.ts';
import type { AssignmentType, Attempt, Difficulty, Question } from './types.ts';

/** Small deterministic hash so that a selection is stable across reloads for the same seed. */
export function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export const seededOrder = <T extends { id: string }>(items: T[], seed: string) => [...items].sort((a, b) => hash(seed + a.id) - hash(seed + b.id) || (a.id < b.id ? -1 : 1));
/** Takes from each list in turn so that one topic cannot dominate a mixed set. */
export function interleave<T>(lists: T[][], count: number): T[] {
  const out: T[] = [];
  for (let i = 0; out.length < count && lists.some((l) => i < l.length); i++) for (const l of lists) if (i < l.length && out.length < count) out.push(l[i]!);
  return out;
}

export function practiceQueue(content: Content, ev: Evidence, attempts: Attempt[], lessonId: string, count: number): Question[] {
  const all = (content.questionsByLesson.get(lessonId) ?? []).filter((q) => q.pool === 'practice');
  const last = new Map(attempts.filter((a) => a.lessonId === lessonId).map((a) => [a.questionId, a]));
  const fresh = all.filter((q) => isUnseen(q, ev));
  const wrong = all.filter((q) => !fresh.includes(q) && last.get(q.id) && last.get(q.id)!.correctness !== 'correct');
  const rest = all.filter((q) => !fresh.includes(q) && !wrong.includes(q));
  return [...fresh, ...wrong, ...rest].slice(0, count);
}

/** The next independent check: exactly as many fresh questions as the evidence still needs, or none when the bank cannot supply them. */
export function checkQueue(content: Content, ev: Evidence, s: LessonState): Question[] {
  const fresh = freshCheckQuestions(content, ev, s.lessonId), ordered = [...seededOrder(fresh.filter((q) => q.pool === 'mastery'), s.lessonId), ...seededOrder(fresh.filter((q) => q.pool === 'review'), s.lessonId)];
  return s.proficientDay || ordered.length < s.checkNeeds ? [] : ordered.slice(0, s.checkNeeds);
}
/** A delayed review with fresh questions, or known ones for a refresh that is not counted as new evidence. */
export function reviewQueue(content: Content, ev: Evidence, attempts: Attempt[], s: LessonState): Question[] {
  if (s.reviewKind !== 'retention') return practiceQueue(content, ev, attempts, s.lessonId, RULES.retentionMin);
  const fresh = freshReviewQuestions(content, ev, s.lessonId);
  return [...seededOrder(fresh.filter((q) => q.pool === 'review'), s.lessonId), ...seededOrder(fresh.filter((q) => q.pool === 'diagnostic'), s.lessonId)].slice(0, RULES.retentionMin);
}
/**
 * A different question of the same topic after a full solution was read: unseen first, then one that was not answered last.
 * Null when the bank has nothing else; the interface then says so instead of repeating the question just explained.
 */
export function freshEquivalent(content: Content, ev: Evidence, q: Question, exclude: Set<string>): Question | null {
  const rest = (content.questionsByLesson.get(q.lessonId) ?? []).filter((x) => x.pool === 'practice' && x.id !== q.id && !exclude.has(x.id));
  return rest.find((x) => isUnseen(x, ev) && x.difficulty === q.difficulty) ?? rest.find((x) => isUnseen(x, ev)) ?? rest[0] ?? null;
}

export interface ExamPlan { questions: Question[]; requested: number; available: number; covered: string[]; uncovered: string[] }
/** Mixed test from unseen mastery questions only. A shortage is reported, never filled with repeats. */
export function planExam(content: Content, ev: Evidence, lessonIds: string[], count: number, seed: string): ExamPlan {
  const lists = lessonIds.map((id) => seededOrder((content.questionsByLesson.get(id) ?? []).filter((q) => q.pool === 'mastery' && isUnseen(q, ev)), seed));
  const questions = interleave(lists, count);
  const covered = [...new Set(questions.map((q) => q.lessonId))];
  return { questions, requested: count, available: lists.reduce((n, l) => n + l.length, 0), covered, uncovered: lessonIds.filter((_, i) => lists[i]!.length === 0) };
}

export interface AssignmentDraft { type: AssignmentType; lessonIds: string[]; difficulty: Difficulty | 'any'; count: number; includeOpen: boolean; previousMistakes: boolean }
export interface AssignmentPlan { questions: Question[]; shortage: number; empty: string[]; available: number }
export function planAssignment(content: Content, ev: Evidence, states: Map<string, LessonState>, attempts: Attempt[], d: AssignmentDraft, seed: string): AssignmentPlan {
  const allowed = (q: Question) => d.difficulty === 'any' || q.difficulty === d.difficulty;
  const wrongIds = new Set(attempts.filter((a) => a.correctness === 'incorrect').map((a) => a.questionId));
  const latest = new Map(attempts.map((a) => [a.questionId, a]));
  const lists = d.lessonIds.map((id) => {
    const all = (content.questionsByLesson.get(id) ?? []).filter(allowed);
    const unseen = (pool: Question['pool']) => seededOrder(all.filter((q) => q.pool === pool && isUnseen(q, ev)), seed);
    const mistakes = all.filter((q) => wrongIds.has(q.id) && latest.get(q.id)?.correctness !== 'correct');
    const practice = [...all.filter((q) => q.pool === 'practice' && isUnseen(q, ev)), ...all.filter((q) => q.pool === 'practice' && !isUnseen(q, ev))];
    switch (d.type) {
      case 'assessment': return [
        ...(d.previousMistakes ? mistakes : []), ...unseen('mastery'),
        ...(d.includeOpen ? all.filter((q) => q.answerMode === 'reviewable' && isUnseen(q, ev)) : []),
      ];
      case 'mistakes': return [...mistakes, ...(mistakes.length ? practice.filter((q) => isUnseen(q, ev) && !mistakes.includes(q)) : [])];
      case 'review': return states.get(id)?.proficientDay && unseen('review').length >= RULES.retentionMin ? unseen('review') : practice;
      default: return practice;
    }
  });
  const questions = d.type === 'learn' ? [] : interleave(lists.map((l) => [...new Map(l.map((q) => [q.id, q])).values()]), d.count);
  const available = new Set(lists.flat().map((q) => q.id)).size;
  return { questions, shortage: d.type === 'learn' ? 0 : Math.max(0, d.count - questions.length), empty: d.type === 'learn' ? [] : d.lessonIds.filter((_, i) => lists[i]!.length === 0), available };
}

/* ---------- diagnostic ---------- */
export interface DiagnosticState { asked: { questionId: string; lessonId: string; correct: boolean }[] }
/**
 * Picks the next probe: after a miss, the nearest untested prerequisite; after a pass, a dependent topic; otherwise a new branch.
 * `startGrade` is only where sampling begins.
 */
export function nextDiagnostic(content: Content, ev: Evidence, st: DiagnosticState, startGrade: number | null): Question | null {
  const asked = new Map(st.asked.map((a) => [a.lessonId, a.correct]));
  const pick = (id: string): Question | null => (asked.has(id) ? null : (content.questionsByLesson.get(id) ?? []).find((q) => q.pool === 'diagnostic' && isUnseen(q, ev)) ?? null);
  const start = Math.max(4, (startGrade ?? 5) - 1);
  const ancestors = (id: string, seen = new Set<string>()): string[] => {
    for (const p of content.lesson.get(id)!.prerequisites) if (!seen.has(p)) { seen.add(p); ancestors(p, seen); }
    return [...seen];
  };
  const known = new Set(st.asked.filter((a) => a.correct).flatMap((a) => ancestors(a.lessonId)));
  const last = st.asked.at(-1);
  if (last && !last.correct) {
    const near = [...content.lesson.get(last.lessonId)!.prerequisites, ...ancestors(last.lessonId).sort((a, b) => content.order.get(b)! - content.order.get(a)!)];
    for (const id of near) if (!known.has(id)) { const q = pick(id); if (q) return q; }
  }
  const branchCount = (b: string) => st.asked.filter((a) => content.lesson.get(a.lessonId)!.branch === b).length;
  if (last?.correct) {
    const next = [...content.dependents.get(last.lessonId)!].filter((id) => content.lesson.get(id)!.grade <= (startGrade ?? 12)).sort((a, b) => branchCount(content.lesson.get(a)!.branch) - branchCount(content.lesson.get(b)!.branch));
    if (branchCount(content.lesson.get(last.lessonId)!.branch) < 4) for (const id of next) { const q = pick(id); if (q) return q; }
  }
  const limit = startGrade ?? 12;
  const rest = content.lessons.filter((l) => l.grade <= limit && !known.has(l.id) && !asked.has(l.id))
    .sort((a, b) => branchCount(a.branch) - branchCount(b.branch) || Math.abs(a.grade - start) - Math.abs(b.grade - start) || content.order.get(a.id)! - content.order.get(b.id)!);
  for (const l of rest) { const q = pick(l.id); if (q) return q; }
  return null;
}
