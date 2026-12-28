import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkUpdate, findDefects, recompute } from '../domain/audit.ts';
import { buildContent, validateContent } from '../data/content.ts';
import { questionFingerprint, type ContentUpdate } from '../data/issues.ts';
import { checkAnswer } from '../domain/checker.ts';
import { deriveProgress } from '../domain/mastery.ts';
import { classify } from '../domain/misconceptions.ts';
import { checkQueue, nextDiagnostic, planAssignment, planExam, practiceQueue, reviewQueue } from '../domain/selection.ts';
import { eq, parseNumber } from '../domain/rational.ts';
import hy from '../i18n/hy.json';
import en from '../i18n/mentor.en.json';
import mentorHy from '../i18n/mentor.hy.json';
import { attempt, content, variants } from './helpers.ts';

const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? files(p) : [p]; });

describe('supplied content', () => {
  it('matches the manifest and has a valid prerequisite graph', () => expect(validateContent(content, variants)).toEqual([]));
  it('covers nine grades', () => expect(new Set(content.lessons.map((l) => l.grade)).size).toBe(9));
  it('is byte-for-byte the supplied release', () => {
    const recorded = JSON.parse(readFileSync('docs/content-checksums.json', 'utf8')) as Record<string, string>;
    for (const [file, sum] of Object.entries(recorded)) expect(createHash('sha256').update(readFileSync(file)).digest('hex'), file).toBe(sum);
  });
  it('agrees with independently recomputed generated keys, all 2208 of them', () => {
    for (const q of variants) { const v = recompute(q); expect(v, q.id).not.toBeNull(); expect(eq(v!, parseNumber(q.answer)!.value), q.id).toBe(true); }
  });
});

describe('withdrawn questions', () => {
  const withdrawn = [...content.quarantined.keys()];
  it('are exactly the ones with a proven defect', () => {
    const found = [...content.question.values()].filter((q) => findDefects(q).length).map((q) => q.id).sort();
    expect(withdrawn.sort()).toEqual(found);
    expect(withdrawn).toHaveLength(34);
    // Unusual data is possible data: these stay in use.
    expect(content.questionsByLesson.get('d12-normal')!.filter((q) => q.id.includes('-v'))).toHaveLength(24);
  });
  it('are offered nowhere, but can still be shown in the history', () => {
    const p = deriveProgress(content, [], [], '2027-01-11'), offered = new Set<string>(), add = (l: { id: string }[]) => l.forEach((q) => offered.add(q.id));
    for (const l of ['g9-heron', 'n5-fmul']) {
      const s = p.states.get(l)!;
      add(practiceQueue(content, p.evidence, [], l, 100)); add(checkQueue(content, p.evidence, s)); add(reviewQueue(content, p.evidence, [], { ...s, reviewKind: 'retention' })); add(reviewQueue(content, p.evidence, [], { ...s, reviewKind: 'refresh' }));
      add(planExam(content, p.evidence, [l], 100, 's').questions);
      for (const type of ['practice', 'review', 'mistakes', 'assessment', 'mixed', 'grade'] as const) add(planAssignment(content, p.evidence, p.states, [], { type, lessonIds: [l], difficulty: 'any', count: 100, includeOpen: true, previousMistakes: true }, 's').questions);
      for (let i = 0; i < 30; i++) { const q = nextDiagnostic(content, { ...p.evidence, seenIds: new Set(offered) }, { asked: content.lessons.filter((x) => x.id !== l).map((x) => ({ questionId: '', lessonId: x.id, correct: false })) }, 12); if (q) offered.add(q.id); }
    }
    expect(offered.size).toBeGreaterThan(15);
    expect(withdrawn.filter((id) => offered.has(id))).toEqual([]);
    expect(withdrawn.every((id) => content.question.has(id))).toBe(true);
  });
  it('keep old answers stored, without letting a faulty question count for or against anyone', () => {
    const D = '2027-01-11', heron = content.lessons.find((l) => l.id === 'g9-heron')!.id, old = variants.filter((q) => q.lessonId === heron && q.pool === 'practice' && content.quarantined.has(q.id));
    const wrong = old.map((q) => attempt(q, D, { correctness: 'incorrect', answer: '0' })), s = deriveProgress(content, wrong, [], D);
    expect(s.attempts).toHaveLength(wrong.length);
    expect(s.states.get(heron)!.practice.attempted).toBe(0);
    expect(s.states.get(heron)!.base).toBe('notStarted');
    // A misleading hint only spoils answers for which it was opened.
    const mul = variants.find((q) => q.id === 'n5-fmul-v12')!;
    expect(deriveProgress(content, [attempt(mul, D)], [], D).states.get('n5-fmul')!.independent.total).toBe(1);
    expect(deriveProgress(content, [attempt(variants.find((q) => q.id === 'n5-fmul-v02')!, D, { hintsUsed: 1, correctness: 'incorrect' })], [], D).states.get('n5-fmul')!.practice.attempted).toBe(0);
  });
  it('still leave enough fresh questions to confirm the multiplication of fractions', () => {
    const p = deriveProgress(content, [], [], '2027-01-11'), s = p.states.get('n5-fmul')!;
    expect(checkQueue(content, p.evidence, s)).toHaveLength(6);
    expect(p.states.get('g9-heron')).toMatchObject({ insufficient: true, shortage: 'never-enough' });
  });
});

describe('content updates', () => {
  const hash = (x: string) => createHash('sha256').update(x).digest('hex'), accepts = (q: Parameters<typeof checkAnswer>[0]) => checkAnswer(q, q.answer).verdict === 'correct';
  const bad = content.question.get('g9-heron-v01')!, fix: ContentUpdate = { id: 'g9-heron-v01-r2', lessonId: 'g9-heron', pool: 'practice', question: 'Եռանկյան կիսապարագիծը 12 է, մակերեսը 24։ Ներգծած շրջանագծի շառավիղը։', answer: '2', solution: '24/12=2։', hint: bad.hint, difficulty: 'basic', answerMode: 'rational', replaces: bad.id, originalHash: hash(questionFingerprint(bad)), reviewedBy: 'test reviewer', reviewedOn: '2027-01-31', version: '0.1.0+1' };
  it('accepts a reviewed correction under a new id and keeps the original', () => {
    expect(checkUpdate(content, fix, hash, accepts)).toEqual([]);
    const next = buildContent(content.manifest, content.lessons, variants, content.glossary, content.registry, { updatesVersion: 1, contentVersion: '0.1.0', questions: [fix] });
    expect(validateContent(next, variants)).toEqual([]);
    expect(next.questionsByLesson.get('g9-heron')!.map((q) => q.id)).toContain(fix.id);
    expect(next.questionsByLesson.get('g9-heron')!.map((q) => q.id)).not.toContain(bad.id);
    expect(next.question.get(bad.id)).toEqual(bad);
    expect(next.question.get(fix.id)).toMatchObject({ version: '0.1.0+1' });
  });
  it.each<[string, Partial<ContentUpdate>, RegExp]>([
    ['another impossible triangle', { question: 'Եռանկյան կիսապարագիծը 12 է, մակերեսը 60։ Ներգծած շրջանագծի շառավիղը։', answer: '5' }, /impossible-triangle/],
    ['a wrong key', { answer: '3' }, /wrong-key/], ['an existing id', { id: 'g9-heron-v03' }, /already used/], ['no reviewer', { reviewedBy: ' ' }, /reviewedBy/],
    ['a correction of another text', { originalHash: 'x' }, /originalHash/], ['a sound question as target', { replaces: 'g9-heron-v03' }, /not a withdrawn/], ['an unknown lesson', { lessonId: 'zz' }, /unknown lesson/],
  ])('refuses %s', (_, change, message) => expect(checkUpdate(content, { ...fix, ...change }, hash, accepts).join()).toMatch(message));
});

describe('mistake patterns', () => {
  it('are named only when the question family reproduces the supplied key', () => {
    const q = content.question.get('n6-signed-p3')!, wrong = classify({ lessonId: q.lessonId, correctness: 'incorrect', answer: '3', expected: q.answer, detail: null, snapshot: { ...q } });
    expect(wrong[0]!.pattern).not.toBe('ignored-minus');
  });
});

describe('localization', () => {
  it('has the same mentor keys in both languages', () => expect(Object.keys(en).sort()).toEqual(Object.keys(mentorHy).sort()));
  it('uses the same placeholders in both languages', () => {
    const slots = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
    for (const k of Object.keys(en) as (keyof typeof en)[]) expect(slots(en[k]), String(k)).toBe(slots(mentorHy[k]));
  });
  it('contains no English words in learner strings', () => {
    const allowed = /cos|sin|GitHub|JSON|CSV|PDF|IndexedDB|Supabase|ARLIS|Asia\/Yerevan|MATH|TOTP|QR|PIN|ABCD-EFGH-JKLM|\{\w+\}/g;
    for (const [k, s] of Object.entries({ ...hy, ...mentorHy })) expect(s.replace(allowed, '').match(/[A-Za-z]{3,}/), `${k}: ${s}`).toBeNull();
  });
  it('keeps Armenian interface text out of components', () => {
    for (const f of files('src').filter((f) => /\.tsx?$/.test(f) && !/tests|domain|i18n/.test(f))) {
      const code = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/.*$/gm, '');
      expect(code.match(/[\u0531-\u0587]{2,}/), f).toBeNull();
    }
  });
});
