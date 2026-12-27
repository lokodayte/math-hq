import { describe, expect, it } from 'vitest';
import { groupWeaknesses, interventions, mistakeViews, periodStats, presence, toCsv, weeklyBriefing } from '../domain/analytics.ts';
import { deriveProgress } from '../domain/mastery.ts';
import { classify, MODELED_LESSONS, questionParams } from '../domain/misconceptions.ts';
import { toText, rational } from '../domain/rational.ts';
import type { Attempt, Question } from '../domain/types.ts';
import { addDays, attempt, content, emptyData, event, pool, proficient, variants } from './helpers.ts';

const D = '2027-01-11';
const wrong = (q: Question, answer: string, day = D, over: Partial<Attempt> = {}) => attempt(q, day, { answer, correctness: 'incorrect', ...over });
const p = (q: Question) => questionParams(q.lessonId, q.question)!;

describe('misconception engine', () => {
  it('reads parameters for every modelled question', () => { for (const q of variants) if (MODELED_LESSONS.includes(q.lessonId)) expect(p(q), q.id).not.toBeNull(); });
  it('recognises errors that the numbers support', () => {
    const add = pool('n5-fadd', 'practice').find((q) => q.question.includes(' + ') && q.answerMode === 'rational')!;
    const { a, b, c, d } = p(add) as { a: number; b: number; c: number; d: number };
    expect(classify(wrong(add, toText(rational(a + c, b + d))))[0]).toMatchObject({ category: 'fraction', pattern: 'added-tops-and-bottoms' });
    const area = pool('g8-area', 'practice').find((q) => q.answerMode === 'rational')!, x = p(area);
    expect(classify(wrong(area, String(x.a! * x.h!)))[0]).toMatchObject({ category: 'formula', pattern: 'forgot-half', confidence: 'high' });
    const signed = pool('n6-signed', 'practice').find((q) => q.answerMode === 'rational')!, y = p(signed);
    expect(classify(wrong(signed, String(-(y.a! + y.b!))))[0]!.category).toBe('sign');
  });
  it('does not invent a cause for an unexplained answer', () => {
    expect(classify(wrong(pool('n4-mul', 'mastery')[0]!, '123456789'))).toEqual([{ category: 'insufficient-evidence', confidence: 'low', pattern: 'no-known-pattern' }]);
    expect(classify(attempt(pool('n4-mul', 'mastery')[0]!, D))).toEqual([]);
  });
  it('raises confidence on repetition and lets the mentor override', () => {
    const qs = pool('g8-area', 'mastery').slice(0, 3);
    const data = { ...emptyData(), attempts: qs.map((q) => wrong(q, String(p(q).a! * p(q).h!))) };
    const progress = deriveProgress(content, data.attempts, [], D);
    expect(groupWeaknesses(content, data, progress)[0]).toMatchObject({ category: 'formula', repeated: true, confidence: 'high' });
    data.misconceptionReviews.push({ id: 'r', attemptId: data.attempts[0]!.id, lessonId: 'g8-area', category: 'geometry', verdict: 'corrected', note: 'n', createdAt: 'z' });
    expect(mistakeViews(data).find((m) => m.attempt.id === data.attempts[0]!.id)).toMatchObject({ category: 'geometry', confidence: 'confirmed', reviewed: true });
  });
});

describe('reports', () => {
  it('separates independent from assisted work and keeps denominators', () => {
    const qs = pool('n4-mul', 'practice');
    const data = { ...emptyData(), attempts: [attempt(qs[0]!, D), wrong(qs[1]!, '1'), attempt(qs[2]!, D, { hintsUsed: 1 }), attempt(qs[3]!, D, { solutionShown: true }), attempt(qs[4]!, D, { correctness: 'self-reviewed' })] };
    expect(periodStats(data, D, D)).toMatchObject({ independent: { n: 1, of: 2 }, assisted: { n: 2, of: 2 }, afterSolution: 1, attempts: 5 });
    expect(periodStats(emptyData(), D, D).independent.value).toBeNull();
  });
  it('writes a briefing only from real evidence', () => {
    expect(weeklyBriefing(content, emptyData(), D, addDays(D, 6))).toMatchObject({ enoughData: false, recommendations: [], achievements: [] });
    const qs = pool('n4-order', 'mastery').slice(0, 4);
    const data = { ...emptyData(), attempts: [...proficient('n4-mul', D), ...qs.map((q) => wrong(q, String((p(q).a! + p(q).b!) * p(q).c!), addDays(D, 1))), ...pool('n4-place', 'practice').slice(0, 5).map((q) => attempt(q, D))] };
    const b = weeklyBriefing(content, data, D, addDays(D, 6));
    expect(b.mastered).toEqual(['n4-mul']);
    expect(b.recurring[0]).toMatchObject({ lessonId: 'n4-order', category: 'wrong-operation' });
    expect(b.recommendations).toHaveLength(3);
  });
  it('escapes spreadsheet formulas', () => expect(toCsv([['=1+1', 'a,b', 5, null]])).toBe('\uFEFF\'=1+1,"a,b",5,'));
});

describe('interventions and presence', () => {
  it('flags repeated failures, prerequisite gaps and absence, and stays quiet otherwise', () => {
    const fail = (id: string) => pool(id, 'mastery').slice(0, 3).map((q) => wrong(q, '99999'));
    const run = (attempts: Attempt[], day = D) => { const d = { ...emptyData(), attempts }; return interventions(content, d, deriveProgress(content, attempts, [], day), day); };
    expect(run([])).toEqual([]);
    expect(run(fail('n4-mul'))[0]).toMatchObject({ kind: 'repeated-failures', lessonId: 'n4-mul' });
    expect(run([...fail('n4-add'), ...fail('n4-mul')])).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'prerequisite-gap', lessonId: 'n4-mul', prerequisites: ['n4-add'] })]));
    expect(run(proficient('n4-mul', D), addDays(D, 10)).map((i) => i.kind)).toContain('absence');
  });
  it('never reports a stale signal as studying', () => {
    const data = emptyData();
    const session = { id: 's', startedAt: `${D}T08:00:00Z`, lastActiveAt: `${D}T08:10:00Z`, endedAt: null, day: D, activeMs: 1, state: 'active' as const, lessonId: null };
    data.sessions = [session];
    expect(presence(data, new Date(`${D}T08:11:00Z`)).state).toBe('studying');
    expect(presence(data, new Date(`${D}T08:15:00Z`)).state).toBe('recent');
    expect(presence(data, new Date(`${D}T09:15:00Z`)).state).toBe('offline');
    data.sessions = [{ ...session, state: 'paused' }];
    expect(presence(data, new Date(`${D}T08:15:00Z`)).state).toBe('paused');
    data.sessions = []; data.events = [event('lesson-opened', D)];
    expect(presence(data, new Date(`${D}T08:00:30Z`)).state).toBe('recent');
  });
});
