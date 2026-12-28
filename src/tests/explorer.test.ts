import { describe, expect, it } from 'vitest';
import { achievements, daySummary } from '../domain/achievements.ts';
import { assistSteps, partialSolution, relatedExample, solutionSteps } from '../domain/assist.ts';
import { normalizePrompt } from '../domain/checker.ts';
import { add, canShare, clearAll, eraseAt, history, PAD, readDrawing, redo, thin, touches, undo, type Item } from '../domain/drawing.ts';
import { journey, linksOf, milestone, nodeStatus, regionOf, REGIONS } from '../domain/expedition.ts';
import { answerFormat, FORMATS } from '../domain/format.ts';
import { deriveProgress } from '../domain/mastery.ts';
import { buildDayPlan } from '../domain/planner.ts';
import { freshEquivalent } from '../domain/selection.ts';
import hy from '../i18n/hy.json';
import type { StudentData } from '../domain/types.ts';
import { addDays, attempt, content, emptyData, event, pool, proficient, variants } from './helpers.ts';

const D = '2027-01-11', L = 'n4-part', all = [...content.question.values()];
const progressOf = (d: StudentData, day: string) => deriveProgress(content, d.attempts, d.events, day);

describe('step-by-step help', () => {
  it('splits a supplied solution without changing a character', () => { for (const q of all) expect(solutionSteps(q.solution).join('').replace(/\s/g, '')).toBe(q.solution.replace(/\s/g, '')); });
  it('shows only a real beginning of the supplied solution, never the whole of it', () => {
    let shown = 0;
    for (const q of all) { const p = partialSolution(q); if (!p) continue; shown++; expect(q.solution.replace(/\s/g, ''), q.id).toContain(p.replace(/\s/g, '')); expect(p.replace(/\s/g, '').length).toBeLessThan(q.solution.replace(/\s/g, '').length); }
    expect(shown).toBeGreaterThan(300);
  });
  it('never shows the learner’s own question as the solved example', () => { for (const q of all) { const x = relatedExample(content, q); if (x) expect(normalizePrompt(x.question)).not.toBe(normalizePrompt(q.question)); } });
  it('offers a kind of help only when its material exists', () => { for (const q of all) { const s = assistSteps(content, q); expect(s.includes('hint')).toBe(!!q.hint.trim()); expect(s.includes('partial')).toBe(!!partialSolution(q)); } });
  it('finds another problem of the same topic and never the same or a withdrawn one', () => {
    const q = pool('n5-fadd', 'practice')[0]!, e = progressOf(emptyData(), D).evidence, x = freshEquivalent(content, e, q, new Set([q.id]))!;
    expect(x.lessonId).toBe(q.lessonId); expect(x.id).not.toBe(q.id); expect(content.quarantined.has(x.id)).toBe(false); expect(freshEquivalent(content, e, q, new Set(all.map((k) => k.id)))).toBeNull();
  });
});
describe('answer format', () => {
  it('recognises typical answers and has a text for each kind', () => {
    for (const [a, f] of [['3/4', 'number'], ['−2,5', 'number'], ['12 սմ²', 'unit'], ['60°', 'unit'], ['(2, 3)', 'pair'], ['(-∞; 3]', 'interval'], ['x > 2', 'inequality'], ['x = 4', 'equation'], ['այո', 'word']] as const) expect(answerFormat({ answer: a }), a).toBe(f);
    expect(FORMATS.filter((f) => !(`format_${f}` in hy))).toEqual([]); for (const q of all) expect(FORMATS).toContain(answerFormat(q));
  });
  it('never contains the answer itself', () => { for (const q of variants.slice(0, 400)) if (q.answer.length > 3) expect(hy[`format_${answerFormat(q)}`]).not.toContain(` ${q.answer}։`); });
});
describe('scratchpad', () => {
  const pen: Item = { t: 'pen', p: [10, 10, 60, 60], c: 'ink' }, box: Item = { t: 'rect', p: [100, 100, 200, 180], c: 'red' }, note: Item = { t: 'text', x: 300, y: 200, s: '3/4', c: 'green' };
  it('undoes and repeats every change, and a new stroke drops what was undone', () => {
    let h = add(add(add(history(), pen), box), note); h = undo(undo(h)); expect(h.now).toEqual([pen]); h = redo(h); expect(h.now).toEqual([pen, box]);
    h = add(undo(h), note); expect(h.future).toEqual([]); expect(redo(h)).toBe(h); h = clearAll(h); expect(h.now).toEqual([]); expect(undo(h).now).toEqual([pen, note]); expect(undo(history())).toEqual(history());
  });
  it('erases only what the eraser touches', () => {
    expect([pen, box, note].map((i) => [touches(i, 35, 35), touches(i, 150, 100), touches(i, 150, 140), touches(i, 310, 195)])).toEqual([[true, false, false, false], [false, true, false, false], [false, false, false, true]]);
    const h = history([pen, box]); expect(eraseAt(h, 900, 500)).toBe(h); expect(eraseAt(h, 35, 35).now).toEqual([box]);
  });
  it('keeps lines small and pages limited', () => {
    const p = Array.from({ length: 4000 }, (_, i) => (i % 2 ? 50 : i / 8)), t = thin(p); expect(t.length).toBeLessThan(p.length / 4); expect(t.slice(0, 2)).toEqual([0, 50]);
    let h = history(); for (let i = 0; i < PAD.maxItems + 5; i++) h = add(h, pen); expect(h.now).toHaveLength(PAD.maxItems);
  });
  it('rebuilds a drawing field by field and drops anything unexpected', () => {
    expect(readDrawing({ v: 1, items: [pen, { t: 'script', s: '<b>' }, { t: 'pen', p: [1, 'x'] }, { t: 'line', p: [0, 0, Infinity, 1] }, { ...note, onclick: 'x', c: 'url(#a)' }, null] })?.items).toEqual([pen, { ...note, c: 'ink' }]);
    for (const v of [null, 'x', [], { v: 2, items: [] }, { v: 1 }]) expect(readDrawing(v)).toBeNull();
    expect(canShare(readDrawing({ v: 1, items: [pen] })!)).toBe(true); expect(canShare(readDrawing({ v: 1, items: [] })!)).toBe(false);
  });
});
describe('the map', () => {
  it('gives every topic one region and leaves none empty', () => { const n = new Map(REGIONS.map((r) => [r, 0])); for (const l of content.lessons) n.set(regionOf(l), n.get(regionOf(l))! + 1); expect([...n.values()].every((x) => x > 0)).toBe(true); expect([...n.values()].reduce((a, b) => a + b)).toBe(136); });
  it('shows links exactly as the curriculum has them', () => {
    for (const l of content.lessons) { const k = linksOf(content, l.id); expect([...(k.before[0] ?? [])].sort()).toEqual([...new Set(l.prerequisites)].sort()); expect(k.after.every((x) => content.lesson.get(x)!.prerequisites.includes(l.id))).toBe(true); expect([...k.before.flat(), ...k.after, ...k.related, ...k.future]).not.toContain(l.id); }
  });
  it('builds the route from the learner’s own plan: one place here, practised topics behind, no topic twice', () => {
    const d = { ...emptyData(), attempts: proficient(L, D) }, p = progressOf(d, D), plan = buildDayPlan(content, d, D), s = journey(content, d, p, plan, D), ids = s.map((x) => x.lessonId);
    expect(new Set(ids).size).toBe(ids.length); expect(s.filter((x) => x.place === 'here')).toHaveLength(1); expect(s.find((x) => x.lessonId === L)?.place).toBe('behind');
    const m = milestone(content, p, plan.focus)!; expect(m.done + m.left.length).toBe(m.total);
  });
  it('puts what needs action before what is in progress', () => {
    const blank = progressOf(emptyData(), D); expect(nodeStatus(content, blank, new Set(), L)).toBe('notAssessed'); expect(nodeStatus(content, blank, new Set([L]), L)).toBe('assigned');
    const later = progressOf({ ...emptyData(), attempts: proficient(L, D) }, addDays(D, 5)); expect(nodeStatus(content, later, new Set([L]), L)).toBe('reviewDue');
  });
});
describe('achievements', () => {
  const of = (d: StudentData, day: string) => achievements(content, d, progressOf(d, day));
  it('gives nothing for opening pages or for wrong answers', () => {
    const d = { ...emptyData(), events: [event('lesson-opened', D, L), event('lesson-completed', D, L)], attempts: pool(L, 'practice').slice(0, 3).map((q) => attempt(q, D, { correctness: 'incorrect', answer: '0' })) }; expect(of(d, D)).toEqual([]);
  });
  it('counts a corrected problem only on a later day, without help, and once per topic', () => {
    const q = pool(L, 'practice')[0]!, wrong = attempt(q, D, { correctness: 'incorrect', answer: '0' }), kinds = (...a: StudentData['attempts']) => of({ ...emptyData(), attempts: [wrong, ...a] }, addDays(D, 9)).filter((x) => x.kind === 'i-did-it');
    expect(kinds(attempt(q, D))).toEqual([]); expect(kinds(attempt(q, addDays(D, 1), { hintsUsed: 1 }))).toEqual([]); expect(kinds(attempt(q, addDays(D, 1), { solutionShown: true }))).toEqual([]);
    expect(kinds(attempt(q, addDays(D, 1)), attempt(q, addDays(D, 2)))).toHaveLength(1);
  });
  it('needs a passed later review for lasting knowledge', () => {
    const base = proficient(L, D), late = addDays(D, 1); expect(of({ ...emptyData(), attempts: base }, late).some((a) => a.kind === 'solid')).toBe(false);
    expect(of({ ...emptyData(), attempts: [...base, ...pool(L, 'review').slice(0, 3).map((q) => attempt(q, late))] }, late).some((a) => a.kind === 'solid' && a.lessonId === L)).toBe(true);
  });
  it('sums up only the chosen day', () => {
    const q = pool(L, 'practice'), d = { ...emptyData(), attempts: [attempt(q[0]!, addDays(D, -1)), attempt(q[1]!, D, { correctness: 'incorrect', answer: '0' }), attempt(q[1]!, D, { attemptNumber: 2 }), attempt(q[2]!, D)] }, s = daySummary(content, d, progressOf(d, D), D);
    expect(s).toMatchObject({ answered: 3, solo: { n: 1, of: 2 }, fixed: 1, learned: [], reviewed: [] }); expect(daySummary(content, d, progressOf(d, D), addDays(D, 1)).answered).toBe(0);
  });
});
