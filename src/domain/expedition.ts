import type { Content } from '../data/content.ts';
import { reached, weakPrerequisites, type Progress, type Status } from './mastery.ts';
import { previewDays, type DayPlan } from './planner.ts';
import type { Lesson, StudentData } from './types.ts';

/** The landscape groups lessons for orientation only. It adds no order of its own: the route comes from the learner's plan. */
export const REGIONS = ['number', 'fractions', 'algebra', 'geometry', 'trig', 'data', 'calculus'] as const;
export type Region = (typeof REGIONS)[number];
const FRACTIONS = new Set(['n4-part', 'n4-fcomp', 'n5-frac', 'n5-mixed', 'n5-compare', 'n5-fadd', 'n5-fmul', 'n5-fword', 'n5-mixedops', 'n6-dec', 'n6-decround', 'n6-ratio', 'n6-prop', 'n6-percent', 'w6-share', 'w7-interest', 'w8-compound']);
const TRIG = new Set(['g8-trig', 'g9-triangle', 'a10-radian', 'a10-trig', 'a10-ident', 'a10-formula', 'a10-triggraph', 'a10-triggeneral']);
const MODEL: Record<string, Region> = { 'w4-motion': 'number', 'a7-word': 'algebra' };
export function regionOf(l: Pick<Lesson, 'id' | 'branch'>): Region {
  if (FRACTIONS.has(l.id)) return 'fractions';
  if (TRIG.has(l.id)) return 'trig';
  return l.branch === 'model' ? MODEL[l.id] ?? 'fractions' : l.branch;
}

/* ---------- what a place on the map means ---------- */
export type NodeStatus = Status | 'notAssessed' | 'weakPrerequisite' | 'assigned' | 'insufficientContent';
export const NODE_STATUSES = ['notAssessed', 'notStarted', 'learning', 'needsPractice', 'practiced', 'proficient', 'mastered', 'reviewDue', 'weakPrerequisite', 'assigned', 'insufficientContent'] as const satisfies NodeStatus[];
export function openAssignments(data: Pick<StudentData, 'assignments' | 'assignmentProgress'>): Set<string> {
  const done = new Set(data.assignmentProgress.filter((p) => p.completedAt).map((p) => p.assignmentId));
  return new Set(data.assignments.filter((a) => a.status === 'active' && !done.has(a.id)).flatMap((a) => a.lessonIds));
}
/** One status per topic for both people. What needs action comes before what is merely in progress. */
export function nodeStatus(content: Content, progress: Progress, assigned: Set<string>, id: string): NodeStatus {
  const s = progress.states.get(id)!;
  if (s.base === 'needsPractice') return 'needsPractice';
  if (s.status === 'reviewDue') return 'reviewDue';
  if (assigned.has(id)) return 'assigned';
  if (s.base === 'mastered' || s.base === 'proficient') return s.base;
  if (s.base !== 'notStarted' && weakPrerequisites(content, progress.states, id).length) return 'weakPrerequisite';
  if (s.base === 'practiced') return s.insufficient ? 'insufficientContent' : 'practiced';
  if (s.base === 'learning') return 'learning';
  return s.diagnostic.total ? 'notStarted' : 'notAssessed';
}

/* ---------- the personal route ---------- */
export interface Station { lessonId: string; region: Region; place: 'behind' | 'here' | 'ahead'; day: string | null }
/** The day a topic first became practised, read from the recorded change of its state. */
export function firstReached(data: Pick<StudentData, 'events'>): Map<string, string> {
  const m = new Map<string, string>();
  for (const e of data.events) if (e.type === 'mastery-changed' && e.lessonId && ['practiced', 'proficient', 'mastered'].includes(String(e.data.to)) && !(m.get(e.lessonId)! <= e.day)) m.set(e.lessonId, e.day);
  return m;
}
export function journey(content: Content, data: StudentData, progress: Progress, plan: Pick<DayPlan, 'focus'>, today: string, ahead = 8): Station[] {
  const when = firstReached(data), at = (id: string, place: Station['place'], day: string | null = null): Station => ({ lessonId: id, region: regionOf(content.lesson.get(id)!), place, day });
  const behind = content.lessons.filter((l) => l.id !== plan.focus && reached(progress.states.get(l.id), 'practiced')).map((l) => at(l.id, 'behind', when.get(l.id) ?? progress.states.get(l.id)!.lastPracticed?.slice(0, 10) ?? null))
    .sort((a, b) => ((a.day ?? '') < (b.day ?? '') ? -1 : (a.day ?? '') > (b.day ?? '') ? 1 : content.order.get(a.lessonId)! - content.order.get(b.lessonId)!));
  const seen = new Set([...behind.map((s) => s.lessonId), ...(plan.focus ? [plan.focus] : [])]), next: Station[] = [];
  for (const d of previewDays(content, data, today, ahead * 3)) if (d.focus && !seen.has(d.focus) && next.length < ahead) { seen.add(d.focus); next.push(at(d.focus, 'ahead')); }
  return [...behind, ...(plan.focus ? [at(plan.focus, 'here')] : []), ...next];
}

export interface Milestone { region: Region; grade: number; done: number; total: number; left: string[] }
/** The nearest stage worth looking forward to: this region within the grade of the current topic. */
export function milestone(content: Content, progress: Progress, focus: string | null): Milestone | null {
  const l = focus ? content.lesson.get(focus) : null;
  if (!l) return null;
  const region = regionOf(l), all = content.lessons.filter((x) => x.grade === l.grade && regionOf(x) === region), left = all.filter((x) => !reached(progress.states.get(x.id), 'practiced')).map((x) => x.id);
  return { region, grade: l.grade, done: all.length - left.length, total: all.length, left };
}

/* ---------- connections of one topic ---------- */
export interface Links { before: string[][]; after: string[]; related: string[]; future: string[] }
/** Prerequisites by distance, direct dependents, topics that share a basis, and what the topic leads to further on. */
export function linksOf(content: Content, id: string, depth = 2): Links {
  const l = content.lesson.get(id)!, before: string[][] = [], seen = new Set([id]);
  let level = l.prerequisites;
  while (level.length && before.length < depth) { const row = [...new Set(level)].filter((p) => !seen.has(p)); if (!row.length) break; row.forEach((p) => seen.add(p)); before.push(row); level = row.flatMap((p) => content.lesson.get(p)!.prerequisites); }
  const after = content.dependents.get(id)!, near = new Set([...seen, ...after]);
  const related = [...new Set(l.prerequisites.flatMap((p) => content.dependents.get(p)!))].filter((x) => !near.has(x)).sort((a, b) => Math.abs(content.lesson.get(a)!.grade - l.grade) - Math.abs(content.lesson.get(b)!.grade - l.grade) || content.order.get(a)! - content.order.get(b)!).slice(0, 4);
  const far = new Set<string>(), queue = [...after];
  while (queue.length) for (const d of content.dependents.get(queue.shift()!)!) if (!near.has(d) && !far.has(d)) { far.add(d); queue.push(d); }
  const future = [...far].filter((x) => !related.includes(x)).sort((a, b) => content.dependents.get(b)!.length - content.dependents.get(a)!.length || content.order.get(a)! - content.order.get(b)!).slice(0, 5);
  return { before, after, related, future };
}
