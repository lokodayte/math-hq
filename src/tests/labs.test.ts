import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GROUPS, LESSON_LABS } from '../visuals/catalog.ts';
import * as m from '../visuals/math.ts';
import hy from '../i18n/hy.json';

const near = (a: number, b: number, d = 9) => expect(a).toBeCloseTo(b, d);
describe('laboratory: numbers', () => {
  it('adds and subtracts every small pair of fractions exactly', () => {
    for (let b = 1; b <= 12; b++) for (let d = 1; d <= 12; d++) for (let a = 0; a <= b; a++) for (let c = 0; c <= d; c++) for (const op of [1, -1] as const) {
      const r = m.combine(a, b, c, d, op);
      expect(r.n * b * d).toBe(r.d * (a * d + op * c * b)); expect(Number.isInteger(r.x) && Number.isInteger(r.y)).toBe(true); expect(m.gcd(r.n, r.d) === 1 || r.n === 0).toBe(true);
    }
  });
  it('finds gcd, lcm and reduced forms at the edges', () => { expect(m.gcd(0, 5)).toBe(5); expect(m.lcm(4, 6)).toBe(12); expect(m.lcm(0, 6)).toBe(0); expect(m.reduce(-6, -8)).toEqual({ n: 3, d: 4 }); expect(m.reduce(3, -9)).toEqual({ n: -1, d: 3 }); expect(m.reduce(0, 7)).toEqual({ n: 0, d: 1 }); });
  it('divides with a remainder smaller than the divisor', () => { for (let a = 0; a <= 60; a++) for (let b = 1; b <= 12; b++) { const { q, r } = m.divide(a, b); expect(q * b + r).toBe(a); expect(r).toBeGreaterThanOrEqual(0); expect(r).toBeLessThan(b); } });
  it('rounds halves up', () => { expect(m.roundTo(45, 10)).toBe(50); expect(m.roundTo(44, 10)).toBe(40); expect(m.roundTo(2500, 1000)).toBe(3000); expect(m.roundTo(0, 100)).toBe(0); });
  it('factors into primes', () => { expect(m.primeFactors(360)).toEqual([2, 2, 2, 3, 3, 5]); expect(m.primeFactors(97)).toEqual([97]); expect(m.primeFactors(1)).toEqual([]); });
});
describe('laboratory: algebra', () => {
  it('recognises one, no and infinitely many common points', () => { expect(m.meet(1, 1, -1, 3)).toEqual({ kind: 'one', x: 1, y: 2 }); expect(m.meet(2, 1, 2, 3).kind).toBe('none'); expect(m.meet(2, 1, 2, 1).kind).toBe('many'); });
  it('solves quadratics, including the boundary D = 0', () => { expect(m.quadratic(1, -2, -3)).toEqual({ d: 16, roots: [-1, 3] }); expect(m.quadratic(-1, 2, 3).roots).toEqual([-1, 3]); expect(m.quadratic(1, -4, 4).roots).toEqual([2]); expect(m.quadratic(1, 0, 1).roots).toEqual([]); expect(m.quadratic(0, 2, -6).roots).toEqual([3]); expect(m.quadratic(0, 0, 5).roots).toEqual([]); });
  it('agrees with direct substitution for every quadratic inequality offered', () => {
    for (const a of [-3, -2, -1, 1, 2, 3]) for (let b = -6; b <= 6; b++) for (let c = -6; c <= 6; c++) { const kind = m.quadGreater(a, b, c), { roots } = m.quadratic(a, b, c); for (let x = -9.93; x < 10; x += 0.61) { const yes = a * x * x + b * x + c > 0, told = kind === 'all' ? true : kind === 'none' ? false : kind === 'except' ? Math.abs(x - roots[0]!) > 1e-9 : kind === 'outside' ? x < roots[0]! || x > roots[1]! : x > roots[0]! && x < roots[1]!; expect(told).toBe(yes); } }
  });
  it('turns a linear inequality round for a negative coefficient', () => { expect(m.linearGreater(-2, 6)).toEqual({ kind: 'left', at: 3 }); expect(m.linearGreater(2, -6)).toEqual({ kind: 'right', at: 3 }); expect(m.linearGreater(0, 1)).toEqual({ kind: 'all' }); expect(m.linearGreater(0, 0)).toEqual({ kind: 'none' }); });
});
describe('laboratory: geometry', () => {
  const sq = [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 2 }, { x: 0, y: 2 }];
  it('measures polygons', () => { expect(m.area(sq)).toBe(4); expect(m.perimeter(sq)).toBe(8); expect(m.area([{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }])).toBe(0); near(m.angleAt({ x: 1, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 3 }), 90); expect(m.angleAt({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 1 })).toBe(0); });
  it('gives triangle angles that add up to 180°', () => { const [a, b, c] = [{ x: -4, y: -3 }, { x: 5, y: -2 }, { x: 1, y: 6 }] as const; near(m.angleAt(b!, a!, c!) + m.angleAt(a!, b!, c!) + m.angleAt(a!, c!, b!), 180); });
  it('names angles at the boundaries', () => { expect([0, 89, 90, 91, 179, 180, 181, 360].map(m.angleKind)).toEqual(['zero', 'acute', 'right', 'obtuse', 'obtuse', 'straight', 'reflex', 'full']); });
  it('knows when three sides close', () => { expect(m.triangleExists(3, 4, 5)).toBe(true); expect(m.triangleExists(1, 2, 3)).toBe(false); expect(m.triangleExists(1, 2, 4)).toBe(false); expect(m.triangleExists(0, 2, 2)).toBe(false); });
  it('uses the most special quadrilateral name', () => {
    const q = (...v: [number, number][]) => m.quadKind(v.map(([x, y]) => ({ x, y })));
    expect(q([0, 0], [2, 0], [2, 2], [0, 2])).toBe('square'); expect(q([0, 0], [3, 0], [3, 2], [0, 2])).toBe('rectangle'); expect(q([0, -4], [3, 0], [0, 4], [-3, 0])).toBe('rhombus'); expect(q([0, -3], [3, 0], [0, 3], [-3, 0])).toBe('square'); expect(q([0, 0], [4, 0], [5, 2], [1, 2])).toBe('parallelogram'); expect(q([0, 0], [6, 0], [4, 2], [1, 2])).toBe('trapezium'); expect(q([0, 0], [6, 0], [5, 4], [1, 2])).toBe('other');
  });
  it('keeps lengths under turns and reflections', () => { const p = { x: 3, y: -2 }; expect(m.rotate(p, 90)).toEqual({ x: 2, y: 3 }); expect(m.rotate(p, 360)).toEqual(p); near(m.dist(m.rotate(p, 37), { x: 0, y: 0 }), Math.sqrt(13)); expect(m.reflect(p, 'x')).toEqual({ x: 3, y: 2 }); expect(m.reflect(p, 'y')).toEqual({ x: -3, y: -2 }); expect(m.reflect(p, 'o')).toEqual({ x: -3, y: 2 }); });
  it('computes solids', () => { expect(m.solid('box', 2, 5)).toMatchObject({ volume: 20, surface: 48 }); near(m.solid('pyramid', 6, 4).surface, 96); near(m.solid('pyramid', 6, 4).volume, 48); expect(m.solid('cylinder', 3, 5)).toMatchObject({ volume: 45, surface: 48 }); near(m.solid('cone', 3, 4).surface, 24); near(m.solid('cone', 3, 4).volume, 12); expect(m.solid('sphere', 3, 1)).toMatchObject({ volume: 36, surface: 36 }); });
  it('applies the cosine rule', () => { near(m.cosineSide(3, 4, 90), 5); near(m.cosineSide(3, 4, 180), 7); near(m.cosineSide(3, 3, 0), 0); });
});
describe('laboratory: trigonometry and analysis', () => {
  it('is exact at right angles and matches the library elsewhere', () => { for (let d = -720; d <= 720; d += 15) { near(m.sinD(d), Math.sin(m.rad(d))); near(m.cosD(d), Math.cos(m.rad(d))); } expect(m.sinD(180)).toBe(0); expect(m.tanD(90)).toBeNull(); expect(m.tanD(270)).toBeNull(); near(m.tanD(45)!, 1); });
  it('writes multiples of π', () => { expect([0, 30, 180, 270, 360, -90, 720].map(m.piText)).toEqual(['0', 'π/6', 'π', '3π/2', '2π', '−π/2', '4π']); });
  it('sums progressions, with q = 1 and |q| ≥ 1', () => { expect(m.geometricSum(3, 1, 5)).toBe(15); expect(m.geometricSum(1, 2, 5)).toBe(31); expect(m.geometricLimit(1, 0.5)).toBe(2); expect(m.geometricLimit(1, 1)).toBeNull(); expect(m.geometricLimit(1, -1)).toBeNull(); });
  it('approaches the tangent and the integral', () => { const f = (x: number) => x * x / 4; near(m.slope(f, 2, 0.001), 1, 3); near(m.riemann(f, 0, 4, 4000), 16 / 3, 2); near(m.riemann(f, 0, 4, 100, 'mid'), 16 / 3, 3); expect(m.riemann(f, 0, 4, 4, 'left')).toBeLessThan(16 / 3); expect(m.riemann(f, 0, 4, 4, 'right')).toBeGreaterThan(16 / 3); });
  it('locates the extrema of the cubic', () => { expect(m.cubicExtrema(2)).toEqual({ max: -2, min: 2 }); expect(m.cubicExtrema(0)).toBeNull(); expect(m.cubicExtrema(-1)).toBeNull(); });
});
describe('laboratory: data', () => {
  it('summarises values', () => { expect(m.mean([2, 4, 9])).toBe(5); expect(m.median([9, 1, 5])).toBe(5); expect(m.median([1, 2, 3, 10])).toBe(2.5); expect(m.modes([1, 1, 2, 2, 3])).toEqual([1, 2]); expect(m.modes([1, 2, 3])).toEqual([]); expect(m.modes([4, 4])).toEqual([4]); expect(m.variance([2, 4, 4, 4, 5, 5, 7, 9])).toBe(4); });
  it('puts boundary values into exactly one interval', () => { expect(m.histogram([0, 5, 10, 20], 0, 20, 10)).toEqual([2, 2]); const v = Array.from({ length: 51 }, (_, i) => i); for (const w of [5, 10, 15, 20, 25]) expect(m.histogram(v, 0, 50, w).reduce((a, b) => a + b)).toBe(51); });
  it('repeats an experiment for the same seed and tends to the true chances', () => { expect(m.rollDice(50, 2, 7)).toEqual(m.rollDice(50, 2, 7)); const r = m.rollDice(60000, 2, 3); for (let k = 2; k <= 12; k++) near(r.filter((x) => x === k).length / r.length, m.diceChance(k, 2), 1.9); expect(Array.from({ length: 11 }, (_, i) => m.diceChance(i + 2, 2)).reduce((a, b) => a + b)).toBeCloseTo(1); expect(m.diceChance(1, 2)).toBe(0); expect(m.diceChance(7, 1)).toBe(0); });
  it('integrates the normal curve', () => { near(m.normalBetween(-1, 1), 0.6827, 4); near(m.normalBetween(-1.96, 1.96), 0.95, 3); expect(m.normalBetween(1, 1)).toBe(0); near(m.normalBetween(1, 3, 2, 1), 0.6827, 4); });
  it('counts choices like Pascal’s triangle', () => { for (let n = 1; n < 20; n++) for (let k = 1; k < n; k++) expect(m.choose(n, k)).toBe(m.choose(n - 1, k - 1) + m.choose(n - 1, k)); expect(m.choose(5, 6)).toBe(0); expect(m.choose(0, 0)).toBe(1); });
  it('fits a line, or says it cannot', () => { const f = m.fitLine([{ x: 0, y: 1 }, { x: 1, y: 3 }, { x: 2, y: 5 }])!; near(f.k, 2); near(f.b, 1); near(f.r, 1); expect(m.fitLine([{ x: 1, y: 0 }, { x: 1, y: 4 }])).toBeNull(); expect(m.fitLine([{ x: 0, y: 2 }, { x: 4, y: 2 }])!.r).toBe(0); });
});
describe('laboratory catalogue', () => {
  const lessons = new Set((JSON.parse(readFileSync('content/curriculum.json', 'utf8')) as { id: string }[]).map((l) => l.id)), ids = Object.values(GROUPS).flat() as string[];
  it('links only existing pictures to existing lessons, and every picture to some lesson', () => { for (const [l, v] of Object.entries(LESSON_LABS)) { expect(lessons.has(l), l).toBe(true); for (const id of v) expect(ids).toContain(id); } for (const id of ids) { expect(Object.values(LESSON_LABS).flat(), id).toContain(id); expect(hy).toHaveProperty(`labt_${id}`); } expect(new Set(ids).size).toBe(ids.length); });
});
