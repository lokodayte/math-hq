import { add, div, eq, mul, neg, parseNumber, rational, sub, toNumber, type Rational } from './rational.ts';
import { MODELED_LESSONS, modelExpected } from './misconceptions.ts';
import type { Question } from './types.ts';
import type { Content } from '../data/content.ts';
import { questionFingerprint, type ContentUpdate } from '../data/issues.ts';

/** Independent recalculation of generated answers, and plausibility checks of the data they are built from. Used by tests, by the content script and before any import. */
const R = (n: number | bigint, d: number | bigint = 1) => rational(n, d);
const powN = (a: Rational, n: number) => { let r = R(1); for (let i = 0; i < n; i++) r = mul(r, a); return r; };
const choose = (n: number, k: number) => { let r = R(1); for (let i = 1; i <= k; i++) r = div(mul(r, R(n - k + i)), R(i)); return r; };
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
const root = (n: number) => { const r = Math.round(Math.sqrt(n)); return r * r === n ? R(r) : null; };
const num = (s: string) => parseNumber(s.replace('−', '-'))!.value;
type Rule = [RegExp, (m: Rational[], raw: string[]) => Rational | null];
const n = (r: Rational) => toNumber(r);
const PLACE: Record<string, number> = { միավորների: 1, տասնավորների: 10, հարյուրավորների: 100, հազարավորների: 1000 };

const RULES: Record<string, Rule[]> = {
  'n4-place': [[/^(\d+) թվի (\S+) կարգի/, (m, raw) => { const p = PLACE[raw[1]!]; return p ? R(Math.floor(n(m[0]!) / p) % 10 * p) : null; }]],
  'n4-add': [[/^(\d+)\+(\d+)=/, ([a, b]) => add(a!, b!)], [/^(\d+)[−-](\d+)=/, ([a, b]) => sub(a!, b!)]],
  'n4-mul': [[/^(\d+)×(\d+)=/, ([a, b]) => mul(a!, b!)]],
  'n4-div': [[/^(\d+)÷(\d+)=/, ([a, b]) => div(a!, b!)]],
  'n4-round': [[/^(\d+)-ը կլորացրո՛ւ մինչև մոտակա (\S+?)։/, (m, raw) => { const p = { տասնյակ: 10, հարյուրյակ: 100, հազարյակ: 1000 }[raw[1]!]; return p ? R(Math.floor(n(m[0]!) / p + 0.5) * p) : null; }]],
  'g4-line': [[/A\((\d+)\), B\((\d+)\)/, ([a, b]) => R(Math.abs(n(b!) - n(a!)))]],
  'w4-motion': [[/(\d+) կմ\/ժ հաստատուն արագությամբ շարժվում է (\d+) ժամ/, ([v, h]) => mul(v!, h!)]],
  'd4-data': [[/կարդացել են (\d+), (\d+), (\d+) էջ/, ([a, b, c]) => add(add(a!, b!), c!)]],
  'n4-divis': [[/^(\d+)-ը (\d+)-ի բաժանելիս/, ([a, b]) => R(n(a!) % n(b!))]],
  'n5-gcd': [[/ԱՓԸԲ\((\d+),(\d+)\)/, ([a, b]) => R(n(a!) * n(b!) / gcd(n(a!), n(b!)))], [/ԱԸԲ\((\d+),(\d+)\)/, ([a, b]) => R(gcd(n(a!), n(b!)))]],
  'n5-frac': [[/Կրճատի՛ր (\d+)\/(\d+)/, ([a, b]) => div(a!, b!)]],
  'n5-mixed': [[/^(\d+) (\d+)\/(\d+) խառը/, ([a, b, c]) => add(a!, div(b!, c!))]],
  'g5-circle': [[/տրամագիծը (\d+) սմ/, ([d]) => div(d!, R(2))]],
  'g5-angle': [[/Փռված անկյունը բաժանված է (\d+)°/, ([a]) => sub(R(180), a!)]],
  'g5-volume': [[/չափերն են (\d+), (\d+), (\d+) սմ/, ([a, b, c]) => mul(mul(a!, b!), c!)]],
  'n5-mixedops': [[/^(\d+) (\d+)\/(\d+)\+(\d+) (\d+)\/(\d+)=/, ([a, b, c, d, e, f]) => add(add(a!, div(b!, c!)), add(d!, div(e!, f!)))]],
  'n6-dec': [[/^(\d+,\d+)\+(\d+,\d+)=/, ([a, b]) => add(a!, b!)], [/^(\d+,\d+)[−-](\d+,\d+)=/, ([a, b]) => sub(a!, b!)]],
  'n6-int': [[/Գտի՛ր ([−-]?\d+)-ի հակադիրը/, ([a]) => neg(a!)]],
  'n6-rational': [[/\(([−-]?\d+\/\d+)\) \+ \(([−-]?\d+\/\d+)\)/, ([a, b]) => add(a!, b!)], [/\(([−-]?\d+\/\d+)\) − \(([−-]?\d+\/\d+)\)/, ([a, b]) => sub(a!, b!)]],
  'n6-prop': [[/^(\d+) կգ ապրանքն արժե (\d+) դրամ։ Որքա՞ն կարժենա (\d+) կգ/, ([a, b, c]) => mul(div(b!, a!), c!)]],
  'n6-decround': [[/^(\d+,\d+)-ը կլորացրո՛ւ մինչև հարյուրերորդականներ/, ([a]) => { const x = mul(a!, R(100)); return R((x.n * 2n + x.d) / (x.d * 2n), 100n); }]],
  'w6-share': [[/^(\d+) դրամը բաժանել են (\d+):(\d+)/, ([t, a, b]) => mul(div(t!, add(a!, b!)), a!)]],
  'a7-monom': [[/^(\d+)x²y միանդամը բազմապատկել են (\d+)xy²/, ([a, b]) => mul(a!, b!)]],
  'a7-poly': [[/^\(x\+(\d+)\)\(x\+(\d+)\)/, ([a, b]) => add(a!, b!)]],
  'a7-word': [[/գումարը (\d+) է/, ([s]) => div(sub(s!, R(1)), R(2))]],
  'g7-tri': [[/A անկյունը (\d+)° է/, ([a]) => div(a!, R(2))]],
  'a8-root': [[/^√(\d+)=/, ([a]) => root(n(a!))]],
  'a8-quad': [[/^x²−(\d+)x\+(\d+)=0 հավասարման մեծագույն/, ([b, c]) => { const d = root(n(b!) ** 2 - 4 * n(c!)); return d && div(add(b!, d), R(2)); }]],
  'a8-vieta': [[/^x²−\d+x\+(\d+)=0 հավասարման արմատների արտադրյալը/, ([c]) => c!]],
  'g8-quad': [[/հիմքերն են (\d+) և (\d+) սմ/, ([a, b]) => div(add(a!, b!), R(2))]],
  'g8-coordinate': [[/^A\((\d+),(\d+)\) և B\((\d+),(\d+)\)/, ([a, b, c, d]) => root((n(c!) - n(a!)) ** 2 + (n(d!) - n(b!)) ** 2)]],
  'd8-geoprob': [[/(\d+) սմ հատվածի (\d+) սմ մասում/, ([a, b]) => div(b!, a!)]],
  'a9-rateq': [[/^(\d+)\/\(x−(\d+)\)=(\d+)/, ([a, b, c]) => add(b!, div(a!, c!))]],
  'a9-poldiv': [[/P\(x\)=x²\+(\d+)x\+(\d+)։ P\(x\)-ը x−(\d+)/, ([b, c, r]) => add(add(mul(r!, r!), mul(b!, r!)), c!)]],
  'd9-var': [[/Գտի՛ր (\d+) և (\d+) տվյալների/, ([a, b]) => { const h = div(sub(b!, a!), R(2)); return mul(h, h); }]],
  'd9-prob': [[/P\(A\)=(\d+\/\d+), P\(B\)=(\d+\/\d+)/, ([a, b]) => mul(a!, b!)]],
  'g9-tangent': [[/հատվածներն են (\d+) և (\d+), մյուսի հատվածներից մեկը՝ (\d+)/, ([a, b, c]) => div(mul(a!, b!), c!)]],
  'g9-heron': [[/կիսապարագիծը (\d+) է, մակերեսը (\d+)/, ([p, s]) => div(s!, p!)]],
  'a10-roots': [[/^\((\d+)\)\^\((\d+)\/(\d+)\)/, ([a, p, q]) => { const r = Math.round(n(a!) ** (1 / n(q!))); return r ** n(q!) === n(a!) ? powN(R(r), n(p!)) : null; }]],
  'a10-rad': [[/f\(x\)=x\^\(−2\)։ Գտի՛ր f\((\d+)\)/, ([a]) => div(R(1), mul(a!, a!))]],
  'a10-radian': [[/^(\d+)°-ը քանի՞ π/, ([a]) => div(a!, R(180))]],
  'g10-perp': [[/հեռավորությունը (\d+) է, թեքը՝ (\d+)/, ([a, b]) => root(n(b!) ** 2 - n(a!) ** 2)]],
  'g10-3d': [[/^\(([−-]?\d+),([−-]?\d+),([−-]?\d+)\) և \(([−-]?\d+),([−-]?\d+),([−-]?\d+)\)/, ([a, b, c, d, e, f]) => add(add(mul(a!, d!), mul(b!, e!)), mul(c!, f!))]],
  'a11-exp': [[/^(\d+)\^x=(\d+)/, ([a, b]) => { for (let k = 0; k < 40; k++) if (n(a!) ** k === n(b!)) return R(k); return null; }]],
  'a11-log': [[/^log հիմք (\d+) \((\d+)\)/, ([a, b]) => { for (let k = 0; k < 40; k++) if (n(a!) ** k === n(b!)) return R(k); return null; }]],
  'a11-logeq': [[/^log հիմք (\d+) \(x−(\d+)\)=(\d+)/, ([a, b, c]) => add(b!, powN(a!, n(c!)))]],
  'a11-limit': [[/^lim x→(\d+) \((\d+)x\+(\d+)\)/, ([a, k, b]) => add(mul(a!, k!), b!)]],
  'a11-extrema': [[/^f\(x\)=x²−(\d+)x/, ([b]) => div(b!, R(2))]],
  'd11-count': [[/Կա (\d+) վերնաշապիկ և (\d+) տաբատ/, ([a, b]) => mul(a!, b!)]],
  'd11-corr': [[/y=(\d+)x\+(\d+) է։ Կանխատեսի՛ր y-ը x=(\d+)/, ([k, b, x]) => add(mul(k!, x!), b!)]],
  'g11-prism': [[/պարագիծը (\d+) սմ է, բարձրությունը՝ (\d+)/, ([p, h]) => mul(p!, h!)]],
  'a12-integral': [[/^∫ (\d+)x\^\((\d+)\) dx/, ([a, k]) => div(a!, add(k!, R(1)))]],
  'a12-defint': [[/^∫₀\^(\d+) (\d+) dx/, ([b, c]) => mul(b!, c!)]],
  'd12-comb': [[/^(\d+) հոգուց (\d+) հոգանոց/, ([a, b]) => choose(n(a!), n(b!))]],
  'd12-sets': [[/ունի (\d+), B բազմությունը՝ (\d+) տարր/, ([a, b]) => mul(a!, b!)]],
  'd12-binomial': [[/^\(x\+1\)\^(\d+) բացվածքում x\^(\d+)/, ([a, b]) => choose(n(a!), n(b!))]],
  'd12-normal': [[/μ=(\d+), σ=(\d+), x=(\d+)/, ([m, s, x]) => div(sub(x!, m!), s!)]],
  'g12-rotvol': [[/շառավիղը (\d+) է, բարձրությունը՝ (\d+)/, ([r, h]) => mul(mul(r!, r!), h!)]],
};
/** The correct value recalculated from the wording alone; null when the wording is not one of the known generated forms. */
export function recompute(q: Pick<Question, 'lessonId' | 'question'>): Rational | null {
  if (MODELED_LESSONS.includes(q.lessonId)) return modelExpected(q.lessonId, q.question);
  for (const [re, f] of RULES[q.lessonId] ?? []) {
    const m = re.exec(q.question);
    if (m) { const raw = m.slice(1); return f(raw.map((x) => (/^[−-]?\d+([,/]\d+)?$/.test(x) ? num(x) : R(0))), raw); }
  }
  return null;
}

export type Defect = 'wrong-key' | 'impossible-triangle' | 'misleading-hint' | 'impossible-angle' | 'impossible-length' | 'impossible-probability';
/** Finds questions whose data cannot exist or whose hint belongs to another operation. Unusual but possible values are not defects. */
export function findDefects(q: Question): Defect[] {
  const out: Defect[] = [], value = recompute(q), key = parseNumber(q.answer), g = (re: RegExp) => re.exec(q.question)?.slice(1).map(Number);
  if (value && key && !eq(value, key.value)) out.push('wrong-key');
  if (q.lessonId === 'g9-heron') { const m = g(/կիսապարագիծը (\d+) է, մակերեսը (\d+)/); if (m && m[1]! > (m[0]! ** 2) / (3 * Math.sqrt(3))) out.push('impossible-triangle'); }
  if (q.lessonId === 'n5-fmul' && /×/.test(q.question) && !/÷/.test(q.question) && /^Բաժանման դեպքում/.test(q.hint)) out.push('misleading-hint');
  if (q.lessonId === 'g7-par') { const m = g(/երկուսն են (\d+)° և (\d+)°/); if (m && m[0]! + m[1]! >= 180) out.push('impossible-angle'); }
  if (q.lessonId === 'g7-tri') { const m = g(/A անկյունը (\d+)°/); if (m && m[0]! >= 180) out.push('impossible-angle'); }
  if (q.lessonId === 'g9-circle') { const m = g(/չափը (\d+)°/); if (m && m[0]! >= 360) out.push('impossible-angle'); }
  if (q.lessonId === 'g10-perp') { const m = g(/հեռավորությունը (\d+) է, թեքը՝ (\d+)/); if (m && m[0]! > m[1]!) out.push('impossible-length'); }
  if (q.lessonId === 'd8-geoprob' || q.lessonId === 'd9-prob' || q.lessonId === 'd6-prob') { if (key && (toNumber(key.value) < 0 || toNumber(key.value) > 1)) out.push('impossible-probability'); }
  return out;
}

/** Everything that must hold before a reviewed correction or addition may enter the question bank. */
export function checkUpdate(c: Content, u: ContentUpdate, hash: (text: string) => string, accepts: (q: Question) => boolean): string[] {
  const out: string[] = [], say = (x: string) => out.push(`${u.id ?? '(no id)'}: ${x}`);
  const text = (k: 'id' | 'question' | 'answer' | 'solution' | 'hint' | 'reviewedBy' | 'reviewedOn' | 'version') => { if (typeof u[k] !== 'string' || !u[k].trim()) say(`${k} is missing`); };
  (['id', 'question', 'answer', 'solution', 'hint', 'reviewedBy', 'reviewedOn', 'version'] as const).forEach(text);
  if (out.length) return out;
  if (!/^[a-z0-9-]{4,60}$/.test(u.id)) say('the id may contain only small Latin letters, digits and hyphens');
  if (c.question.has(u.id)) say('the id is already used; a changed question always needs a new id');
  if (!c.lesson.has(u.lessonId)) say(`unknown lesson ${u.lessonId}`);
  if (!['practice', 'mastery', 'review', 'diagnostic'].includes(u.pool)) say('unknown pool');
  if (!['basic', 'standard', 'transfer'].includes(u.difficulty)) say('unknown difficulty');
  if (!['rational', 'reviewable'].includes(u.answerMode)) say('unknown answer mode');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(u.reviewedOn)) say('reviewedOn must be a date like 2027-01-31');
  if (u.version.length > 20) say('version is too long');
  if (u.replaces) {
    const old = c.question.get(u.replaces);
    if (!old || !c.quarantined.has(u.replaces)) say(`${u.replaces} is not a withdrawn question`);
    else {
      if (old.lessonId !== u.lessonId) say(`${u.replaces} belongs to another lesson`);
      if (u.originalHash !== hash(questionFingerprint(old))) say('originalHash does not match the supplied question, so this correction was written for another text');
    }
  } else if (u.originalHash) say('originalHash without replaces');
  const q: Question = { id: u.id, lessonId: u.lessonId, pool: u.pool, question: u.question, answer: u.answer, solution: u.solution, hint: u.hint, difficulty: u.difficulty, answerMode: u.answerMode };
  if (!accepts(q)) say('the app does not accept the supplied answer to its own question');
  for (const d of findDefects(q)) say(`automatic check: ${d}`);
  const same = (c.questionsByLesson.get(u.lessonId) ?? []).find((x) => x.question.replace(/\s+/g, '') === u.question.replace(/\s+/g, ''));
  if (same) say(`the same wording is already in use as ${same.id}`);
  return out;
}
