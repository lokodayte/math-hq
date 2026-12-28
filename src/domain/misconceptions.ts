import { cmp, div, eq, mul, neg, parseNumber, rational, sub, toNumber, add, type Rational } from './rational.ts';
import type { Attempt, StudentReason } from './types.ts';

export const CATEGORIES = [
  'conceptual', 'missing-prerequisite', 'arithmetic', 'sign', 'wrong-operation', 'formula', 'fraction', 'algebraic', 'geometry',
  'interpretation', 'hint-reliance', 'repeated-strategy', 'insufficient-evidence',
] as const;
export type Category = (typeof CATEGORIES)[number];
export type Confidence = 'low' | 'medium' | 'high';
export interface Finding { category: Category; confidence: Confidence; pattern: string }

type P = Record<string, Rational>;
interface Wrong { category: Category; pattern: string; value: (p: P) => Rational | null }
interface Model { match: RegExp; names: string[]; expected: (p: P) => Rational; wrong: Wrong[] }

const R = (n: number | bigint, d: number | bigint = 1) => rational(n, d);
const pow = (a: Rational, e: Rational): Rational => { let r = R(1); for (let i = 0n; i < e.n; i++) r = mul(r, a); return r; };
const half = (a: Rational) => div(a, R(2));
const w = (category: Category, pattern: string, value: Wrong['value']): Wrong => ({ category, pattern, value });

/**
 * One entry per generated question family: how to read its parameters back from the prompt, the correct value, and the values
 * that well-known errors would produce. A classification is only offered when the submitted number equals one of those values.
 */
const N = '(-?\\d+)';
const MODELS: Record<string, Model[]> = {
  'n4-order': [{ match: new RegExp(`^${N}\\+${N}×${N}=`), names: ['a', 'b', 'c'], expected: (p) => add(p.a!, mul(p.b!, p.c!)),
    wrong: [w('wrong-operation', 'left-to-right', (p) => mul(add(p.a!, p.b!), p.c!))] }],
  'n4-part': [{ match: new RegExp(`Գտի՛ր ${N}-ի ${N}/${N} մասը`), names: ['n', 'c', 'b'], expected: (p) => mul(div(p.n!, p.b!), p.c!),
    wrong: [w('fraction', 'only-unit-part', (p) => div(p.n!, p.b!)), w('fraction', 'inverted-fraction', (p) => div(mul(p.n!, p.b!), p.c!))] }],
  'g4-area': [{ match: new RegExp(`կողմերն են ${N} սմ և ${N} սմ`), names: ['a', 'b'], expected: (p) => mul(p.a!, p.b!),
    wrong: [w('formula', 'perimeter-for-area', (p) => mul(R(2), add(p.a!, p.b!))), w('formula', 'sum-of-sides', (p) => add(p.a!, p.b!))] }],
  'n4-units': [{ match: new RegExp(`^${N} մ ${N} սմ`), names: ['a', 'b'], expected: (p) => add(mul(R(100), p.a!), p.b!),
    wrong: [w('conceptual', 'wrong-unit-factor', (p) => add(mul(R(10), p.a!), p.b!)), w('conceptual', 'wrong-unit-factor', (p) => add(mul(R(1000), p.a!), p.b!))] }],
  'n4-fcomp': [{ match: new RegExp(`^${N}/${N} և ${N}/${N}`), names: ['a', 'b', 'e', 'c'], expected: (p) => p.b!,
    wrong: [w('fraction', 'larger-denominator-larger', (p) => p.c!)] }],
  'n5-fadd': [{ match: /\((-?\d+)\/(\d+)\) \+ \((\d+)\/(\d+)\)/, names: ['a', 'b', 'c', 'd'], expected: (p) => add(div(p.a!, p.b!), div(p.c!, p.d!)),
    wrong: [w('fraction', 'added-tops-and-bottoms', (p) => div(add(p.a!, p.c!), add(p.b!, p.d!)))] },
  { match: /\((-?\d+)\/(\d+)\) − \((\d+)\/(\d+)\)/, names: ['a', 'b', 'c', 'd'], expected: (p) => sub(div(p.a!, p.b!), div(p.c!, p.d!)),
    wrong: [w('fraction', 'added-tops-and-bottoms', (p) => (eq(p.b!, p.d!) ? null : div(sub(p.a!, p.c!), sub(p.b!, p.d!)))),
      w('wrong-operation', 'added-instead-of-subtracted', (p) => add(div(p.a!, p.b!), div(p.c!, p.d!)))] }],
  'n5-fmul': [{ match: /\((\d+)\/(\d+)\) × \((\d+)\/(\d+)\)/, names: ['a', 'b', 'c', 'd'], expected: (p) => mul(div(p.a!, p.b!), div(p.c!, p.d!)),
    wrong: [w('wrong-operation', 'divided-instead-of-multiplied', (p) => div(div(p.a!, p.b!), div(p.c!, p.d!)))] },
  { match: /\((\d+)\/(\d+)\) ÷ \((\d+)\/(\d+)\)/, names: ['a', 'b', 'c', 'd'], expected: (p) => div(div(p.a!, p.b!), div(p.c!, p.d!)),
    wrong: [w('fraction', 'did-not-invert', (p) => mul(div(p.a!, p.b!), div(p.c!, p.d!))), w('fraction', 'inverted-first', (p) => div(div(p.c!, p.d!), div(p.a!, p.b!)))] }],
  'n5-fword': [{ match: new RegExp(`Գրքի ${N}/${N} մասը ${N} էջ`), names: ['c', 'd', 'm'], expected: (p) => div(mul(p.m!, p.d!), p.c!),
    wrong: [w('interpretation', 'part-taken-as-whole', (p) => div(mul(p.m!, p.c!), p.d!))] }],
  'n6-signed': [{ match: /^Հաշվի՛ր \(−(\d+)\)\+(\d+)։/, names: ['a', 'b'], expected: (p) => sub(p.b!, p.a!),
    wrong: [w('sign', 'ignored-minus', (p) => add(p.a!, p.b!)), w('sign', 'added-absolute-values', (p) => neg(add(p.a!, p.b!)))] }],
  'n6-ratio': [{ match: new RegExp(`^${N}/${N}=x/${N}`), names: ['a', 'b', 'c'], expected: (p) => div(mul(p.a!, p.c!), p.b!),
    wrong: [w('conceptual', 'additive-ratio', (p) => add(p.a!, sub(p.c!, p.b!)))] }],
  'n6-percent': [{ match: new RegExp(`Գտի՛ր ${N}-ի ${N}%`), names: ['n', 'p'], expected: (p) => div(mul(p.n!, p.p!), R(100)),
    wrong: [w('conceptual', 'forgot-hundredth', (p) => mul(p.n!, p.p!)), w('conceptual', 'divided-by-percent', (p) => div(p.n!, p.p!))] }],
  'n6-eq': [{ match: new RegExp(`^x\\+${N}=${N}`), names: ['b', 's'], expected: (p) => sub(p.s!, p.b!),
    wrong: [w('algebraic', 'same-operation-instead-of-inverse', (p) => add(p.s!, p.b!))] }],
  'a7-power': [{ match: new RegExp(`^${N}\\^${N} × ${N}\\^${N}`), names: ['a', 'b', 'e', 'c'], expected: (p) => pow(p.a!, add(p.b!, p.c!)),
    wrong: [w('algebraic', 'multiplied-exponents', (p) => pow(p.a!, mul(p.b!, p.c!))), w('conceptual', 'power-as-product', (p) => mul(p.a!, add(p.b!, p.c!)))] }],
  'a7-expr': [{ match: new RegExp(`Հաշվի՛ր ${N}x\\+${N}, երբ x=${N}`), names: ['a', 'b', 'c'], expected: (p) => add(mul(p.a!, p.c!), p.b!),
    wrong: [w('conceptual', 'digits-joined', (p) => add(parseNumber(`${p.a!.n}${p.c!.n}`)!.value, p.b!)), w('wrong-operation', 'added-coefficient', (p) => add(add(p.a!, p.c!), p.b!)),
      w('wrong-operation', 'left-to-right', (p) => mul(p.a!, add(p.c!, p.b!)))] }],
  'a7-eq': [{ match: new RegExp(`^${N}x\\+${N}=${N}`), names: ['a', 'b', 's'], expected: (p) => div(sub(p.s!, p.b!), p.a!),
    wrong: [w('algebraic', 'kept-sign-when-moving', (p) => div(add(p.s!, p.b!), p.a!)), w('algebraic', 'subtracted-coefficient', (p) => sub(sub(p.s!, p.b!), p.a!)),
      w('algebraic', 'stopped-early', (p) => sub(p.s!, p.b!))] }],
  'a7-ident': [{ match: new RegExp(`^\\(x\\+${N}\\)²`), names: ['a'], expected: (p) => mul(R(2), p.a!),
    wrong: [w('formula', 'missing-double', (p) => p.a!), w('formula', 'square-of-term', (p) => mul(p.a!, p.a!))] }],
  'a7-cube': [{ match: new RegExp(`^\\(x\\+${N}\\)³`), names: ['a'], expected: (p) => mul(R(3), p.a!),
    wrong: [w('formula', 'wrong-binomial-coefficient', (p) => p.a!), w('formula', 'next-coefficient', (p) => mul(R(3), mul(p.a!, p.a!)))] }],
  'a7-func': [{ match: new RegExp(`^y=${N}x−${N}, x=${N}`), names: ['a', 'b', 'c'], expected: (p) => sub(mul(p.a!, p.c!), p.b!),
    wrong: [w('sign', 'added-constant', (p) => add(mul(p.a!, p.c!), p.b!))] }],
  'g7-par': [{ match: new RegExp(`երկուսն են ${N}° և ${N}°`), names: ['a', 'b'], expected: (p) => sub(sub(R(180), p.a!), p.b!),
    wrong: [w('geometry', 'gave-the-sum', (p) => add(p.a!, p.b!)), w('geometry', 'used-360', (p) => sub(sub(R(360), p.a!), p.b!)), w('geometry', 'used-90', (p) => { const v = sub(sub(R(90), p.a!), p.b!); return v.n > 0n ? v : null; })] }],
  'w7-interest': [{ match: new RegExp(`^${N} դրամ՝ տարեկան ${N}% պարզ տոկոսով ${N} տարի`), names: ['p', 'r', 't'],
    expected: (p) => mul(p.p!, add(R(1), div(mul(p.r!, p.t!), R(100)))),
    wrong: [w('interpretation', 'interest-only', (p) => div(mul(p.p!, mul(p.r!, p.t!)), R(100))), w('interpretation', 'one-period-only', (p) => mul(p.p!, add(R(1), div(p.r!, R(100)))))] }],
  'a8-negpow': [{ match: new RegExp(`^${N}\\^\\(−2\\)`), names: ['b'], expected: (p) => div(R(1), mul(p.b!, p.b!)),
    wrong: [w('conceptual', 'negative-exponent-as-sign', (p) => neg(mul(p.b!, p.b!))), w('conceptual', 'exponent-as-factor', (p) => mul(R(-2), p.b!)), w('conceptual', 'ignored-negative-exponent', (p) => mul(p.b!, p.b!))] }],
  'a8-radeq': [{ match: new RegExp(`^√\\(x\\+${N}\\)=${N}`), names: ['b', 'c'], expected: (p) => sub(mul(p.c!, p.c!), p.b!),
    wrong: [w('algebraic', 'forgot-to-square', (p) => sub(p.c!, p.b!)), w('algebraic', 'kept-sign-when-moving', (p) => add(mul(p.c!, p.c!), p.b!))] }],
  'g8-area': [{ match: new RegExp(`հիմքը ${N} սմ է, բարձրությունը՝ ${N} սմ`), names: ['a', 'h'], expected: (p) => half(mul(p.a!, p.h!)),
    wrong: [w('formula', 'forgot-half', (p) => mul(p.a!, p.h!)), w('formula', 'sum-of-sides', (p) => add(p.a!, p.h!))] }],
  'g8-pyth': [{ match: new RegExp(`էջերը ${N} և ${N} սմ`), names: ['a', 'b'], expected: (p) => root(add(mul(p.a!, p.a!), mul(p.b!, p.b!))),
    wrong: [w('formula', 'added-legs', (p) => add(p.a!, p.b!)), w('formula', 'forgot-root', (p) => add(mul(p.a!, p.a!), mul(p.b!, p.b!)))] }],
  'g8-sim': [{ match: new RegExp(`1:${N} է։ Փոքր եռանկյան մակերեսը ${N} է`), names: ['k', 's'], expected: (p) => mul(p.s!, mul(p.k!, p.k!)),
    wrong: [w('geometry', 'linear-scale-for-area', (p) => mul(p.s!, p.k!))] }],
  'd5-mean': [{ match: new RegExp(`^Գտի՛ր ${N}, ${N}, ${N}, ${N} թվերի`), names: ['a', 'b', 'c', 'd'], expected: (p) => div(add(add(p.a!, p.b!), add(p.c!, p.d!)), R(4)),
    wrong: [w('formula', 'sum-not-divided', (p) => add(add(p.a!, p.b!), add(p.c!, p.d!)))] }],
  'd8-stats': [{ match: new RegExp(`^Գտի՛ր ${N}, ${N}, ${N} թվերի`), names: ['a', 'b', 'c'], expected: (p) => div(add(add(p.a!, p.b!), p.c!), R(3)),
    wrong: [w('formula', 'sum-not-divided', (p) => add(add(p.a!, p.b!), p.c!))] }],
  'd6-prob': [{ match: new RegExp(`կա ${N} կարմիր և ${N} սպիտակ`), names: ['a', 'b'], expected: (p) => div(p.a!, add(p.a!, p.b!)),
    wrong: [w('conceptual', 'part-to-part', (p) => div(p.a!, p.b!)), w('interpretation', 'opposite-event', (p) => div(p.b!, add(p.a!, p.b!)))] }],
  'a9-seq': [{ match: new RegExp(`a₁=${N}, d=${N}։ Գտի՛ր ${N}-րդ`), names: ['a', 'd', 'n'], expected: (p) => add(p.a!, mul(sub(p.n!, R(1)), p.d!)),
    wrong: [w('formula', 'index-off-by-one', (p) => add(p.a!, mul(p.n!, p.d!)))] }],
  'a9-geomseq': [{ match: new RegExp(`b₁=${N}, q=${N}։ Գտի՛ր ${N}-րդ`), names: ['b', 'q', 'n'], expected: (p) => mul(p.b!, pow(p.q!, sub(p.n!, R(1)))),
    wrong: [w('formula', 'index-off-by-one', (p) => mul(p.b!, pow(p.q!, p.n!))), w('conceptual', 'arithmetic-for-geometric', (p) => add(p.b!, mul(sub(p.n!, R(1)), p.q!)))] }],
  'g9-circle': [{ match: new RegExp(`չափը ${N}° է։ Նույն աղեղի`), names: ['a'], expected: (p) => half(p.a!),
    wrong: [w('geometry', 'inscribed-equals-central', (p) => p.a!), w('geometry', 'doubled-instead-of-halved', (p) => mul(R(2), p.a!))] }],
  'g9-dot': [{ match: new RegExp(`\\(${N},${N}\\) և \\(${N},−${N}\\)`), names: ['a', 'b', 'c', 'd'], expected: (p) => sub(mul(p.a!, p.c!), mul(p.b!, p.d!)),
    wrong: [w('sign', 'ignored-minus', (p) => add(mul(p.a!, p.c!), mul(p.b!, p.d!)))] }],
  'a11-deriv': [{ match: new RegExp(`^f\\(x\\)=${N}x²\\+${N}x։ Գտի՛ր f′\\(${N}\\)`), names: ['a', 'b', 'c'], expected: (p) => add(mul(mul(R(2), p.a!), p.c!), p.b!),
    wrong: [w('conceptual', 'value-instead-of-derivative', (p) => add(mul(p.a!, mul(p.c!, p.c!)), mul(p.b!, p.c!))), w('formula', 'missing-exponent-factor', (p) => add(mul(p.a!, p.c!), p.b!))] }],
  'a12-area': [{ match: new RegExp(`y=${N}x և y=0 գծերի միջև \\[0,${N}\\]`), names: ['a', 'b'], expected: (p) => half(mul(p.a!, mul(p.b!, p.b!))),
    wrong: [w('formula', 'forgot-half', (p) => mul(p.a!, mul(p.b!, p.b!)))] }],
  'g12-vol': [{ match: new RegExp(`մակերեսը ${N} սմ² է, բարձրությունը՝ ${N} սմ`), names: ['s', 'h'], expected: (p) => div(mul(p.s!, p.h!), R(3)),
    wrong: [w('formula', 'forgot-third', (p) => mul(p.s!, p.h!))] }],
};
MODELS['n6-rational'] = MODELS['n5-fadd']!;
function root(x: Rational): Rational { const r = Math.round(Math.sqrt(toNumber(x))); return R(r); }

export const MODELED_LESSONS = Object.keys(MODELS);

function read(lessonId: string, question: string): { model: Model; p: P } | null {
  for (const model of MODELS[lessonId] ?? []) {
    const m = model.match.exec(question);
    if (m) return { model, p: Object.fromEntries(model.names.map((n, i) => [n, R(BigInt(m[i + 1]!))])) };
  }
  return null;
}
/** Generated parameters recovered from a prompt, or null for families without a model. */
export function questionParams(lessonId: string, question: string): Record<string, number> | null {
  const r = read(lessonId, question);
  return r ? Object.fromEntries(Object.entries(r.p).map(([k, v]) => [k, Number(v.n)])) : null;
}
export function modelExpected(lessonId: string, question: string): Rational | null {
  const r = read(lessonId, question);
  return r ? r.model.expected(r.p) : null;
}

/** Classifies one wrong answer from the numbers alone. An unexplained wrong answer is reported as insufficient evidence. */
export function classify(a: Pick<Attempt, 'lessonId' | 'correctness' | 'answer' | 'expected' | 'detail' | 'snapshot'>): Finding[] {
  if (a.correctness !== 'incorrect') return [];
  if (a.detail?.startsWith('form-')) return [{ category: 'interpretation', confidence: 'medium', pattern: 'requested-form-missed' }];
  const got = parseNumber(a.answer.replace(/^\s*[a-zA-Z]\s*=\s*/, '')), expected = parseNumber(a.expected);
  const none: Finding[] = [{ category: 'insufficient-evidence', confidence: 'low', pattern: 'no-known-pattern' }];
  if (!got || !expected) return none;
  const found = new Map<string, Finding>();
  const r = read(a.lessonId, a.snapshot.question);
  // A family applies only when it reproduces the supplied key; otherwise the wording merely looks similar.
  const fits = !!r && eq(r.model.expected(r.p), expected.value);
  for (const wrong of fits && r ? r.model.wrong : []) {
    let v: Rational | null = null;
    try { v = wrong.value(r!.p); } catch { /* the error is impossible for these numbers */ }
    if (v && eq(v, got.value) && !eq(v, expected.value)) found.set(wrong.category, { category: wrong.category, confidence: 'high', pattern: wrong.pattern });
  }
  if (!found.size && expected.value.n !== 0n && eq(got.value, neg(expected.value))) found.set('sign', { category: 'sign', confidence: 'medium', pattern: 'opposite-sign' });
  if (!found.size && isSmallSlip(got.value, expected.value)) found.set('arithmetic', { category: 'arithmetic', confidence: 'low', pattern: 'near-miss' });
  if (!found.size) return none;
  // Two different explanations for the same number: neither can be claimed strongly.
  return [...found.values()].map((f) => (found.size > 1 ? { ...f, confidence: 'low' as const } : f));
}
function isSmallSlip(got: Rational, expected: Rational): boolean {
  if (got.d !== 1n || expected.d !== 1n) return false;
  const d = sub(got, expected), size = d.n < 0n ? -d.n : d.n, scale = expected.n < 0n ? -expected.n : expected.n;
  return size <= 2n ? scale >= 10n : [10n, 100n, 1000n].includes(size) && cmp(R(scale), R(size)) > 0;
}

export const REASON_CATEGORY: Record<StudentReason, Category> = {
  calculation: 'arithmetic', 'operation-order': 'wrong-operation', sign: 'sign', concept: 'conceptual', reading: 'interpretation', format: 'interpretation', unknown: 'insufficient-evidence',
};
