import type { Content } from '../data/content.ts';
import { addDays, diffDays, weekday } from './dates.ts';
import { deriveProgress, reached, weakPrerequisites, type LessonState, type Progress } from './mastery.ts';
import { classify, REASON_CATEGORY, type Category, type Confidence } from './misconceptions.ts';
import { effectivePrefs } from './planner.ts';
import type { Attempt, Branch, StudentData, StudentReason } from './types.ts';

/** A measured proportion always travels with its denominator. `value` is null when there is nothing to divide by. */
export interface Ratio { n: number; of: number; value: number | null }
export const ratio = (n: number, of: number): Ratio => ({ n, of, value: of ? n / of : null });
/** Below this many observations a percentage is labelled as insufficient data. */
export const MIN_SAMPLE = 5;

export const isGraded = (a: Attempt) => a.correctness === 'correct' || a.correctness === 'incorrect';
export const isAssisted = (a: Attempt) => a.hintsUsed > 0 || a.solutionShown || a.attemptNumber > 1;
export const inRange = (day: string, from: string, to: string) => day >= from && day <= to;

export interface PeriodStats {
  from: string; to: string; attempts: number; activeMs: number; studyDays: number;
  independent: Ratio; assisted: Ratio; firstTry: Ratio; hints: Ratio; solutions: Ratio; afterSolution: number;
  reviews: Ratio; retention: Ratio; assignments: Ratio; studied: string[]; completedLessons: string[];
}
export function periodStats(data: StudentData, from: string, to: string): PeriodStats {
  const attempts = data.attempts.filter((a) => inRange(a.day, from, to));
  const graded = attempts.filter(isGraded);
  const independent = graded.filter((a) => !isAssisted(a)), assisted = graded.filter(isAssisted);
  const correct = (l: Attempt[]) => l.filter((a) => a.correctness === 'correct').length;
  const first = graded.filter((a) => a.attemptNumber === 1);
  const events = data.events.filter((e) => inRange(e.day, from, to));
  const sessions = data.sessions.filter((s) => inRange(s.day, from, to));
  const reviewsDone = events.filter((e) => e.type === 'review-completed');
  const review = graded.filter((a) => a.pool === 'review' && a.context === 'review' && !isAssisted(a));
  const due = data.assignments.filter((a) => a.status === 'active' && inRange(a.dueOn ?? a.createdAt.slice(0, 10), from, to));
  const progress = new Map(data.assignmentProgress.map((p) => [p.assignmentId, p]));
  return {
    from, to, attempts: attempts.length, activeMs: sessions.reduce((n, s) => n + s.activeMs, 0),
    studyDays: new Set(sessions.filter((s) => s.activeMs > 0).map((s) => s.day).concat(attempts.map((a) => a.day))).size,
    // An answer given after the solution was shown is assisted, never independent.
    independent: ratio(correct(independent), independent.length), assisted: ratio(correct(assisted), assisted.length),
    firstTry: ratio(correct(first), first.length), hints: ratio(attempts.filter((a) => a.hintsUsed > 0).length, attempts.length),
    solutions: ratio(attempts.filter((a) => a.solutionShown).length, attempts.length), afterSolution: assisted.filter((a) => a.solutionShown && a.correctness === 'correct').length,
    reviews: ratio(reviewsDone.filter((e) => e.data.passed === true).length, reviewsDone.length), retention: ratio(correct(review), review.length),
    assignments: ratio(due.filter((a) => progress.get(a.id)?.completedAt).length, due.length),
    studied: [...new Set([...attempts.map((a) => a.lessonId), ...events.filter((e) => e.type === 'lesson-opened').map((e) => e.lessonId!)])],
    completedLessons: [...new Set(events.filter((e) => e.type === 'lesson-completed').map((e) => e.lessonId!))],
  };
}

export interface TrendPoint { from: string; to: string; stats: PeriodStats }
export function trend(data: StudentData, from: string, to: string): TrendPoint[] {
  const days = diffDays(from, to) + 1, size = days <= 14 ? 1 : days <= 92 ? 7 : 30;
  const out: TrendPoint[] = [];
  for (let d = from; d <= to; d = addDays(d, size)) { const end = addDays(d, size - 1); const last = end > to ? to : end; out.push({ from: d, to: last, stats: periodStats(data, d, last) }); }
  return out;
}

export interface Coverage { total: number; assessable: number; started: number; practiced: number; proficient: number; mastered: number; needsPractice: number; unassessed: number }
export function coverage(content: Content, progress: Progress, filter: { grade?: number; branch?: Branch } = {}): Coverage {
  const c: Coverage = { total: 0, assessable: 0, started: 0, practiced: 0, proficient: 0, mastered: 0, needsPractice: 0, unassessed: 0 };
  for (const l of content.lessons) {
    if ((filter.grade && l.grade !== filter.grade) || (filter.branch && l.branch !== filter.branch)) continue;
    const s = progress.states.get(l.id)!;
    c.total++;
    if (l.masteryEvidenceAvailable) c.assessable++;
    if (s.base !== 'notStarted') c.started++;
    if (reached(s, 'practiced')) c.practiced++;
    if (reached(s, 'proficient')) c.proficient++;
    if (reached(s, 'mastered')) c.mastered++;
    if (s.base === 'needsPractice') c.needsPractice++;
    // Not assessed is a separate count; it is never merged into failures.
    if (!s.independent.total && !s.diagnostic.total) c.unassessed++;
  }
  return c;
}

export function recommendedMinutes(data: StudentData, from: string, to: string): number {
  const prefs = effectivePrefs(data.settings, data.plan, to);
  let n = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) if (!prefs.restWeekdays.includes(weekday(d)) && !prefs.restDates.includes(d)) n += prefs.dailyMinutes;
  return n;
}

/* ---------- mistakes ---------- */
export interface MistakeView {
  attempt: Attempt; category: Category; confidence: Confidence | 'confirmed'; pattern: string; studentReason: StudentReason | null; reviewed: boolean; note: string;
}
export function studentReasons(data: StudentData): Map<string, StudentReason> {
  const m = new Map<string, StudentReason>();
  for (const e of [...data.events].sort((a, b) => (a.at < b.at ? -1 : 1))) if (e.type === 'mistake-tagged') m.set(String(e.data.attemptId), e.data.reason as StudentReason);
  return m;
}
export function mistakeViews(data: StudentData): MistakeView[] {
  const reasons = studentReasons(data);
  const reviews = new Map([...data.misconceptionReviews].sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1)).map((r) => [r.attemptId, r]));
  return data.attempts.filter((a) => a.correctness === 'incorrect').map((attempt): MistakeView => {
    const studentReason = reasons.get(attempt.id) ?? null, review = reviews.get(attempt.id);
    let f = classify(attempt)[0]!;
    // The learner's own explanation is used only when the numbers explain nothing, and only with low confidence.
    if (f.category === 'insufficient-evidence' && studentReason && studentReason !== 'unknown') f = { category: REASON_CATEGORY[studentReason], confidence: 'low', pattern: 'student-reported' };
    if (review) return { attempt, category: review.verdict === 'dismissed' ? 'insufficient-evidence' : (review.category as Category), confidence: 'confirmed', pattern: f.pattern, studentReason, reviewed: true, note: review.note };
    return { attempt, category: f.category, confidence: f.confidence, pattern: f.pattern, studentReason, reviewed: false, note: '' };
  }).sort((a, b) => (a.attempt.at < b.attempt.at ? 1 : -1));
}

export interface Weakness {
  lessonId: string; category: Category; pattern: string; confidence: Confidence | 'confirmed'; mistakes: MistakeView[]; graded: number;
  weakPrerequisites: string[]; repeated: boolean; lastAt: string;
}
export function groupWeaknesses(content: Content, data: StudentData, progress: Progress): Weakness[] {
  const groups = new Map<string, MistakeView[]>();
  for (const m of mistakeViews(data)) {
    if (m.reviewed && m.category === 'insufficient-evidence') continue;
    const key = `${m.attempt.lessonId}|${m.category}`;
    groups.set(key, [...(groups.get(key) ?? []), m]);
  }
  const rank = { confirmed: 3, high: 2, medium: 1, low: 0 };
  return [...groups.values()].map((mistakes): Weakness => {
    const top = [...mistakes].sort((a, b) => rank[b.confidence] - rank[a.confidence])[0]!;
    const samePattern = mistakes.filter((m) => m.pattern === top.pattern && !['no-known-pattern', 'near-miss'].includes(m.pattern));
    const repeated = samePattern.length >= 2;
    // One occurrence can be accidental; repetition of the same recognisable error raises confidence.
    const confidence = top.confidence === 'confirmed' ? 'confirmed' : repeated ? (top.confidence === 'low' ? 'medium' : 'high') : top.confidence === 'high' ? 'medium' : top.confidence;
    const lessonId = top.attempt.lessonId;
    return { lessonId, category: top.category, pattern: top.pattern, confidence, mistakes, repeated, weakPrerequisites: weakPrerequisites(content, progress.states, lessonId),
      graded: data.attempts.filter((a) => a.lessonId === lessonId && isGraded(a)).length, lastAt: mistakes[0]!.attempt.at };
  }).sort((a, b) => b.mistakes.length - a.mistakes.length || (a.lastAt < b.lastAt ? 1 : -1));
}

/* ---------- early intervention ---------- */
export interface InterventionRules { failures: number; hintShare: number; accuracyDrop: number; absentDays: number; overdueDays: number; minSample: number }
export const DEFAULT_INTERVENTION_RULES: InterventionRules = { failures: 3, hintShare: 0.6, accuracyDrop: 0.2, absentDays: 4, overdueDays: 3, minSample: 6 };
export type InterventionKind = 'repeated-failures' | 'prerequisite-gap' | 'declining-accuracy' | 'forgotten' | 'hint-dependence' | 'hard-assignment' | 'missed-reviews' | 'absence' | 'help-requested';
export type InterventionAction = 'assign-review' | 'assign-prerequisite' | 'encourage' | 'assess' | 'adjust-plan' | 'reply';
export interface Intervention { kind: InterventionKind; lessonId: string | null; prerequisites: string[]; assignmentId: string | null; score: number; evidence: Record<string, number | string>; actions: InterventionAction[] }

export function interventions(content: Content, data: StudentData, progress: Progress, today: string, rules = DEFAULT_INTERVENTION_RULES): Intervention[] {
  const out: Intervention[] = [];
  const push = (i: Partial<Intervention> & Pick<Intervention, 'kind' | 'score' | 'evidence' | 'actions'>) => out.push({ lessonId: null, prerequisites: [], assignmentId: null, ...i });
  const recent = progress.attempts.filter((a) => a.day >= addDays(today, -21) && isGraded(a) && a.pool !== 'diagnostic');
  const byLesson = new Map<string, Attempt[]>();
  for (const a of recent) byLesson.set(a.lessonId, [...(byLesson.get(a.lessonId) ?? []), a]);
  for (const [lessonId, list] of byLesson) {
    const s = progress.states.get(lessonId)!;
    const solo = list.filter((a) => !isAssisted(a));
    let streak = 0;
    for (const a of [...solo].reverse()) { if (a.correctness === 'correct') break; streak++; }
    const weak = weakPrerequisites(content, progress.states, lessonId);
    // More dependents means a gap here blocks more of the later curriculum.
    const reach = Math.min(3, content.dependents.get(lessonId)!.length) / 3;
    if (streak >= rules.failures) {
      if (weak.length) push({ kind: 'prerequisite-gap', lessonId, prerequisites: weak, score: 90 + streak + reach * 5, evidence: { count: streak, prerequisites: weak.length }, actions: ['assign-prerequisite', 'encourage'] });
      else push({ kind: 'repeated-failures', lessonId, score: 75 + streak * 2 + reach * 5, evidence: { count: streak }, actions: ['assign-review', 'encourage'] });
    }
    if (s.reviewFailed) push({ kind: 'forgotten', lessonId, score: 70 + reach * 10, evidence: { correct: s.retention.correct, total: s.retention.total }, actions: ['assign-review'] });
    const hinted = list.filter((a) => a.hintsUsed > 0 || a.solutionShown).length;
    if (list.length >= rules.minSample && hinted / list.length >= rules.hintShare) push({ kind: 'hint-dependence', lessonId, score: 45 + reach * 5, evidence: { count: hinted, total: list.length }, actions: ['assign-review', 'assess'] });
  }
  const week = periodStats(data, addDays(today, -6), today).independent, prior = periodStats(data, addDays(today, -20), addDays(today, -7)).independent;
  if (week.of >= rules.minSample && prior.of >= rules.minSample && prior.value! - week.value! >= rules.accuracyDrop) {
    push({ kind: 'declining-accuracy', score: 60, evidence: { from: Math.round(prior.value! * 100), to: Math.round(week.value! * 100), n: week.of, m: prior.of }, actions: ['assess', 'encourage'] });
  }
  const overdue = [...progress.states.values()].filter((s) => s.nextReview && diffDays(s.nextReview, today) >= rules.overdueDays && s.status === 'reviewDue');
  if (overdue.length) push({ kind: 'missed-reviews', lessonId: overdue[0]!.lessonId, score: 40 + Math.min(10, overdue.length), evidence: { count: overdue.length }, actions: ['assign-review', 'adjust-plan'] });
  const last = lastActivityDay(data);
  if (last && !data.settings.paused) {
    const prefs = effectivePrefs(data.settings, data.plan, today);
    let missed = 0;
    for (let d = addDays(last, 1); d < today; d = addDays(d, 1)) if (!prefs.restWeekdays.includes(weekday(d)) && !prefs.restDates.includes(d)) missed++;
    if (missed >= rules.absentDays) push({ kind: 'absence', score: 50 + Math.min(20, missed), evidence: { count: missed }, actions: ['encourage', 'adjust-plan'] });
  }
  const progressOf = new Map(data.assignmentProgress.map((p) => [p.assignmentId, p]));
  for (const a of data.assignments.filter((x) => x.status === 'active')) {
    const graded = data.attempts.filter((x) => x.contextId === a.id && isGraded(x)), wrong = graded.filter((x) => x.correctness === 'incorrect').length;
    if (graded.length >= 4 && wrong / graded.length > 0.6 && !progressOf.get(a.id)?.completedAt) push({ kind: 'hard-assignment', assignmentId: a.id, lessonId: a.lessonIds[0] ?? null, score: 65, evidence: { count: wrong, total: graded.length }, actions: ['assign-prerequisite', 'encourage'] });
  }
  const unread = data.messages.filter((m) => m.senderId === m.studentId && !m.readAt && m.kind !== 'text');
  for (const m of unread.slice(0, 3)) push({ kind: 'help-requested', lessonId: m.lessonId, score: 95, evidence: {}, actions: ['reply'] });
  return out.sort((a, b) => b.score - a.score);
}
export function lastActivityDay(data: StudentData): string | null {
  let last = '';
  for (const a of data.attempts) if (a.day > last) last = a.day;
  for (const e of data.events) if (e.day > last) last = e.day;
  return last || null;
}

/* ---------- presence ---------- */
export type Presence = 'studying' | 'paused' | 'recent' | 'offline';
/** "Studying now" requires a heartbeat from the last two and a half minutes. A stale signal is never shown as online. */
export function presence(data: StudentData, now: Date): { state: Presence; at: string | null } {
  const session = [...data.sessions].sort((a, b) => (a.lastActiveAt < b.lastActiveAt ? 1 : -1))[0];
  const lastEvent = data.events.reduce((m, e) => (e.at > m ? e.at : m), '');
  const at = [session?.lastActiveAt ?? '', lastEvent].sort().at(-1) || null;
  if (!at) return { state: 'offline', at: null };
  const age = now.getTime() - Date.parse(at);
  if (session && session.state === 'active' && now.getTime() - Date.parse(session.lastActiveAt) < 150_000) return { state: 'studying', at };
  if (session?.state === 'paused' && age < 30 * 60_000) return { state: 'paused', at };
  return { state: age < 30 * 60_000 ? 'recent' : 'offline', at };
}

/* ---------- weekly briefing ---------- */
export interface Recommendation { kind: 'prerequisite' | 'review' | 'correct-mistakes' | 'assess' | 'continue' | 'routine'; lessonIds: string[]; evidence: Record<string, number | string> }
export interface Briefing {
  from: string; to: string; stats: PeriodStats; previous: PeriodStats; learned: string[]; mastered: string[]; retained: string[]; difficult: string[]; forgetting: string[];
  recurring: Weakness[]; improvements: { lessonId: string; before: Ratio; after: Ratio }[]; prerequisites: string[]; achievements: { kind: string; lessonId: string | null; value: number }[];
  recommendations: Recommendation[]; enoughData: boolean;
}
export function weeklyBriefing(content: Content, data: StudentData, from: string, to: string): Briefing {
  const upTo = { ...data, attempts: data.attempts.filter((a) => a.day <= to), events: data.events.filter((e) => e.day <= to) };
  const progress = deriveProgress(content, upTo.attempts, upTo.events, to);
  const stats = periodStats(data, from, to), previous = periodStats(data, addDays(from, -7), addDays(from, -1));
  const all = [...progress.states.values()];
  const mastered = all.filter((s) => s.proficientDay && inRange(s.proficientDay, from, to)).map((s) => s.lessonId);
  const retained = all.filter((s) => s.retainedDay && inRange(s.retainedDay, from, to)).map((s) => s.lessonId);
  const difficult = all.filter((s) => s.base === 'needsPractice').map((s) => s.lessonId);
  const forgetting = all.filter((s) => s.reviewFailed || (s.status === 'reviewDue' && s.reviewKind === 'retention' && diffDays(s.nextReview!, to) >= 2)).map((s) => s.lessonId);
  const weaknesses = groupWeaknesses(content, upTo, progress);
  const recurring = weaknesses.filter((x) => x.category !== 'insufficient-evidence' && x.mistakes.filter((m) => inRange(m.attempt.day, from, to)).length >= 2);
  const improvements = improvement(upTo, from, to);
  const prerequisites = [...new Set(difficult.flatMap((id) => weakPrerequisites(content, progress.states, id)))];
  const achievements: Briefing['achievements'] = [
    ...retained.map((lessonId) => ({ kind: 'retained', lessonId, value: 1 })), ...mastered.map((lessonId) => ({ kind: 'proficient', lessonId, value: 1 })),
    ...improvements.slice(0, 2).map((i) => ({ kind: 'improved', lessonId: i.lessonId, value: Math.round((i.after.value! - i.before.value!) * 100) })),
    ...(stats.studyDays >= 3 ? [{ kind: 'steady', lessonId: null, value: stats.studyDays }] : []),
  ];
  const enoughData = stats.attempts >= MIN_SAMPLE;
  const recommendations: Recommendation[] = [];
  if (enoughData) {
    if (prerequisites.length) recommendations.push({ kind: 'prerequisite', lessonIds: prerequisites.slice(0, 3), evidence: { count: prerequisites.length } });
    if (forgetting.length) recommendations.push({ kind: 'review', lessonIds: forgetting.slice(0, 3), evidence: { count: forgetting.length } });
    if (recurring.length) recommendations.push({ kind: 'correct-mistakes', lessonIds: [recurring[0]!.lessonId], evidence: { count: recurring[0]!.mistakes.length, category: recurring[0]!.category } });
    const rest = difficult.filter((id) => !prerequisites.includes(id) && id !== recurring[0]?.lessonId);
    if (rest.length) recommendations.push({ kind: 'review', lessonIds: rest.slice(0, 3), evidence: { count: rest.length } });
    const ready = all.filter((s) => s.base === 'practiced' && !s.insufficient).map((s) => s.lessonId);
    if (ready.length) recommendations.push({ kind: 'assess', lessonIds: ready.slice(0, 3), evidence: { count: ready.length } });
    if (stats.studyDays < 3) recommendations.push({ kind: 'routine', lessonIds: [], evidence: { count: stats.studyDays } });
    const open = all.filter((s) => s.base === 'learning').sort((a, b) => ((a.lastActivity ?? '') < (b.lastActivity ?? '') ? 1 : -1)).map((s) => s.lessonId);
    if (open.length) recommendations.push({ kind: 'continue', lessonIds: open.slice(0, 1), evidence: {} });
    const next = content.lessons.find((l) => progress.states.get(l.id)!.base === 'notStarted' && l.prerequisites.length > 0 && l.prerequisites.every((p) => reached(progress.states.get(p), 'practiced')));
    if (next) recommendations.push({ kind: 'continue', lessonIds: [next.id], evidence: {} });
  }
  return { from, to, stats, previous, learned: stats.completedLessons, mastered, retained, difficult, forgetting, recurring, improvements, prerequisites, achievements, recommendations: recommendations.slice(0, 3), enoughData };
}
/** Compares graded first tries before and after the first mistake-driven practice in a lesson. */
export function improvement(data: StudentData, from: string, to: string): Briefing['improvements'] {
  const out: Briefing['improvements'] = [];
  const byLesson = new Map<string, Attempt[]>();
  for (const a of [...data.attempts].sort((x, y) => (x.at < y.at ? -1 : 1))) if (isGraded(a) && a.attemptNumber === 1 && a.pool !== 'diagnostic') byLesson.set(a.lessonId, [...(byLesson.get(a.lessonId) ?? []), a]);
  const right = (l: Attempt[]) => ratio(l.filter((a) => a.correctness === 'correct' && !a.solutionShown).length, l.length);
  for (const [lessonId, list] of byLesson) {
    if (list.length < 6 || !inRange(list.at(-1)!.day, from, to)) continue;
    const mid = Math.floor(list.length / 2), before = right(list.slice(0, mid)), after = right(list.slice(mid));
    if (after.value! - before.value! >= 0.2) out.push({ lessonId, before, after });
  }
  return out.sort((a, b) => b.after.value! - b.before.value! - (a.after.value! - a.before.value!));
}

/* ---------- export ---------- */
/** Prevents spreadsheet formula execution when a CSV is opened, and quotes separators. */
export function csvCell(v: string | number | null): string {
  let s = v === null ? '' : String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n;]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}
export const toCsv = (rows: (string | number | null)[][]) => '\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
export type { LessonState };
