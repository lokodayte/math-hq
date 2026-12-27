import { eq, mul, normalizeMinus, parseNumber, rational, type NumberForm, type ParsedNumber, type Rational } from './rational.ts';
import { factorization, hasParentheses, normalizeExpression, parsePolynomial, polyEqual } from './polynomial.ts';
import type { AnswerMode } from './types.ts';

export type CheckDetail =
  | 'empty' | 'unsupported' | 'number-only' | 'form-reduced' | 'form-improper' | 'form-mixed' | 'form-denominator' | 'form-fraction'
  | 'form-ratio' | 'form-expression' | 'missing-unit' | 'different-unit' | 'cannot-verify';
/** `invalid` means the text is not an answer the checker understands: nothing is recorded and the learner may retype it. */
export interface CheckResult { verdict: 'correct' | 'incorrect' | 'unverified' | 'invalid'; detail: CheckDetail | null }
export interface Checkable { question: string; answer: string; answerMode: AnswerMode }

const ok: CheckResult = { verdict: 'correct', detail: null };
const no: CheckResult = { verdict: 'incorrect', detail: null };
const wrongForm = (detail: CheckDetail): CheckResult => ({ verdict: 'incorrect', detail });
const unsure = (detail: CheckDetail = 'cannot-verify'): CheckResult => ({ verdict: 'unverified', detail });
const invalid = (detail: CheckDetail): CheckResult => ({ verdict: 'invalid', detail });

export const MAX_ANSWER_LENGTH = 200;

/** Longest first so that «կմ/ժ» is matched before «կմ». */
const UNITS = ['կմ/ժ', 'սմ²', 'սմ³', 'մ²', 'մ³', 'կմ', 'սմ', 'մ', 'կգ', 'գ', 'լ', 'դրամ', 'էջ', 'օր', 'ժամ', 'ր', '°', '%', 'վեր', 'վար', 'աջ', 'ձախ'];
const VOCABULARY = [
  ['այո', 'ոչ'], ['ճշմարիտ', 'կեղծ'], ['սուր', 'բութ', 'ուղիղ'], ['պարզ', 'բաղադրյալ'], ['զույգ', 'կենտ'],
  ['հատված', 'ճառագայթ', 'ուղիղ'], ['դրական', 'բացասական'], ['վեր', 'վար'], ['i', 'ii', 'iii', 'iv'], ['<', '>', '='],
];

export function normalizeText(raw: string): string {
  return normalizeMinus(raw.normalize('NFC')).toLowerCase().replace(/եւ/g, 'և').replace(/[՛՞՜]/g, '')
    .replace(/\s+/g, ' ').replace(/ ?([+\-*/=<>≤≥(){}[\],;:∪·×]) ?/g, '$1').replace(/[։.]+$/, '').trim();
}

/* ---------- form requirements stated in the prompt ---------- */
type FormRule = (p: ParsedNumber) => CheckDetail | null;
function formRule(question: string, expected: string): FormRule {
  const needs = (forms: NumberForm[], detail: CheckDetail): FormRule => (p) => (forms.includes(p.form) ? null : detail);
  if (/խառը թվով/.test(question)) return needs(['mixed', 'integer'], 'form-mixed');
  if (/անկանոն կոտորակով/.test(question)) return needs(['fraction'], 'form-improper');
  if (/Կրճատի՛ր/.test(question)) return (p) => (p.form === 'decimal' || !p.reduced ? 'form-reduced' : null);
  if (/հայտարարի։$/.test(question) && /^\d+\/\d+$/.test(expected)) {
    const d = BigInt(expected.split('/')[1]!);
    return (p) => (p.form === 'fraction' && p.denominator === d ? null : 'form-denominator');
  }
  if (/սովորական կոտորակով/.test(question)) return needs(['fraction'], 'form-fraction');
  return () => null;
}

const stripVariable = (s: string) => s.replace(/^\s*[a-zA-Z]\s*=\s*/, '');

function checkRational(q: Checkable, input: string): CheckResult {
  const expected = parseNumber(q.answer);
  if (!expected) return unsure();
  const got = parseNumber(stripVariable(input));
  if (!got) return invalid(/[\u0531-\u0587°%]/.test(input) && /\d/.test(input) ? 'number-only' : 'unsupported');
  if (!eq(expected.value, got.value)) return no;
  const detail = formRule(q.question, q.answer)(got);
  return detail ? wrongForm(detail) : ok;
}

/* ---------- scalars: rational, or rational multiple of π, with optional unit ---------- */
interface Scalar { value: Rational; pi: boolean; unit: string; parsed: ParsedNumber | null }
function normalizeUnit(s: string): string {
  return s.replace(/(սմ|մ)\^?2$/, '$1²').replace(/(սմ|մ)\^?3$/, '$1³').replace(/^աստիճան$/, '°').replace(/^րոպե$/, 'ր').replace(/^լիտր$/, 'լ');
}
function parseScalar(raw: string): Scalar | null {
  let s = normalizeMinus(raw).trim().replace(/[։]$/, '');
  let unit = '';
  const u = /^(.*?[\dπ])\s*([\u0561-\u0587°%][\u0561-\u0587°%/²³^23]*)$/.exec(s);
  if (u) {
    unit = normalizeUnit(u[2]!);
    if (!UNITS.includes(unit)) return null;
    s = u[1]!;
  }
  s = s.replace(/pi/gi, 'π');
  const p = /^([+-]?)(\d+(?:[.,]\d+)?|\d+\/\d+)?\s*[*·×]?\s*π(?:\s*\/\s*(\d+))?$/.exec(s);
  if (p) {
    const k = p[2] ? parseNumber(p[2]) : { value: rational(1) };
    const d = p[3] ? BigInt(p[3]) : 1n;
    if (!k || d === 0n) return null;
    return { value: mul(k.value, rational(p[1] === '-' ? -1 : 1, d)), pi: true, unit, parsed: null };
  }
  const n = parseNumber(s);
  return n ? { value: n.value, pi: false, unit, parsed: n } : null;
}
const sameScalar = (a: Scalar, b: Scalar) => (a.pi === b.pi || a.value.n === 0n) && eq(a.value, b.value);

/* ---------- sets, ordered tuples and interval unions ---------- */
type Element = { kind: 'scalar'; v: Scalar } | { kind: 'infinity'; sign: number } | { kind: 'group'; g: Group };
interface Group { open: string; close: string; items: Element[] }

/** A comma separates items here; a decimal inside a set must therefore use a dot or the ';' separator. */
function parseGroup(raw: string): Group | null {
  const s = normalizeMinus(raw).replace(/\s+/g, '');
  const m = /^([({[])(.*)([)}\]])$/.exec(s);
  if (!m) return null;
  const [, open, body, close] = m as unknown as [string, string, string, string];
  if ((open === '{') !== (close === '}')) return null;
  const parts: string[] = [];
  let depth = 0, cur = '';
  const sep = body.includes(';') ? ';' : ',';
  for (const c of body) {
    if ('({['.includes(c)) depth++;
    if (')}]'.includes(c)) depth--;
    if (depth < 0) return null;
    if (c === sep && depth === 0) { parts.push(cur); cur = ''; } else cur += c;
  }
  if (cur || parts.length) parts.push(cur);
  const items: Element[] = [];
  for (const p of parts) {
    if (/^[+-]?∞$/.test(p)) items.push({ kind: 'infinity', sign: p[0] === '-' ? -1 : 1 });
    else if (p.startsWith('(')) { const g = parseGroup(p); if (!g) return null; items.push({ kind: 'group', g }); }
    else { const v = parseScalar(p); if (!v || v.unit) return null; items.push({ kind: 'scalar', v }); }
  }
  return { open: open!, close: close!, items };
}
function sameElement(a: Element, b: Element): boolean {
  if (a.kind === 'scalar' && b.kind === 'scalar') return sameScalar(a.v, b.v);
  if (a.kind === 'infinity' && b.kind === 'infinity') return a.sign === b.sign;
  return a.kind === 'group' && b.kind === 'group' && sameGroup(a.g, b.g);
}
const everyMatched = <T>(a: T[], b: T[], same: (x: T, y: T) => boolean) => a.every((x) => b.some((y) => same(x, y))) && b.every((y) => a.some((x) => same(x, y)));
function sameGroup(a: Group, b: Group): boolean {
  if (a.open !== b.open || a.close !== b.close) return false;
  if (a.open === '{') return everyMatched(a.items, b.items, sameElement);
  return a.items.length === b.items.length && a.items.every((x, i) => sameElement(x, b.items[i]!));
}
function parseUnion(raw: string): Group[] | null {
  const s = raw.trim();
  if (/^(∅|\{\s*\})$/.test(s)) return [{ open: '{', close: '}', items: [] }];
  const parts = s.split(/∪|\bU\b/).map(parseGroup);
  return parts.length && parts.every((g) => g !== null) ? (parts as Group[]) : null;
}

const FLIP: Record<string, string> = { '<': '>', '>': '<', '≤': '≥', '≥': '≤', '=': '=' };
function parseRelation(raw: string): { variable: string; op: string; value: Rational } | null {
  const s = normalizeMinus(raw).replace(/\s+/g, '').replace(/<=/g, '≤').replace(/>=/g, '≥');
  let m = /^([a-z])([<>≤≥=])(.+)$/.exec(s);
  if (m) { const v = parseNumber(m[3]!); return v ? { variable: m[1]!, op: m[2]!, value: v.value } : null; }
  m = /^(.+)([<>≤≥=])([a-z])$/.exec(s);
  if (m) { const v = parseNumber(m[1]!); return v ? { variable: m[3]!, op: FLIP[m[2]!]!, value: v.value } : null; }
  return null;
}

function checkReviewable(q: Checkable, input: string): CheckResult {
  const expected = q.answer.trim();
  const nExp = normalizeText(expected), nIn = normalizeText(input);
  const samePlainText = nExp === nIn;

  const words = VOCABULARY.filter((v) => v.includes(nExp));
  if (words.length) {
    if (samePlainText) return ok;
    return words.some((v) => v.includes(nIn)) ? no : unsure();
  }
  if (nExp === 'մեկ') return samePlainText || nIn === '1' ? ok : /^\d+$/.test(nIn) ? no : unsure();

  const rem = /^(\d+) մնացորդ (\d+)$/;
  const remExp = rem.exec(nExp);
  if (remExp) {
    const r = rem.exec(nIn.replace(/[,(]\s*մնացորդ/, ' մնացորդ').replace(/\)$/, ''));
    return r ? (r[1] === remExp[1] && r[2] === remExp[2] ? ok : no) : unsure();
  }
  const ratio = /^(\d+):(\d+)$/;
  const ratioExp = ratio.exec(nExp);
  if (ratioExp) {
    const r = ratio.exec(nIn);
    if (!r) return unsure();
    if (r[1] === ratioExp[1] && r[2] === ratioExp[2]) return ok;
    return BigInt(r[1]!) * BigInt(ratioExp[2]!) === BigInt(r[2]!) * BigInt(ratioExp[1]!) ? wrongForm('form-ratio') : no;
  }

  const relExp = parseRelation(expected);
  if (relExp) {
    const got = parseRelation(input);
    if (got) return got.variable === relExp.variable ? (got.op === relExp.op && eq(got.value, relExp.value) ? ok : no) : unsure();
    if (relExp.op === '=') { const n = parseNumber(input); if (n) return eq(n.value, relExp.value) ? ok : no; }
    return unsure();
  }

  const scalarExp = parseScalar(expected);
  if (scalarExp) {
    const got = parseScalar(stripVariable(input));
    // Digits and operators that do not form a number are a typing slip, not an answer to compare.
    if (!got) return /\p{L}/u.test(nIn) || /[=<>≤≥∞{};]/.test(nIn) || parsePolynomial(input) ? unsure() : invalid('unsupported');
    if (!sameScalar(scalarExp, got)) {
      // A different unit can make a different number right (5 կմ and 5000 մ), so that case is not called wrong.
      return got.unit && got.unit !== scalarExp.unit ? unsure('different-unit') : no;
    }
    if (scalarExp.unit !== got.unit) return unsure(got.unit ? 'different-unit' : 'missing-unit');
    const detail = got.parsed ? formRule(q.question, expected)(got.parsed) : null;
    return detail ? wrongForm(detail) : ok;
  }

  const groupExp = parseUnion(expected);
  if (groupExp) {
    const got = parseUnion(input);
    if (!got) return unsure();
    if (everyMatched(groupExp, got, sameGroup)) return ok;
    // Same kind of object with different contents is a proven difference; a different notation is not.
    const shape = (g: Group[]) => g.map((x) => (x.open === '{' ? 'set' : `t${x.items.length}`)).sort().join();
    return shape(groupExp) === shape(got) ? no : unsure();
  }

  const polyExp = parsePolynomial(expected);
  if (polyExp) {
    if (normalizeExpression(expected) === normalizeExpression(input)) return ok;
    const got = parsePolynomial(input);
    if (!got) return unsure();
    if (!polyEqual(polyExp, got)) return no;
    if (![...polyExp.keys()].some(Boolean)) return unsure('form-expression');
    const fExp = factorization(expected);
    if (fExp !== null && hasParentheses(expected)) return factorization(input) === fExp ? ok : unsure('form-expression');
    return hasParentheses(expected) === hasParentheses(input) ? ok : unsure('form-expression');
  }
  return samePlainText ? ok : unsure();
}

export function checkAnswer(q: Checkable, rawInput: string): CheckResult {
  const input = rawInput.trim();
  if (!input) return invalid('empty');
  if (input.length > MAX_ANSWER_LENGTH) return invalid('unsupported');
  return q.answerMode === 'rational' ? checkRational(q, input) : checkReviewable(q, input);
}

/**
 * Whether the checker can prove some answers wrong for this item. When it cannot, a non-matching answer is only ever
 * "unverified" and the learner compares it with the supplied solution (or the mentor grades it).
 */
const PROBES = ['987654', '{987654}', '(987654,1)', '(987654,1,1)', '(987654,∞)', '(−∞,987654)∪(987655,∞)', 'x>987654', 'a>987654', '987654x', '987654C', '987654:1', '1 մնացորդ 987654', ...VOCABULARY.flat()];
export function isAutoCheckable(q: Checkable): boolean {
  return q.answerMode === 'rational' || PROBES.some((p) => checkReviewable(q, p).verdict === 'incorrect');
}

/** Prompt identity used to decide that a question has already been seen, whatever its ID. */
export function normalizePrompt(question: string): string { return normalizeText(question).replace(/\s+/g, ''); }
