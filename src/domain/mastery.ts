import type { Content } from '../data/content.ts';
import { normalizePrompt } from './checker.ts';
import { addDays } from './dates.ts';
import type { ActivityEvent, Attempt, Lesson, Pool, Question } from './types.ts';

export const RULES = {
  independentMin: 6, independentAccuracy: 0.9, retentionMin: 3, intervals: [1, 3, 7, 14, 30, 60],
  practiceCorrect: 4, practiceWindow: 5, practiceAccuracy: 0.6, weakWindow: 4, weakAccuracy: 0.5, recoveryCorrect: 3,
  /** Units without unseen review questions are refreshed with known ones on this rhythm; this is never new evidence. */
  refreshInterval: 14,
} as const;

export type Status = 'notStarted' | 'learning' | 'needsPractice' | 'practiced' | 'proficient' | 'mastered' | 'reviewDue';

export interface LessonState {
  lessonId: string;
  /** Status shown to people; `reviewDue` overlays `base` when a review is scheduled for today or earlier. */
  status: Status; base: Exclude<Status, 'reviewDue'>;
  opened: boolean; explained: boolean;
  practice: { attempted: number; correct: number; incorrect: number; selfReviewed: number; accuracy: number | null };
  independent: { total: number; correct: number };
  retention: { total: number; correct: number; passed: number };
  diagnostic: { total: number; correct: number };
  proficientDay: string | null; retainedDay: string | null; checkFailed: boolean; reviewFailed: boolean;
  stage: number; nextReview: string | null; reviewKind: 'retention' | 'refresh' | null;
  unseen: Record<Pool, number>; insufficient: boolean;
  lastPracticed: string | null; lastIndependentCheck: string | null; lastActivity: string | null;
}

const isAuto = (a: Attempt) => a.correctness === 'correct' || a.correctness === 'incorrect';

export interface Evidence {
  /** Attempts that count as independent evidence: first sight, first try, no help, automatically checked. */
  independent: Set<string>;
  seenIds: Set<string>; seenPrompts: Set<string>;
}
export function sortAttempts(attempts: Attempt[]): Attempt[] {
  return [...attempts].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : 1));
}
export function collectEvidence(sorted: Attempt[], events: ActivityEvent[]): Evidence {
  const seenIds = new Set<string>(), seenPrompts = new Set<string>(), independent = new Set<string>();
  // Reading a solution without answering also exposes the question.
  const exposed = new Map<string, string>();
  for (const e of events) if (e.type === 'solution-viewed' && e.questionId && !(exposed.get(e.questionId)! <= e.at)) exposed.set(e.questionId, e.at);
  for (const a of sorted) {
    const prompt = `${a.lessonId}:${normalizePrompt(a.snapshot.question)}`;
    const fresh = !seenIds.has(a.questionId) && !seenPrompts.has(prompt) && !(exposed.has(a.questionId) && exposed.get(a.questionId)! < a.at);
    if (fresh && isAuto(a) && a.attemptNumber === 1 && a.hintsUsed === 0 && !a.solutionShown && (a.pool === 'mastery' || a.pool === 'review') && a.context !== 'refresh') independent.add(a.id);
    seenIds.add(a.questionId); seenPrompts.add(prompt);
  }
  for (const id of exposed.keys()) seenIds.add(id);
  return { independent, seenIds, seenPrompts };
}
export function isUnseen(q: Question, ev: Evidence): boolean {
  return !ev.seenIds.has(q.id) && !ev.seenPrompts.has(`${q.lessonId}:${normalizePrompt(q.question)}`);
}
export function unseenQuestions(content: Content, ev: Evidence, lessonId: string, pool: Pool): Question[] {
  return (content.questionsByLesson.get(lessonId) ?? []).filter((q) => q.pool === pool && isUnseen(q, ev));
}

export function deriveLesson(content: Content, lesson: Lesson, attempts: Attempt[], events: ActivityEvent[], ev: Evidence, today: string): LessonState {
  const questions = content.questionsByLesson.get(lesson.id) ?? [];
  const unseen: Record<Pool, number> = { practice: 0, mastery: 0, review: 0, diagnostic: 0 };
  for (const q of questions) if (isUnseen(q, ev)) unseen[q.pool]++;

  const practice = attempts.filter((a) => a.pool === 'practice');
  const auto = practice.filter(isAuto);
  const good = (a: Attempt) => a.correctness === 'correct' && !a.solutionShown;
  const recent = auto.slice(-RULES.practiceWindow);
  const recentAccuracy = recent.length ? recent.filter(good).length / recent.length : null;
  const doneIds = new Set(practice.filter((a) => good(a) || (a.correctness === 'self-reviewed' && a.selfVerdict === 'understood')).map((a) => a.questionId));
  const available = questions.filter((q) => q.pool === 'practice').length;
  // Units with only three authored items require all of them; larger banks require several different correct ones.
  const practicedOnce = available <= RULES.practiceCorrect
    ? available > 0 && doneIds.size >= available
    : doneIds.size >= RULES.practiceCorrect && (recentAccuracy ?? 1) >= RULES.practiceAccuracy;

  const independent = attempts.filter((a) => ev.independent.has(a.id));
  const checks = independent.filter((a) => a.pool === 'mastery');
  let proficientDay: string | null = null;
  let correct = 0;
  checks.forEach((a, i) => {
    if (a.correctness === 'correct') correct++;
    const n = i + 1;
    if (!proficientDay && n >= RULES.independentMin && correct / n >= RULES.independentAccuracy) proficientDay = a.day;
  });
  const masterySize = questions.filter((q) => q.pool === 'mastery').length;
  const checkFailed = !proficientDay && checks.length >= RULES.independentMin && correct / checks.length < RULES.independentAccuracy;

  // Delayed retention: one review session = one contextId, on a later local day than the independent check.
  let stage = 0, nextReview: string | null = proficientDay ? addDays(proficientDay, RULES.intervals[0]) : null;
  let retained = 0, retainedDay: string | null = null, failedAt: string | null = checkFailed ? checks.at(-1)!.at : null, reviewFailed = false;
  if (proficientDay) {
    const sessions = new Map<string, Attempt[]>();
    for (const a of attempts) {
      const counts = a.context === 'refresh' ? isAuto(a) : a.pool === 'review' && ev.independent.has(a.id);
      if (!counts || a.day < addDays(proficientDay, 1)) continue;
      const key = `${a.context === 'refresh' ? 'refresh' : 'review'}:${a.contextId ?? a.day}`;
      sessions.set(key, [...(sessions.get(key) ?? []), a]);
    }
    for (const [key, group] of sessions) {
      const last = group.at(-1)!, failed = group.some((a) => a.correctness === 'incorrect');
      if (failed) { stage = Math.max(0, stage - 1); nextReview = addDays(last.day, RULES.intervals[stage]!); failedAt = last.at; reviewFailed = true; }
      else if (group.length >= RULES.retentionMin) {
        if (key.startsWith('review:')) { stage = Math.min(stage + 1, RULES.intervals.length - 1); retained++; retainedDay ??= last.day; }
        nextReview = addDays(last.day, RULES.intervals[stage]!);
        reviewFailed = false; failedAt = null;
      }
    }
  }
  const recovered = failedAt !== null && practice.filter((a) => a.at > failedAt! && good(a)).length >= RULES.recoveryCorrect;
  if (recovered) reviewFailed = false;

  let practicedDay: string | null = null;
  if (practicedOnce) practicedDay = practice.at(-1)?.day ?? null;
  if (!proficientDay && practicedDay && available > 0) nextReview = addDays(attempts.filter((a) => a.pool === 'practice').at(-1)!.day, RULES.refreshInterval);
  const canCheck = !proficientDay && unseen.mastery > 0 && checks.length + unseen.mastery >= RULES.independentMin;
  // A unit that still has an unseen independent check is routed to that check, not to a refresh.
  if (!proficientDay && canCheck) nextReview = null;

  // Misses in a check matter as much as misses in practice; the provisional diagnostic stays separate.
  const weak = attempts.filter((a) => isAuto(a) && a.pool !== 'diagnostic').slice(-RULES.weakWindow);
  const struggling = weak.length >= 3 && weak.filter(good).length / weak.length < RULES.weakAccuracy;
  const lessonEvents = events.filter((e) => e.type === 'lesson-opened' || e.type === 'lesson-completed');
  const opened = lessonEvents.length > 0 || practice.length > 0;

  let base: LessonState['base'] = 'notStarted';
  if ((failedAt && !recovered) || struggling) base = 'needsPractice';
  else if (retained > 0) base = 'mastered';
  else if (proficientDay) base = 'proficient';
  else if (practicedOnce) base = 'practiced';
  else if (opened || checks.length) base = 'learning';
  const due = nextReview !== null && nextReview <= today && base !== 'needsPractice';

  const diagnostic = attempts.filter((a) => a.pool === 'diagnostic' && isAuto(a));
  const reviewItems = independent.filter((a) => a.pool === 'review');
  return {
    lessonId: lesson.id, base, status: due ? 'reviewDue' : base, opened,
    explained: events.some((e) => e.type === 'lesson-completed') || practice.length > 0,
    practice: {
      attempted: practice.length, correct: practice.filter(good).length, incorrect: practice.filter((a) => a.correctness === 'incorrect').length,
      selfReviewed: practice.filter((a) => a.correctness === 'self-reviewed').length, accuracy: auto.length ? auto.filter(good).length / auto.length : null,
    },
    independent: { total: checks.length, correct },
    retention: { total: reviewItems.length, correct: reviewItems.filter((a) => a.correctness === 'correct').length, passed: retained },
    diagnostic: { total: diagnostic.length, correct: diagnostic.filter((a) => a.correctness === 'correct').length },
    proficientDay, retainedDay, checkFailed, reviewFailed, stage, nextReview,
    reviewKind: nextReview === null ? null : proficientDay && unseen.review >= RULES.retentionMin ? 'retention' : 'refresh',
    unseen,
    insufficient: masterySize < RULES.independentMin || (!proficientDay && !canCheck),
    lastPracticed: practice.at(-1)?.at ?? null, lastIndependentCheck: checks.at(-1)?.at ?? null,
    lastActivity: [attempts.at(-1)?.at, events.at(-1)?.at].filter((x): x is string => !!x).sort().at(-1) ?? null,
  };
}

export interface Progress { states: Map<string, LessonState>; evidence: Evidence; attempts: Attempt[] }
/** The single source of truth for progress: everything is recomputed from stored attempts, never from counters. */
export function deriveProgress(content: Content, attempts: Attempt[], events: ActivityEvent[], today: string): Progress {
  const sorted = sortAttempts(attempts);
  const evidence = collectEvidence(sorted, events);
  const byLesson = new Map<string, Attempt[]>(), eventsByLesson = new Map<string, ActivityEvent[]>();
  for (const a of sorted) byLesson.set(a.lessonId, [...(byLesson.get(a.lessonId) ?? []), a]);
  for (const e of [...events].sort((a, b) => (a.at < b.at ? -1 : 1))) if (e.lessonId) eventsByLesson.set(e.lessonId, [...(eventsByLesson.get(e.lessonId) ?? []), e]);
  const states = new Map(content.lessons.map((l) => [l.id, deriveLesson(content, l, byLesson.get(l.id) ?? [], eventsByLesson.get(l.id) ?? [], evidence, today)]));
  return { states, evidence, attempts: sorted };
}

const RANK: Record<LessonState['base'], number> = { notStarted: 0, learning: 1, needsPractice: 1, practiced: 2, proficient: 3, mastered: 4 };
export const reached = (s: LessonState | undefined, base: LessonState['base']) => !!s && s.base !== 'needsPractice' && RANK[s.base] >= RANK[base];

/** A provisional diagnostic pass covers the lesson and, as a routing hint only, its untested prerequisites. */
export function provisionallyKnown(content: Content, states: Map<string, LessonState>): Set<string> {
  const known = new Set<string>();
  const failed = (id: string) => { const s = states.get(id)!; return s.diagnostic.total > s.diagnostic.correct || s.base === 'needsPractice'; };
  const mark = (id: string) => {
    if (known.has(id) || failed(id)) return;
    known.add(id);
    content.lesson.get(id)!.prerequisites.forEach(mark);
  };
  for (const [id, s] of states) if (s.diagnostic.total > 0 && s.diagnostic.correct === s.diagnostic.total) mark(id);
  return known;
}
export function satisfied(content: Content, states: Map<string, LessonState>): (id: string) => boolean {
  const known = provisionallyKnown(content, states);
  return (id) => known.has(id) || reached(states.get(id), 'practiced');
}
export function weakPrerequisites(content: Content, states: Map<string, LessonState>, id: string): string[] {
  return (content.lesson.get(id)?.prerequisites ?? []).filter((p) => {
    const s = states.get(p)!;
    return s.base === 'needsPractice' || (s.diagnostic.total > s.diagnostic.correct && !reached(s, 'practiced'));
  });
}
