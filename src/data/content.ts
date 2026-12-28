import type { Branch, GlossaryEntry, Lesson, Question } from '../domain/types.ts';
import updatesJson from './content-updates.json' with { type: 'json' };
import registryJson from './issue-registry.json' with { type: 'json' };
import { activeQuarantine, type ContentIssue, type ContentUpdates, type IssueRegistry } from './issues.ts';

export const REGISTRY = registryJson as IssueRegistry;
export const UPDATES = updatesJson as ContentUpdates;

export interface Manifest {
  version: string; locale: string; grades: number[]; branchLabels: Record<Branch, string>; curriculumStatus: string;
  lessonCount: number; workedExampleCount: number; authoredPracticeCount: number; variantCount: number;
  variantsByPool: Record<string, number>; lessonsWithMasteryPools: number; lessonCountByGrade: Record<string, number>;
}
export interface Content {
  manifest: Manifest; lessons: Lesson[]; glossary: GlossaryEntry[];
  lesson: Map<string, Lesson>; order: Map<string, number>; dependents: Map<string, string[]>;
  /** Every question ever supplied, including withdrawn ones, so that old answers can always be shown. */
  question: Map<string, Question>;
  /** Only questions that may be used now. Practice, checks, reviews, tests, the diagnostic and assignments all select from here. */
  questionsByLesson: Map<string, Question[]>;
  /** Lessons that may be confirmed by an independent check: the supplier's list, and lessons for which reviewed updates bring a full check. */
  checkable: Set<string>;
  quarantined: Map<string, ContentIssue>; registry: IssueRegistry; updates: ContentUpdates;
}

export function buildContent(manifest: Manifest, lessons: Lesson[], variants: Question[], glossary: GlossaryEntry[], registry = REGISTRY, updates = UPDATES): Content {
  const lesson = new Map(lessons.map((l) => [l.id, l]));
  const order = new Map(lessons.map((l, i) => [l.id, i]));
  const dependents = new Map<string, string[]>(lessons.map((l) => [l.id, []]));
  for (const l of lessons) for (const p of l.prerequisites) dependents.get(p)?.push(l.id);
  const quarantined = activeQuarantine(registry);
  const question = new Map<string, Question>();
  const questionsByLesson = new Map<string, Question[]>(lessons.map((l) => [l.id, []]));
  const push = (q: Question) => { question.set(q.id, q); if (!quarantined.has(q.id)) questionsByLesson.get(q.lessonId)?.push(q); };
  for (const l of lessons) for (const p of l.practice) push({ ...p, lessonId: l.id });
  for (const v of variants) push(v);
  for (const { id, lessonId, pool, question: text, answer, solution, hint, difficulty, answerMode, version } of updates.questions) push({ id, lessonId, pool, question: text, answer, solution, hint, difficulty, answerMode, version });
  const added = (id: string) => updates.questions.filter((u) => u.lessonId === id && u.pool === 'mastery' && !quarantined.has(u.id)).length;
  const checkable = new Set(lessons.filter((l) => l.masteryEvidenceAvailable || added(l.id) >= 6).map((l) => l.id));
  return { manifest, lessons, glossary, lesson, order, dependents, question, questionsByLesson, checkable, quarantined, registry, updates };
}

/** Structural checks from the master brief. Returns human-readable problems; an empty list means the bank is usable. */
export function validateContent(c: Content, variants: Question[]): string[] {
  const problems: string[] = [];
  const m = c.manifest;
  const expect = (label: string, got: unknown, want: unknown) => { if (JSON.stringify(got) !== JSON.stringify(want)) problems.push(`${label}: ${JSON.stringify(got)} != ${JSON.stringify(want)}`); };
  expect('lessonCount', c.lessons.length, m.lessonCount);
  expect('workedExampleCount', c.lessons.reduce((n, l) => n + l.workedExamples.length, 0), m.workedExampleCount);
  expect('authoredPracticeCount', c.lessons.reduce((n, l) => n + l.practice.length, 0), m.authoredPracticeCount);
  expect('variantCount', variants.length, m.variantCount);
  expect('lessonsWithMasteryPools', c.lessons.filter((l) => l.masteryEvidenceAvailable).length, m.lessonsWithMasteryPools);
  for (const [pool, n] of Object.entries(m.variantsByPool)) expect(`pool ${pool}`, variants.filter((v) => v.pool === pool).length, n);
  for (const [grade, n] of Object.entries(m.lessonCountByGrade)) expect(`grade ${grade}`, c.lessons.filter((l) => String(l.grade) === grade).length, n);
  if (c.lesson.size !== c.lessons.length) problems.push('duplicate lesson id');
  const ids = [...c.lessons.flatMap((l) => l.practice.map((p) => p.id)), ...variants.map((v) => v.id)];
  if (new Set(ids).size !== ids.length) problems.push('duplicate question id');
  for (const l of c.lessons) {
    if (!m.grades.includes(l.grade)) problems.push(`${l.id}: grade ${l.grade}`);
    if (!(l.branch in m.branchLabels)) problems.push(`${l.id}: branch ${l.branch}`);
    for (const p of l.prerequisites) if (!c.lesson.has(p)) problems.push(`${l.id}: missing prerequisite ${p}`);
    if (variants.filter((v) => v.lessonId === l.id).length !== l.variantCount) problems.push(`${l.id}: variantCount`);
  }
  for (const v of variants) if (!c.lesson.has(v.lessonId)) problems.push(`${v.id}: unknown lesson`);
  for (const q of c.question.values()) {
    if (!['practice', 'mastery', 'review', 'diagnostic'].includes(q.pool)) problems.push(`${q.id}: pool ${q.pool}`);
    if (!['rational', 'reviewable'].includes(q.answerMode)) problems.push(`${q.id}: mode ${q.answerMode}`);
  }
  for (const g of c.glossary) if (!c.lesson.has(g.lessonId)) problems.push(`glossary ${g.term}: ${g.lessonId}`);
  for (const i of c.registry.issues) for (const id of i.questionIds) if (c.question.get(id)?.lessonId !== i.lessonId) problems.push(`${i.id}: ${id} is not a question of ${i.lessonId}`);
  for (const u of c.updates.questions) {
    if (!c.lesson.has(u.lessonId) || ids.includes(u.id)) problems.push(`${u.id}: a content update needs a known lesson and a new id`);
    if (u.replaces && !c.quarantined.has(u.replaces)) problems.push(`${u.id}: replaces ${u.replaces}, which is not withdrawn`);
  }
  const state = new Map<string, 1 | 2>();
  const visit = (id: string): boolean => {
    if (state.get(id) === 2) return false;
    if (state.get(id) === 1) return true;
    state.set(id, 1);
    const cyclic = (c.lesson.get(id)?.prerequisites ?? []).some(visit);
    state.set(id, 2);
    return cyclic;
  };
  for (const l of c.lessons) if (visit(l.id)) problems.push(`${l.id}: prerequisite cycle`);
  return problems;
}

let loading: Promise<Content> | null = null;
/** Loaded once as separate chunks so the first paint does not wait for the question bank. */
export function loadContent(): Promise<Content> {
  loading ??= Promise.all([
    import('../../content/manifest.json'), import('../../content/curriculum.json'), import('../../content/variants.json'), import('../../content/glossary.json'),
  ]).then(([m, l, v, g]) => {
    const content = buildContent(m.default as unknown as Manifest, l.default as unknown as Lesson[], v.default as unknown as Question[], g.default as GlossaryEntry[]);
    const problems = validateContent(content, v.default as unknown as Question[]);
    if (problems.length) throw new Error(`content validation failed: ${problems.slice(0, 3).join('; ')}`);
    return content;
  });
  return loading;
}
