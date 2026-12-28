import type { Content } from '../data/content.ts';
import { addDays, diffDays, weekday } from './dates.ts';
import { deriveProgress, provisionallyKnown, reached, satisfied, type LessonState } from './mastery.ts';
import type { Assignment, AssignmentProgress, PlanPrefs, Settings, StudentData } from './types.ts';

export type TaskKind = 'review' | 'refresh' | 'explain' | 'practice' | 'check' | 'assignment';
export type Purpose = 'due-review' | 'refresh' | 'foundation' | 'continue' | 'weak-prerequisite' | 'school' | 'mentor-priority' | 'mentor-assignment' | 'exam-prep';
export interface Task {
  id: string; kind: TaskKind; lessonId: string | null; assignmentId: string | null; minutes: number; purpose: Purpose;
  /** For a prerequisite step: the topic the learner is really heading to. */
  towards: string | null; done: boolean;
}
export interface DayPlan {
  day: string; budget: number; rest: boolean; tasks: Task[]; focus: string | null; focusPurpose: Purpose | null; towards: string | null;
  deferredReviews: number; deferredAssignments: number; done: boolean;
  /** Why today looks the way it does, in the order of importance. */
  notes: PlanNote[];
}
export type PlanNote =
  | { kind: 'welcome-back'; days: number } | { kind: 'prerequisite-first'; lessonId: string; towards: string } | { kind: 'mentor-plan'; reason: string }
  | { kind: 'short-day' } | { kind: 'more-reviews'; count: number } | { kind: 'moving-faster'; lessonId: string } | { kind: 'assignments-later'; count: number };
export interface EffectivePrefs {
  dailyMinutes: number; restWeekdays: number[]; restDates: string[]; schoolTopic: string | null; targetTopics: string[];
  priorities: string[]; exams: PlanPrefs['exams']; targetGrade: number | null;
}

/** One calendar for both people: the mentor's latest plan is layered onto the learner's own settings. */
export function effectivePrefs(settings: Settings, plan: PlanPrefs | null, today: string): EffectivePrefs {
  const mentorNewer = !!plan?.dailyMinutes && plan.createdAt > settings.minutesSetAt;
  return {
    dailyMinutes: mentorNewer ? plan!.dailyMinutes! : settings.dailyMinutes,
    restWeekdays: plan?.studyWeekdays?.length ? [0, 1, 2, 3, 4, 5, 6].filter((d) => !plan.studyWeekdays!.includes(d)) : settings.restWeekdays,
    restDates: [...new Set([...settings.restDates, ...(plan?.restDates ?? [])])],
    schoolTopic: plan?.schoolTopic ?? settings.schoolTopic,
    targetTopics: plan?.targetTopics ?? [],
    priorities: (plan?.priorities ?? []).filter((p) => p.until >= today).map((p) => p.lessonId),
    exams: (plan?.exams ?? []).filter((e) => e.date >= today).sort((a, b) => (a.date < b.date ? -1 : 1)),
    targetGrade: plan?.targetGrade ?? null,
  };
}

/** Deepest unmet prerequisite of a goal, or the goal itself when everything it needs is in place. */
export function firstStepTowards(content: Content, states: Map<string, LessonState>, goal: string): string | null {
  const isOk = satisfied(content, states), seen = new Set<string>();
  const find = (id: string): string | null => {
    if (seen.has(id)) return null;
    seen.add(id);
    for (const p of content.lesson.get(id)?.prerequisites ?? []) if (!isOk(p)) { const step = find(p); if (step) return step; }
    return id;
  };
  if (!content.lesson.has(goal) || reached(states.get(goal), 'practiced')) return null;
  return find(goal);
}

interface Focus { lessonId: string; purpose: Purpose; towards: string | null }
/** What a lesson still offers: practice, an independent check, or nothing until its review date. */
export function remainingSteps(s: LessonState): ('explain' | 'practice' | 'check')[] {
  if (s.base === 'notStarted' || (s.base === 'learning' && !s.explained)) return ['explain', 'practice', ...(s.insufficient ? [] : ['check' as const])];
  if (s.base === 'learning') return ['practice', ...(s.insufficient ? [] : ['check' as const])];
  if (s.base === 'needsPractice') return ['practice', ...(s.checkOpen ? ['check' as const] : [])];
  if (s.base === 'practiced' && s.checkOpen) return ['check'];
  return [];
}

export function chooseFocus(content: Content, states: Map<string, LessonState>, settings: Settings, prefs: EffectivePrefs): Focus | null {
  const open = (id: string) => content.lesson.has(id) && remainingSteps(states.get(id)!).length > 0;
  const step = (goal: string, purpose: Purpose): Focus | null => {
    if (!open(goal)) return null;
    const id = firstStepTowards(content, states, goal) ?? goal;
    return id === goal ? { lessonId: id, purpose, towards: null } : { lessonId: id, purpose: 'weak-prerequisite', towards: goal };
  };
  for (const id of prefs.priorities) { const f = step(id, 'mentor-priority'); if (f) return f; }

  // Finish what was started before opening something new.
  const active = content.lessons.filter((l) => { const s = states.get(l.id)!; return s.lastActivity && s.opened && open(l.id); })
    .sort((a, b) => (states.get(a.id)!.lastActivity! < states.get(b.id)!.lastActivity! ? 1 : -1))[0];
  if (active) {
    // Repeated difficulty is a reason to strengthen what the topic rests on, not to repeat the topic itself.
    const base = states.get(active.id)!.base === 'needsPractice' ? firstStepTowards(content, states, active.id) : null;
    return base && base !== active.id && open(base) ? { lessonId: base, purpose: 'weak-prerequisite', towards: active.id } : { lessonId: active.id, purpose: 'continue', towards: null };
  }

  for (const e of prefs.exams.slice(0, 1)) for (const id of e.lessonIds) { const f = step(id, 'exam-prep'); if (f) return f; }
  for (const id of prefs.targetTopics) { const f = step(id, 'mentor-priority'); if (f) return f; }
const start = settings.startLesson;
  if (start && states.get(start)?.base === 'notStarted') return { lessonId: start, purpose: 'continue', towards: null };

  const known = provisionallyKnown(content, states), isOk = satisfied(content, states);
  const failedDiagnostic = (id: string) => { const d = states.get(id)!.diagnostic; return d.total > d.correct; };
  const ready = content.lessons.filter((l) => open(l.id) && !known.has(l.id) && l.prerequisites.every(isOk)
    && (settings.trackView === 'all' || l.track !== 'advanced'));
  const limit = prefs.targetGrade ?? settings.grade;
  const inScope = limit ? ready.filter((l) => l.grade <= limit) : ready;
  const pool = inScope.length ? inScope : ready;
  const next = pool.find((l) => failedDiagnostic(l.id)) ?? pool[0];
  return next ? { lessonId: next.id, purpose: failedDiagnostic(next.id) ? 'weak-prerequisite' : 'foundation', towards: null } : null;
}

export const REVIEW_MINUTES = 5;
export const SHORT_MINUTES = 15;
export function assignmentRemaining(a: Assignment, p: AssignmentProgress | undefined): number {
  if (p?.completedAt || a.status === 'cancelled') return 0;
  const left = p && p.total > 0 ? 1 - p.completed / p.total : 1;
  return Math.max(3, Math.round(a.estimatedMinutes * left));
}
const PRIORITY = { high: 0, normal: 1, low: 2 } as const;

/**
 * Deterministic for a day: tasks come from what was known when the day began, and completion is read from today's activity.
 * Nothing is carried over as debt, so a missed week still yields one ordinary day.
 */
export function buildDayPlan(content: Content, data: StudentData, day: string): DayPlan {
  const before = deriveProgress(content, data.attempts.filter((a) => a.day < day), data.events.filter((e) => e.day < day), day);
  const prefs = effectivePrefs(data.settings, data.plan, day);
  const short = data.settings.shortDay === day, budget = short ? Math.min(SHORT_MINUTES, prefs.dailyMinutes) : prefs.dailyMinutes;
  const restToday = data.settings.paused || prefs.restWeekdays.includes(weekday(day)) || prefs.restDates.includes(day);
  const states = before.states;
  const tasks: Task[] = [];
  let left = budget;
  const push = (t: Omit<Task, 'done' | 'id'>) => { tasks.push({ ...t, id: `${t.kind}:${t.lessonId ?? t.assignmentId}`, done: false }); left -= t.minutes; };

  const due = [...states.values()].filter((s) => s.status === 'reviewDue')
    .sort((a, b) => (a.nextReview! < b.nextReview! ? -1 : a.nextReview! > b.nextReview! ? 1 : content.order.get(a.lessonId)! - content.order.get(b.lessonId)!));
  const reviewSlots = Math.max(1, Math.floor(budget / 3 / REVIEW_MINUTES));
  for (const s of due.slice(0, reviewSlots)) {
    push({ kind: s.reviewKind === 'retention' ? 'review' : 'refresh', lessonId: s.lessonId, assignmentId: null, minutes: REVIEW_MINUTES, purpose: s.reviewKind === 'retention' ? 'due-review' : 'refresh', towards: null });
  }

  const progress = new Map(data.assignmentProgress.map((p) => [p.assignmentId, p]));
  // An assignment finished today stays in today's queue as done instead of silently vanishing.
  const wasOpen = (a: Assignment) => { const p = progress.get(a.id); return a.status === 'active' && !(p?.completedAt && p.completedAt < startOfDayMarker(data, day)); };
  const pending = data.assignments.filter(wasOpen).sort((a, b) =>
    PRIORITY[a.priority] - PRIORITY[b.priority] || (a.dueOn ?? '9999').localeCompare(b.dueOn ?? '9999') || a.createdAt.localeCompare(b.createdAt));
  const urgent = (a: Assignment) => a.priority === 'high' || (a.dueOn !== null && diffDays(day, a.dueOn) <= 1);
  let assignmentBudget = Math.max(REVIEW_MINUTES, Math.round(left / 2)), deferredAssignments = 0;
  for (const a of pending) {
    const cap = urgent(a) ? left : Math.min(left, assignmentBudget);
    if (cap < 3 || tasks.filter((t) => t.kind === 'assignment').length >= 2) { deferredAssignments++; continue; }
    const minutes = Math.min(cap, Math.max(3, a.estimatedMinutes));
    assignmentBudget -= minutes;
    push({ kind: 'assignment', lessonId: a.type === 'learn' ? a.lessonIds[0] ?? null : null, assignmentId: a.id, minutes, purpose: 'mentor-assignment', towards: null });
  }

  const focus = chooseFocus(content, states, data.settings, prefs);
  const addLesson = (f: Focus, minutes: number) => {
    const steps = remainingSteps(states.get(f.lessonId)!);
    const weight = { explain: 8, practice: 12, check: 5 };
    const total = steps.reduce((n, k) => n + weight[k], 0);
    let spare = minutes;
    for (const kind of steps) {
      const m = Math.min(spare, Math.max(3, Math.round((weight[kind] / total) * Math.min(minutes, total * 1.5))));
      if (m < 3) break;
      if (!tasks.some((t) => t.id === `${kind}:${f.lessonId}`)) push({ kind, lessonId: f.lessonId, assignmentId: null, minutes: m, purpose: f.purpose, towards: f.towards });
      spare -= m;
    }
  };
  const school = prefs.schoolTopic && prefs.schoolTopic !== focus?.lessonId ? prefs.schoolTopic : null;
  const wantsSchool = school && remainingSteps(states.get(school)!).length > 0;
  const isOk = satisfied(content, states);
  const schoolReady = wantsSchool && content.lesson.get(school)!.prerequisites.every(isOk);
  if (focus && left >= 5) {
    // School work runs in parallel only once its prerequisites are in place; before that the focus is the path to it.
    const schoolStep = wantsSchool && !schoolReady ? firstStepTowards(content, states, school) : null;
    const main: Focus = schoolStep && data.settings.goal === 'school' ? { lessonId: schoolStep, purpose: 'weak-prerequisite', towards: school } : focus;
    const share = schoolReady && left >= 20 ? Math.round(left * (data.settings.goal === 'school' ? 0.35 : 0.6)) : left;
    addLesson(main, share);
    if (schoolReady && left >= 5) addLesson({ lessonId: school, purpose: 'school', towards: null }, left);
  }
  // A long day has room for the next topic too. It is chosen as if today's topic were finished, and simply waits if it is not.
  let ahead: string | null = null;
  if (focus) {
    const later = new Map(states), taken = new Set(tasks.filter((t) => t.lessonId).map((t) => t.lessonId!));
    for (let i = 0; i < 3 && left >= NEXT_TOPIC_MINUTES; i++) {
      for (const id of taken) { const s = later.get(id)!; if (!reached(s, 'practiced')) later.set(id, { ...s, base: 'practiced', status: 'practiced', checkOpen: false, opened: true }); else later.set(id, { ...s, checkOpen: false }); }
      const f = chooseFocus(content, later, { ...data.settings, startLesson: null }, prefs);
      if (!f || taken.has(f.lessonId)) break;
      addLesson(f, left); taken.add(f.lessonId); ahead ??= f.lessonId;
    }
  }

  const plan: DayPlan = {
    day, budget, rest: restToday, tasks: restToday ? [] : tasks, focus: focus?.lessonId ?? null, focusPurpose: focus?.purpose ?? null, towards: focus?.towards ?? null,
    deferredReviews: Math.max(0, due.length - reviewSlots), deferredAssignments, done: false,
    notes: restToday ? [] : planNotes(data, day, { short, focus, ahead, due: due.length, reviewSlots, deferredAssignments }),
  };
  markDone(content, data, plan);
  return plan;
}

const NEXT_TOPIC_MINUTES = 15;
/** Explains today's changes from recorded facts only. */
function planNotes(data: StudentData, day: string, p: { short: boolean; focus: Focus | null; ahead: string | null; due: number; reviewSlots: number; deferredAssignments: number }): PlanNote[] {
  const notes: PlanNote[] = [];
  let last = '';
  for (const e of data.events) if (e.day < day && e.day > last) last = e.day;
  for (const a of data.attempts) if (a.day < day && a.day > last) last = a.day;
  const gap = last ? diffDays(last, day) - 1 : 0;
  if (p.short) notes.push({ kind: 'short-day' });
  if (gap >= 3) notes.push({ kind: 'welcome-back', days: gap });
  if (data.plan && data.plan.reason && diffDays(data.plan.createdAt.slice(0, 10), day) <= 2 && diffDays(data.plan.createdAt.slice(0, 10), day) >= 0) notes.push({ kind: 'mentor-plan', reason: data.plan.reason });
  if (p.focus?.purpose === 'weak-prerequisite' && p.focus.towards) notes.push({ kind: 'prerequisite-first', lessonId: p.focus.lessonId, towards: p.focus.towards });
  if (p.due > p.reviewSlots) notes.push({ kind: 'more-reviews', count: p.due });
  if (p.ahead) notes.push({ kind: 'moving-faster', lessonId: p.ahead });
  if (p.deferredAssignments) notes.push({ kind: 'assignments-later', count: p.deferredAssignments });
  return notes;
}

/** ISO instant that separates completions of earlier local days from today's: the earliest event of today, else infinity. */
function startOfDayMarker(data: StudentData, day: string): string {
  let min = '';
  for (const e of data.events) if (e.day === day && (!min || e.at < min)) min = e.at;
  for (const a of data.attempts) if (a.day === day && (!min || a.at < min)) min = a.at;
  return min || '9999';
}

function markDone(content: Content, data: StudentData, plan: DayPlan): void {
  const attempts = data.attempts.filter((a) => a.day === plan.day), events = data.events.filter((e) => e.day === plan.day);
  const now = deriveProgress(content, data.attempts, data.events, plan.day).states;
  for (const t of plan.tasks) {
    const mine = attempts.filter((a) => a.lessonId === t.lessonId), s = t.lessonId ? now.get(t.lessonId) : undefined;
    if (t.kind === 'explain') t.done = events.some((e) => e.lessonId === t.lessonId && e.type === 'lesson-completed');
    else if (t.kind === 'practice') t.done = reached(s, 'practiced') || new Set(mine.filter((a) => a.pool === 'practice').map((a) => a.questionId)).size >= 6;
    else if (t.kind === 'check') t.done = reached(s, 'proficient') || (s?.checkFailed ?? false) || events.some((e) => e.lessonId === t.lessonId && e.type === 'assessment-completed');
    else if (t.kind === 'assignment') t.done = !!data.assignmentProgress.find((p) => p.assignmentId === t.assignmentId)?.completedAt;
    else t.done = events.some((e) => e.lessonId === t.lessonId && e.type === 'review-completed');
  }
  plan.done = plan.tasks.length > 0 && plan.tasks.every((t) => t.done);
}

export interface Preview { day: string; rest: boolean; reviews: string[]; focus: string | null; assignments: string[] }
/** A provisional look ahead that assumes the current topic gets finished. It is recalculated whenever evidence changes. */
export function previewDays(content: Content, data: StudentData, from: string, count: number): Preview[] {
  const prefs = effectivePrefs(data.settings, data.plan, from);
  const states = new Map(deriveProgress(content, data.attempts, data.events, from).states);
  const out: Preview[] = [];
  const planned = new Set<string>();
  const doneAssignments = new Set(data.assignmentProgress.filter((p) => p.completedAt).map((p) => p.assignmentId));
  const today = chooseFocus(content, states, data.settings, prefs);
  const assume = (id: string) => states.set(id, { ...states.get(id)!, base: 'practiced', status: 'practiced', insufficient: true, checkOpen: false, opened: true });
  if (today) assume(today.lessonId);
  for (let i = 1; i <= count; i++) {
    const day = addDays(from, i);
    const rest = prefs.restWeekdays.includes(weekday(day)) || prefs.restDates.includes(day);
    const reviews = rest ? [] : [...states.values()].filter((s) => s.nextReview && s.nextReview <= day && !planned.has(s.lessonId)).slice(0, Math.max(1, Math.floor(prefs.dailyMinutes / 3 / REVIEW_MINUTES))).map((s) => s.lessonId);
    reviews.forEach((id) => planned.add(id));
    const f = rest ? null : chooseFocus(content, states, data.settings, { ...prefs, priorities: prefs.priorities.filter((p) => states.get(p)!.base !== 'practiced') });
    if (f) assume(f.lessonId);
    out.push({ day, rest, reviews, focus: f?.lessonId ?? null, assignments: data.assignments.filter((a) => a.status === 'active' && a.dueOn === day && !doneAssignments.has(a.id)).map((a) => a.id) });
  }
  return out;
}

export interface LoadWarning { kind: 'time' | 'prerequisite'; lessonIds: string[]; needed?: number; available?: number }
/** Checks a draft assignment against the time really available before its due date and against missing foundations. */
export function assignmentWarnings(content: Content, data: StudentData, draft: Pick<Assignment, 'lessonIds' | 'estimatedMinutes' | 'dueOn'>, today: string): LoadWarning[] {
  const out: LoadWarning[] = [];
  const prefs = effectivePrefs(data.settings, data.plan, today);
  const states = deriveProgress(content, data.attempts, data.events, today).states, isOk = satisfied(content, states);
  if (draft.dueOn) {
    let days = 0;
    for (let d = today; d <= draft.dueOn; d = addDays(d, 1)) if (!prefs.restWeekdays.includes(weekday(d)) && !prefs.restDates.includes(d)) days++;
    const progress = new Map(data.assignmentProgress.map((p) => [p.assignmentId, p]));
    const other = data.assignments.filter((a) => a.status === 'active' && a.dueOn && a.dueOn <= draft.dueOn!).reduce((n, a) => n + assignmentRemaining(a, progress.get(a.id)), 0);
    const available = days * prefs.dailyMinutes;
    if (draft.estimatedMinutes + other > available) out.push({ kind: 'time', lessonIds: [], needed: draft.estimatedMinutes + other, available });
  }
  const missing = [...new Set(draft.lessonIds.flatMap((id) => (content.lesson.get(id)?.prerequisites ?? []).filter((p) => !isOk(p) && !draft.lessonIds.includes(p))))];
  if (missing.length) out.push({ kind: 'prerequisite', lessonIds: missing });
  return out;
}
