import { describe, expect, it } from 'vitest';
import { deriveProgress, reached, satisfied } from '../domain/mastery.ts';
import { assignmentWarnings, buildDayPlan, previewDays } from '../domain/planner.ts';
import { checkQueue, nextDiagnostic, planAssignment, planExam, reviewQueue, type DiagnosticState } from '../domain/selection.ts';
import { dayOf, diffDays, isValidDay, weekday } from '../domain/dates.ts';
import type { Assignment, StudentData } from '../domain/types.ts';
import { addDays, attempt, content, emptyData, event, pool, proficient } from './helpers.ts';

const D = '2027-01-11'; // Monday
const L = 'n4-part';
const state = (data: StudentData, day: string, id = L) => deriveProgress(content, data.attempts, data.events, day).states.get(id)!;
const withAttempts = (...attempts: StudentData['attempts']) => ({ ...emptyData(), attempts });

describe('dates', () => {
  it('uses the learner’s calendar, not UTC', () => {
    expect(dayOf('2027-01-10T20:30:00Z', 'Asia/Yerevan')).toBe('2027-01-11');
    expect(dayOf('2027-01-10T19:59:59Z', 'Asia/Yerevan')).toBe('2027-01-10');
    expect(dayOf('2027-01-11T03:00:00Z', 'America/Los_Angeles')).toBe('2027-01-10');
    expect(weekday(D)).toBe(0);
    expect(diffDays('2027-02-27', '2027-03-02')).toBe(3);
    expect(isValidDay('2027-02-30')).toBe(false);
  });
});

describe('mastery evidence', () => {
  it('never confirms a lesson the supplier marked as having no check, even when it has six check questions', () => {
    const marked = content.lessons.filter((l) => !l.masteryEvidenceAvailable); expect(marked).toHaveLength(45); expect(content.checkable.size).toBe(91);
    for (const l of marked) {
      const s = state(withAttempts(...content.questionsByLesson.get(l.id)!.map((q) => attempt(q, D))), D, l.id);
      expect([s.proficientDay, s.checkOpen, s.shortage], l.id).toEqual([null, false, 'never-enough']); expect(['practiced', 'learning', 'reviewDue']).toContain(s.status);
    }
  });
  it('goes practice → independent check → delayed review', () => {
    const data = withAttempts(...pool(L, 'practice').slice(0, 5).map((q) => attempt(q, D)));
    expect(state(data, D).status).toBe('practiced');
    data.attempts.push(...pool(L, 'mastery').slice(0, 5).map((q) => attempt(q, D)));
    expect(state(data, D).base).toBe('practiced');
    data.attempts.push(attempt(pool(L, 'mastery')[5]!, D));
    expect(state(data, D)).toMatchObject({ base: 'proficient', status: 'proficient', nextReview: addDays(D, 1), reviewKind: 'retention' });
    expect(state(data, addDays(D, 1)).status).toBe('reviewDue');
    // The same evening does not count as delayed retention.
    const same = { ...data, attempts: [...data.attempts, ...pool(L, 'review').slice(0, 3).map((q) => attempt(q, D, { contextId: 'r0' }))] };
    expect(state(same, D).base).toBe('proficient');
    const next = addDays(D, 1);
    data.attempts.push(...pool(L, 'review').slice(0, 3).map((q) => attempt(q, next, { contextId: 'r1' })));
    expect(state(data, next)).toMatchObject({ base: 'mastered', status: 'mastered', stage: 1, nextReview: addDays(next, 3) });
  });
  it('moves a failed review to an earlier interval and asks for practice', () => {
    const data = withAttempts(...proficient(L, D), ...pool(L, 'review').slice(0, 3).map((q, i) => attempt(q, addDays(D, 1), { contextId: 'r1', ...(i === 1 ? { correctness: 'incorrect' as const, answer: '0' } : {}) })));
    expect(state(data, addDays(D, 1))).toMatchObject({ base: 'needsPractice', stage: 0, retention: { passed: 0 } });
    data.attempts.push(...pool(L, 'practice').slice(5, 8).map((q) => attempt(q, addDays(D, 2))));
    expect(state(data, addDays(D, 2)).base).toBe('proficient');
  });
  it('does not accept hints, revealed solutions, retries or repeats as independent', () => {
    const m = pool(L, 'mastery');
    const base = m.slice(0, 5).map((q) => attempt(q, D));
    for (const over of [{ hintsUsed: 1 }, { solutionShown: true }, { attemptNumber: 2 }]) expect(state(withAttempts(...base, attempt(m[5]!, D, over)), D).independent.total).toBe(5);
    expect(state(withAttempts(...base, attempt(m[0]!, D)), D).independent.total).toBe(5);
    // Same prompt under another ID is still a repeat.
    expect(state(withAttempts(...base, attempt({ ...m[0]!, id: 'other' }, D)), D).independent.total).toBe(5);
    // Reading the solution without answering also spoils the question.
    const data = withAttempts(...base);
    data.events.push({ ...event('solution-viewed', D, L), questionId: m[5]!.id });
    data.attempts.push(attempt(m[5]!, D));
    expect(state(data, D).independent.total).toBe(5);
  });
  it('requires six of six in a six-question pool', () => {
    const data = withAttempts(...pool(L, 'mastery').map((q, i) => attempt(q, D, i === 0 ? { correctness: 'incorrect', answer: '0' } : {})));
    expect(state(data, D)).toMatchObject({ base: 'needsPractice', checkFailed: true, proficientDay: null });
  });
  it('keeps units without a mastery pool at practiced and says so', () => {
    const data = withAttempts(...pool('g4-angle', 'practice').map((q) => attempt(q, D)));
    expect(state(data, D, 'g4-angle')).toMatchObject({ base: 'practiced', insufficient: true, proficientDay: null });
  });
  it('isolates the diagnostic from mastery', () => {
    const s = state(withAttempts(...pool(L, 'diagnostic').map((q) => attempt(q, D))), D);
    expect(s).toMatchObject({ base: 'notStarted', diagnostic: { total: 4, correct: 4 }, independent: { total: 0 } });
  });
  it('continues delayed reviews with unused diagnostic questions, then offers refresh that is not new evidence', () => {
    let day = addDays(D, 1);
    const data = withAttempts(...proficient(L, D)), review = (qs: ReturnType<typeof pool>, id: string) => data.attempts.push(...qs.map((q) => attempt(q, day, { context: 'review', contextId: id })));
    review(pool(L, 'review').slice(0, 3), 'r1');
    day = addDays(day, 3);
    review(pool(L, 'review').slice(3, 6), 'r2');
    expect(state(data, day)).toMatchObject({ stage: 2, reviewKind: 'retention', level: 'retained', nextReview: addDays(day, 7) });
    const queue = (d: StudentData) => { const p = deriveProgress(content, d.attempts, d.events, day); return reviewQueue(content, p.evidence, p.attempts, p.states.get(L)!); };
    expect(queue(data).map((q) => q.pool)).toEqual(['diagnostic', 'diagnostic', 'diagnostic']);
    day = addDays(day, 7);
    review(pool(L, 'diagnostic').slice(0, 3), 'r3');
    const s = state(data, day);
    expect(s).toMatchObject({ stage: 3, reviewKind: 'refresh', retention: { passed: 3, total: 9 }, diagnostic: { total: 0 } });
    expect(queue(data).every((q) => q.pool === 'practice')).toBe(true);
    data.attempts.push(...pool(L, 'practice').slice(0, 3).map((q) => attempt(q, s.nextReview!, { context: 'refresh', contextId: 'f1' })));
    expect(state(data, s.nextReview!)).toMatchObject({ stage: 3, retention: { passed: 3 }, nextReview: addDays(s.nextReview!, 14) });
  });
  it('shortens the interval by one step after a slip and restarts it after forgetting most of the set', () => {
    const at = (misses: number) => {
      const data = withAttempts(...proficient(L, D)), d2 = addDays(D, 4);
      data.attempts.push(...pool(L, 'review').slice(0, 3).map((q) => attempt(q, addDays(D, 1), { contextId: 'r1' })), ...pool(L, 'review').slice(3, 6).map((q) => attempt(q, d2, { contextId: 'r2' })));
      const d3 = addDays(D, 11);
      data.attempts.push(...pool(L, 'diagnostic').slice(0, 3).map((q, i) => attempt(q, d3, { context: 'review', contextId: 'r3', ...(i < misses ? { correctness: 'incorrect' as const, answer: '0' } : {}) })));
      return { s: state(data, d3), d3 };
    };
    const slip = at(1), lost = at(2);
    expect(slip.s).toMatchObject({ stage: 1, nextReview: addDays(slip.d3, 3), reviewFailed: true });
    expect(lost.s).toMatchObject({ stage: 0, nextReview: addDays(lost.d3, 1), reviewFailed: true });
    // Forgetting never erases what was already proved.
    expect(slip.s.proficientDay).toBe(D);
    expect(slip.s.retention.passed).toBe(2);
  });
});

describe('after a check that did not succeed', () => {
  const failed = (misses = 1) => withAttempts(...pool(L, 'practice').slice(0, 5).map((q) => attempt(q, D)), ...pool(L, 'mastery').map((q, i) => attempt(q, D, { contextId: 'c1', ...(i < misses ? { correctness: 'incorrect' as const, answer: '0' } : {}) })));
  const recover = (data: StudentData, day: string) => data.attempts.push(...pool(L, 'practice').slice(5, 8).map((q) => attempt(q, day)));
  const queue = (data: StudentData, day: string) => { const p = deriveProgress(content, data.attempts, data.events, day); return checkQueue(content, p.evidence, p.states.get(L)!); };
  it('asks for practice and a later day before the next check', () => {
    const data = failed(), next = addDays(D, 1);
    expect(state(data, D)).toMatchObject({ base: 'needsPractice', checkOpen: false, insufficient: false, checkOpensOn: next });
    expect(state(data, next).checkOpen).toBe(false);
    recover(data, D);
    expect(state(data, D)).toMatchObject({ base: 'practiced', checkOpen: false });
    expect(state(data, next)).toMatchObject({ base: 'practiced', checkOpen: true, checkNeeds: 4, level: 'provisional' });
    expect(buildDayPlan(content, { ...data, settings: { ...data.settings, startLesson: L } }, next).tasks.some((t) => t.kind === 'check' && t.lessonId === L)).toBe(true);
  });
  it('can be passed later with fresh questions at the same standard, so nobody is stuck', () => {
    const data = failed(), next = addDays(D, 1);
    recover(data, D);
    const qs = queue(data, next);
    expect(qs).toHaveLength(4);
    expect(qs.every((q) => q.pool === 'review')).toBe(true);
    data.attempts.push(...qs.map((q) => attempt(q, next, { context: 'check', contextId: 'c2' })));
    // 9 of 10 fresh, unaided answers: the 90% rule itself is met.
    expect(state(data, next)).toMatchObject({ base: 'proficient', proficientDay: next, level: 'independent', independent: { total: 10, correct: 9 }, retention: { total: 0 } });
    expect(state(data, next).provedBy).toHaveLength(10);
  });
  it('needs a complete fresh round after several misses', () => {
    const data = failed(3), next = addDays(D, 1);
    recover(data, D);
    const qs = queue(data, next);
    expect(qs).toHaveLength(6);
    data.attempts.push(...qs.slice(0, 5).map((q) => attempt(q, next, { context: 'check', contextId: 'c2' })));
    expect(state(data, next).proficientDay).toBeNull();
    data.attempts.push(attempt(qs[5]!, next, { context: 'check', contextId: 'c2' }));
    expect(state(data, next)).toMatchObject({ proficientDay: next, checkRound: 2 });
    expect(state(data, next).provedBy).toHaveLength(6);
  });
  it('says honestly that fresh questions are used up, keeps the plan moving and never counts repeats', () => {
    const data = failed(3), next = addDays(D, 1);
    recover(data, D);
    data.attempts.push(...queue(data, next).map((q, i) => attempt(q, next, { context: 'check', contextId: 'c2', ...(i === 0 ? { correctness: 'incorrect' as const, answer: '0' } : {}) })));
    const later = addDays(next, 1);
    data.attempts.push(...pool(L, 'practice').slice(0, 3).map((q) => attempt(q, later)));
    expect(state(data, later)).toMatchObject({ base: 'practiced', insufficient: true, shortage: 'used-up', checkOpen: false });
    expect(queue(data, later)).toEqual([]);
    data.attempts.push(...pool(L, 'mastery').map((q) => attempt(q, later, { context: 'check', contextId: 'c3' })));
    expect(state(data, later).proficientDay).toBeNull();
    const isOk = satisfied(content, deriveProgress(content, data.attempts, data.events, later).states);
    expect(isOk(L)).toBe(true);
    expect(buildDayPlan(content, data, addDays(later, 1)).focus).not.toBe(L);
  });
});

describe('evidence levels', () => {
  it('gives a lesson without check questions a labelled estimate, never proficiency', () => {
    const solo = withAttempts(...pool('g4-angle', 'practice').map((q) => attempt(q, D))), helped = withAttempts(...pool('g4-angle', 'practice').map((q) => attempt(q, D, { hintsUsed: 1 })));
    expect(state(solo, D, 'g4-angle')).toMatchObject({ level: 'provisional', shortage: 'never-enough', proficientDay: null });
    expect(state(helped, D, 'g4-angle')).toMatchObject({ level: 'practiced', provisional: false });
  });
  it('climbs from nothing to delayed retention', () => {
    const levels: string[] = [], data = emptyData(), note = (d: string) => levels.push(state(data, d).level);
    note(D); data.events.push(event('lesson-opened', D, L)); note(D);
    data.attempts.push(...pool(L, 'practice').slice(0, 5).map((q) => attempt(q, D))); note(D);
    data.attempts.push(...pool(L, 'mastery').map((q) => attempt(q, D))); note(D);
    data.attempts.push(...pool(L, 'review').slice(0, 3).map((q) => attempt(q, addDays(D, 1), { contextId: 'r1' }))); note(addDays(D, 1));
    data.attempts.push(...pool(L, 'review').slice(3, 6).map((q) => attempt(q, addDays(D, 4), { contextId: 'r2' }))); note(addDays(D, 4));
    expect(levels).toEqual(['none', 'learning', 'practiced', 'independent', 'confirmed', 'retained']);
  });
});

describe('daily plan', () => {
  it('starts a new learner at the first foundation without invented progress', () => {
    const plan = buildDayPlan(content, emptyData(), D);
    expect(plan.focus).toBe('n4-place');
    expect(plan.tasks.map((t) => t.kind)).toEqual(['explain', 'practice', 'check']);
    expect(plan.tasks.reduce((n, t) => n + t.minutes, 0)).toBeLessThanOrEqual(30);
  });
  it('keeps the same tasks all day and only marks them done', () => {
    const data = emptyData();
    const before = buildDayPlan(content, data, D);
    data.events.push(event('lesson-opened', D, 'n4-place'), event('lesson-completed', D, 'n4-place'));
    data.attempts.push(...proficient('n4-place', D));
    const after = buildDayPlan(content, data, D);
    expect(after.tasks.map((t) => t.id)).toEqual(before.tasks.map((t) => t.id));
    expect(after.done).toBe(true);
    expect(buildDayPlan(content, data, addDays(D, 1)).focus).toBe('n4-add');
  });
  it('never turns missed days into a backlog', () => {
    const data = withAttempts(...['n4-place', 'n4-add', 'n4-mul', 'n4-div', 'n4-round', 'g4-line', 'd4-data'].flatMap((id) => proficient(id, D)));
    for (const minutes of [15, 30, 60]) {
      data.settings = { ...data.settings, dailyMinutes: minutes };
      const plan = buildDayPlan(content, data, addDays(D, 60));
      expect(plan.tasks.reduce((n, t) => n + t.minutes, 0)).toBeLessThanOrEqual(minutes);
      expect(plan.tasks.filter((t) => t.kind === 'review').length).toBeLessThanOrEqual(Math.max(1, Math.floor(minutes / 15)));
      expect(plan.deferredReviews).toBeGreaterThan(0);
    }
  });
  it('explains a return after a break, a shorter day and a step back to the basis', () => {
    const data = withAttempts(...proficient('n4-place', D));
    expect(buildDayPlan(content, data, addDays(D, 6)).notes).toContainEqual({ kind: 'welcome-back', days: 5 });
    expect(buildDayPlan(content, data, addDays(D, 1)).notes).toEqual([]);
    const short = buildDayPlan(content, { ...data, settings: { ...data.settings, dailyMinutes: 60, shortDay: addDays(D, 1) } }, addDays(D, 1));
    expect(short).toMatchObject({ budget: 15 });
    expect(short.tasks.reduce((n, t) => n + t.minutes, 0)).toBeLessThanOrEqual(15);
    const hard = withAttempts(...pool('a7-eq', 'practice').slice(0, 4).map((q) => attempt(q, D, { correctness: 'incorrect', answer: '0' })));
    const plan = buildDayPlan(content, hard, addDays(D, 1));
    expect(plan.tasks[0]).toMatchObject({ purpose: 'weak-prerequisite', towards: 'a7-eq' });
    expect(plan.notes[0]).toMatchObject({ kind: 'prerequisite-first', towards: 'a7-eq' });
  });
  it('uses a long day for the next topic as well, inside the chosen time', () => {
    for (const minutes of [15, 30, 45, 60, 90]) {
      const data = emptyData();
      data.settings = { ...data.settings, dailyMinutes: minutes };
      const plan = buildDayPlan(content, data, D), topics = new Set(plan.tasks.map((t) => t.lessonId));
      expect(plan.tasks.reduce((n, t) => n + t.minutes, 0)).toBeLessThanOrEqual(minutes);
      expect(topics.size, String(minutes)).toBe(minutes >= 60 ? 2 : 1);
      expect(new Set(plan.tasks.map((t) => t.id)).size).toBe(plan.tasks.length);
    }
  });
  it('honours rest days, a chosen start, and school work only with its prerequisites', () => {
    const data = emptyData();
    expect(buildDayPlan(content, { ...data, settings: { ...data.settings, restWeekdays: [0] } }, D)).toMatchObject({ rest: true, tasks: [] });
    expect(buildDayPlan(content, { ...data, settings: { ...data.settings, startLesson: 'a7-eq' } }, D).focus).toBe('a7-eq');
    const school = buildDayPlan(content, { ...data, settings: { ...data.settings, goal: 'school', schoolTopic: 'a7-eq' } }, D);
    expect(school.tasks.every((t) => t.lessonId !== 'a7-eq')).toBe(true);
    expect(school.tasks[0]).toMatchObject({ purpose: 'weak-prerequisite', towards: 'a7-eq' });
  });
  const assignment = (over: Partial<Assignment> = {}): Assignment => ({ id: 'as1', studentId: 'u', mentorId: 'm', type: 'practice', lessonIds: [L], questionIds: pool(L, 'practice').slice(0, 4).map((q) => q.id), difficulty: 'any', estimatedMinutes: 10, dueOn: addDays(D, 2), priority: 'normal', instructions: '', status: 'active', feedback: '', requireReasoning: false, createdAt: `${D}T05:00:00Z`, updatedAt: `${D}T05:00:00Z`, ...over });
  it('merges mentor assignments into the same bounded queue', () => {
    const data = { ...emptyData(), assignments: [assignment(), assignment({ id: 'as2', priority: 'high', estimatedMinutes: 90 }), assignment({ id: 'as3', status: 'cancelled' })] };
    const plan = buildDayPlan(content, data, D);
    expect(plan.tasks[0]).toMatchObject({ kind: 'assignment', assignmentId: 'as2' });
    expect(plan.tasks.some((t) => t.assignmentId === 'as3')).toBe(false);
    expect(plan.tasks.reduce((n, t) => n + t.minutes, 0)).toBeLessThanOrEqual(30);
    data.assignmentProgress.push({ assignmentId: 'as2', completed: 4, total: 4, startedAt: '', completedAt: `${D}T09:00:00Z`, updatedAt: '' });
    data.events.push(event('session-started', D));
    expect(buildDayPlan(content, data, D).tasks.find((t) => t.assignmentId === 'as2')?.done).toBe(true);
    expect(buildDayPlan(content, data, addDays(D, 1)).tasks.some((t) => t.assignmentId === 'as2')).toBe(false);
  });
  it('warns about overload and missing foundations', () => {
    const w = assignmentWarnings(content, emptyData(), { lessonIds: ['a7-eq'], estimatedMinutes: 200, dueOn: addDays(D, 1) }, D);
    expect(w.map((x) => x.kind)).toEqual(['time', 'prerequisite']);
    expect(w[0]).toMatchObject({ needed: 200, available: 60 });
  });
  it('applies the newest mentor plan and previews provisional days', () => {
    const data = emptyData();
    data.plan = { id: 'p', createdAt: `${D}T00:00:00Z`, authorId: 'm', reason: '', dailyMinutes: 45, studyWeekdays: [0, 1, 2, 3, 4], restDates: [], weeklyLessons: null, weeklyMinutes: null, targetGrade: null, targetTopics: ['n5-gcd'], schoolTopic: null, exams: [], priorities: [] };
    const plan = buildDayPlan(content, data, D);
    expect(plan).toMatchObject({ budget: 45, towards: 'n5-gcd' });
    const preview = previewDays(content, data, D, 7);
    expect(preview).toHaveLength(7);
    expect(preview.filter((p) => p.rest)).toHaveLength(2);
    expect(new Set(preview.filter((p) => p.focus).map((p) => p.focus)).size).toBe(5);
  });
});

describe('question selection', () => {
  it('builds exams from unseen mastery questions and reports shortages', () => {
    const ev = deriveProgress(content, pool(L, 'mastery').slice(0, 4).map((q) => attempt(q, D)), [], D).evidence;
    const exam = planExam(content, ev, [L, 'g4-angle'], 10, 's');
    expect(exam.questions).toHaveLength(2);
    expect(exam.questions.every((q) => q.pool === 'mastery')).toBe(true);
    expect(exam).toMatchObject({ available: 2, uncovered: ['g4-angle'] });
  });
  it('never invents questions for an assignment', () => {
    const p = deriveProgress(content, [], [], D);
    const draft = { type: 'assessment' as const, lessonIds: ['g4-angle'], difficulty: 'any' as const, count: 6, includeOpen: false, previousMistakes: false };
    expect(planAssignment(content, p.evidence, p.states, [], draft, 's')).toMatchObject({ questions: [], shortage: 6, empty: ['g4-angle'] });
    expect(planAssignment(content, p.evidence, p.states, [], { ...draft, includeOpen: true }, 's').questions).toHaveLength(3);
  });
  it('probes prerequisites after a miss and stays within the diagnostic pool', () => {
    const ev = deriveProgress(content, [], [], D).evidence;
    const st: DiagnosticState = { asked: [] };
    const branches = new Set<string>();
    for (let i = 0; i < 20; i++) {
      const q = nextDiagnostic(content, ev, st, 7)!;
      expect(q.pool).toBe('diagnostic');
      expect(st.asked.some((a) => a.lessonId === q.lessonId)).toBe(false);
      branches.add(content.lesson.get(q.lessonId)!.branch);
      st.asked.push({ questionId: q.id, lessonId: q.lessonId, correct: i % 3 !== 0 });
    }
    expect(branches.size).toBeGreaterThanOrEqual(4);
    const miss = nextDiagnostic(content, ev, { asked: [{ questionId: 'x', lessonId: 'a7-eq', correct: false }] }, 7)!;
    expect(content.lesson.get('a7-eq')!.prerequisites).toContain(miss.lessonId);
  });
  it('treats a diagnostic pass as a routing hint, not mastery', () => {
    const data = withAttempts(...['n6-eq', 'a7-expr'].flatMap((id) => pool(id, 'diagnostic').slice(0, 1).map((q) => attempt(q, D))));
    const plan = buildDayPlan(content, data, addDays(D, 1));
    expect(content.lesson.get(plan.focus!)!.grade).toBeGreaterThanOrEqual(4);
    expect(plan.focus).not.toBe('n4-place');
    expect(reached(state(data, D, 'n6-eq'), 'practiced')).toBe(false);
  });
});
