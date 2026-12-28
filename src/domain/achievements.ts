import type { Content } from '../data/content.ts';
import { firstReached, regionOf, REGIONS, type Region } from './expedition.ts';
import { reached, type Progress } from './mastery.ts';
import type { Attempt, StudentData } from './types.ts';

export const ACHIEVEMENTS = ['first-step', 'fractions', 'i-did-it', 'solid', 'solo', 'summit'] as const;
export type AchievementKind = (typeof ACHIEVEMENTS)[number];
export interface Achievement { id: string; kind: AchievementKind; day: string; lessonId: string | null; region: Region | null }

const unaided = (a: Attempt) => a.correctness === 'correct' && a.hintsUsed === 0 && !a.solutionShown && a.attemptNumber === 1;
/**
 * Everything here is read from stored answers. An achievement names one thing that was learnt; it is given once per topic,
 * is never taken back, and nothing is given for opening pages, for time spent, or for repeating the same exercise.
 */
export function achievements(content: Content, data: StudentData, progress: Progress): Achievement[] {
  const out: Achievement[] = [], add = (kind: AchievementKind, day: string, lessonId: string | null, region: Region | null = null) => out.push({ id: `${kind}:${lessonId ?? region ?? 'all'}`, kind, day, lessonId, region });
  const states = progress.states, days = [...firstReached(data)].sort((a, b) => (a[1] < b[1] ? -1 : 1))[0];
  if (days) add('first-step', days[1], days[0]);

  for (const region of REGIONS) {
    const all = content.lessons.filter((l) => content.checkable.has(l.id) && regionOf(l) === region), last = all.map((l) => states.get(l.id)!.proficientDay).sort().at(-1);
    if (region === 'fractions') {
      const core = all.filter((l) => l.grade <= 5), day = core.map((l) => states.get(l.id)!.proficientDay);
      if (core.length && day.every((d) => d)) add('fractions', day.sort().at(-1)!, null, region);
    }
    if (all.length && last && all.every((l) => states.get(l.id)!.proficientDay)) add('summit', last, null, region);
  }
  for (const s of states.values()) if (s.retainedDay) add('solid', s.retainedDay, s.lessonId);

  const missed = new Map<string, string>(), did = new Set<string>(), solo = new Set<string>();
  for (const a of progress.attempts) {
    if (a.correctness === 'incorrect' && !missed.has(a.questionId)) missed.set(a.questionId, a.day);
    // The same problem on a later day, without help: remembering the last five minutes is not enough.
    if (unaided(a) && missed.has(a.questionId) && missed.get(a.questionId)! < a.day && !did.has(a.lessonId)) { did.add(a.lessonId); add('i-did-it', a.day, a.lessonId); }
    if (unaided(a) && a.snapshot.difficulty === 'transfer' && (progress.evidence.independent.has(a.id) || progress.evidence.firstTries.has(a.id)) && !solo.has(a.lessonId)) { solo.add(a.lessonId); add('solo', a.day, a.lessonId); }
  }
  return out.sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : ACHIEVEMENTS.indexOf(b.kind) - ACHIEVEMENTS.indexOf(a.kind)));
}

/* ---------- the end of a day ---------- */
export interface DaySummary {
  answered: number; solo: { n: number; of: number }; activeMs: number;
  learned: string[]; improved: string[]; practise: string[]; fixed: number; reviewed: string[]; achievements: Achievement[];
}
/** What really happened today, for the closing screen. */
export function daySummary(content: Content, data: StudentData, progress: Progress, today: string): DaySummary {
  const attempts = progress.attempts.filter((a) => a.day === today), events = data.events.filter((e) => e.day === today), graded = attempts.filter((a) => a.correctness === 'correct' || a.correctness === 'incorrect');
  const own = graded.filter((a) => a.hintsUsed === 0 && !a.solutionShown && a.attemptNumber === 1), changes = events.filter((e) => e.type === 'mastery-changed' && e.lessonId);
  const good = (x: unknown) => ['practiced', 'proficient', 'mastered'].includes(String(x)), touched = [...new Set([...attempts.map((a) => a.lessonId), ...events.filter((e) => e.type === 'lesson-completed').map((e) => e.lessonId!)])];
  const learned = touched.filter((id) => changes.some((e) => e.lessonId === id && good(e.data.to) && !good(e.data.from)) && reached(progress.states.get(id), 'practiced'));
  const last = new Map(graded.map((a) => [a.questionId, a]));
  return {
    answered: attempts.length, solo: { n: own.filter((a) => a.correctness === 'correct').length, of: own.length }, activeMs: data.sessions.filter((s) => s.day === today).reduce((n, s) => n + s.activeMs, 0), learned,
    improved: touched.filter((id) => !learned.includes(id) && changes.some((e) => e.lessonId === id && (e.data.from === 'needsPractice' ? e.data.to !== 'needsPractice' : good(e.data.to))) && progress.states.get(id)!.base !== 'needsPractice'),
    practise: touched.filter((id) => progress.states.get(id)!.base === 'needsPractice'), fixed: new Set(graded.filter((a) => a.correctness === 'incorrect' && last.get(a.questionId)!.correctness === 'correct').map((a) => a.questionId)).size,
    reviewed: [...new Set(events.filter((e) => e.type === 'review-completed' && e.data.passed === true).map((e) => e.lessonId!))], achievements: achievements(content, data, progress).filter((a) => a.day === today),
  };
}
