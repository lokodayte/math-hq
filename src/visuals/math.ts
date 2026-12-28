/** Every number a laboratory shows is computed here, apart from the drawing, so that it can be tested by itself. */
export type Pt = { x: number; y: number };
export const gcd = (a: number, b: number): number => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a; };
export const lcm = (a: number, b: number) => (a && b ? Math.abs(a * b) / gcd(a, b) : 0);
export const reduce = (n: number, d: number) => { const g = gcd(n, d) || 1, s = d < 0 ? -1 : 1; return { n: (s * n) / g, d: (s * d) / g }; };
/** Both fractions over the least common denominator, and the reduced result. */
export function combine(a: number, b: number, c: number, d: number, op: 1 | -1) { const common = lcm(b, d), x = (a * common) / b, y = (c * common) / d, total = x + op * y; return { common, x, y, total, ...reduce(total, common) }; }
export const divide = (a: number, b: number) => ({ q: Math.floor(a / b), r: a % b });
/** School rounding of a non-negative number: exactly half goes up. */
export const roundTo = (v: number, unit: number) => Math.floor(v / unit + 0.5) * unit;
export const primeFactors = (n: number): number[] => { const out: number[] = []; for (let p = 2; p * p <= n; p++) while (n % p === 0) { out.push(p); n /= p; } if (n > 1) out.push(n); return out; };

/* ---------- equations ---------- */
export type Solved = { kind: 'one'; x: number; y: number } | { kind: 'none' } | { kind: 'many' };
/** Lines y = k₁x + b₁ and y = k₂x + b₂. */
export const meet = (k1: number, b1: number, k2: number, b2: number): Solved => (k1 === k2 ? { kind: b1 === b2 ? 'many' : 'none' } : { kind: 'one', x: (b2 - b1) / (k1 - k2), y: k1 * ((b2 - b1) / (k1 - k2)) + b1 });
export function quadratic(a: number, b: number, c: number): { d: number; roots: number[] } { const d = b * b - 4 * a * c; return { d, roots: a === 0 ? (b === 0 ? [] : [-c / b]) : d < 0 ? [] : d === 0 ? [-b / (2 * a)] : [(-b - Math.sqrt(d)) / (2 * a), (-b + Math.sqrt(d)) / (2 * a)].sort((x, y) => x - y) }; }
/** Solution set of kx + b > 0. */
export const linearGreater = (k: number, b: number): { kind: 'right' | 'left'; at: number } | { kind: 'all' | 'none' } => (k === 0 ? { kind: b > 0 ? 'all' : 'none' } : { kind: k > 0 ? 'right' : 'left', at: -b / k });
/** Where ax² + bx + c > 0, for a ≠ 0. */
export function quadGreater(a: number, b: number, c: number): 'all' | 'none' | 'outside' | 'between' | 'except' { const { roots } = quadratic(a, b, c); return a > 0 ? (roots.length === 2 ? 'outside' : roots.length ? 'except' : 'all') : roots.length === 2 ? 'between' : 'none'; }

/* ---------- plane geometry ---------- */
export const dist = (p: Pt, q: Pt) => Math.hypot(p.x - q.x, p.y - q.y);
export const mid = (p: Pt, q: Pt): Pt => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
export const area = (ps: Pt[]) => Math.abs(ps.reduce((s, p, i) => { const q = ps[(i + 1) % ps.length]!; return s + p.x * q.y - q.x * p.y; }, 0)) / 2;
export const perimeter = (ps: Pt[]) => ps.reduce((s, p, i) => s + dist(p, ps[(i + 1) % ps.length]!), 0);
/** Angle at `b` in degrees. Undefined points (two vertices together) give 0. */
export function angleAt(a: Pt, b: Pt, c: Pt): number { const u = { x: a.x - b.x, y: a.y - b.y }, v = { x: c.x - b.x, y: c.y - b.y }, l = Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y); return l ? (Math.acos(Math.max(-1, Math.min(1, (u.x * v.x + u.y * v.y) / l))) * 180) / Math.PI : 0; }
export const angleKind = (deg: number) => (deg === 0 ? 'zero' : deg < 90 ? 'acute' : deg === 90 ? 'right' : deg < 180 ? 'obtuse' : deg === 180 ? 'straight' : deg < 360 ? 'reflex' : 'full');
export const triangleExists = (a: number, b: number, c: number) => a > 0 && b > 0 && c > 0 && a + b > c && a + c > b && b + c > a;
/** Third side from two sides and the angle between them. */
export const cosineSide = (a: number, b: number, deg: number) => Math.sqrt(Math.max(0, a * a + b * b - 2 * a * b * Math.cos((deg * Math.PI) / 180)));
export type QuadKind = 'square' | 'rectangle' | 'rhombus' | 'parallelogram' | 'trapezium' | 'other';
/** The most special name for a convex quadrilateral given by its vertices in order. */
export function quadKind(p: Pt[]): QuadKind {
  const v = p.map((a, i) => ({ x: p[(i + 1) % 4]!.x - a.x, y: p[(i + 1) % 4]!.y - a.y })), eq = (a: number, b: number) => Math.abs(a - b) < 1e-9, cross = (a: Pt, b: Pt) => a.x * b.y - a.y * b.x, len = v.map((x) => Math.hypot(x.x, x.y));
  const par1 = eq(cross(v[0]!, v[2]!), 0), par2 = eq(cross(v[1]!, v[3]!), 0), right = eq(v[0]!.x * v[1]!.x + v[0]!.y * v[1]!.y, 0), equal = len.every((l) => eq(l, len[0]!));
  return par1 && par2 ? (right && equal ? 'square' : right ? 'rectangle' : equal ? 'rhombus' : 'parallelogram') : par1 || par2 ? 'trapezium' : 'other';
}
export const move = (p: Pt, dx: number, dy: number): Pt => ({ x: p.x + dx, y: p.y + dy });
export const reflect = (p: Pt, axis: 'x' | 'y' | 'o'): Pt => ({ x: axis === 'x' ? p.x : -p.x || 0, y: axis === 'y' ? p.y : -p.y || 0 });
export function rotate(p: Pt, deg: number): Pt { const q = ((deg % 360) + 360) % 360, [c, s] = q === 0 ? [1, 0] : q === 90 ? [0, 1] : q === 180 ? [-1, 0] : q === 270 ? [0, -1] : [Math.cos((q * Math.PI) / 180), Math.sin((q * Math.PI) / 180)]; return { x: p.x * c - p.y * s || 0, y: p.x * s + p.y * c || 0 }; }
export const dot = (a: Pt, b: Pt) => a.x * b.x + a.y * b.y;

/* ---------- solids ---------- */
export const SOLIDS = ['box', 'pyramid', 'cylinder', 'cone', 'sphere'] as const;
export type Solid = (typeof SOLIDS)[number];
/** `a` is the edge of a square base or the radius, `h` the height. Results of round solids are multiples of π. */
export function solid(kind: Solid, a: number, h: number): { volume: number; surface: number; pi: boolean } {
  switch (kind) {
    case 'box': return { volume: a * a * h, surface: 2 * a * a + 4 * a * h, pi: false };
    case 'pyramid': return { volume: (a * a * h) / 3, surface: a * a + 2 * a * Math.hypot(h, a / 2), pi: false };
    case 'cylinder': return { volume: a * a * h, surface: 2 * a * (a + h), pi: true };
    case 'cone': return { volume: (a * a * h) / 3, surface: a * (a + Math.hypot(a, h)), pi: true };
    case 'sphere': return { volume: (4 * a ** 3) / 3, surface: 4 * a * a, pi: true };
  }
}

/* ---------- trigonometry ---------- */
export const rad = (deg: number) => (deg * Math.PI) / 180;
/** Exact zeros and ones at right angles instead of floating-point dust. */
export const sinD = (deg: number) => { const d = ((deg % 360) + 360) % 360; return d % 180 === 0 ? 0 : d === 90 ? 1 : d === 270 ? -1 : d === 30 || d === 150 ? 0.5 : d === 210 || d === 330 ? -0.5 : Math.sin(rad(d)); };
export const cosD = (deg: number) => sinD(deg + 90);
export const tanD = (deg: number): number | null => (cosD(deg) === 0 ? null : sinD(deg) / cosD(deg));
export const piText = (deg: number) => { if (!deg) return '0'; const { n, d } = reduce(deg, 180); return `${n < 0 ? '−' : ''}${Math.abs(n) === 1 ? '' : Math.abs(n)}π${d === 1 ? '' : `/${d}`}`; };

/* ---------- analysis ---------- */
export const slope = (f: (x: number) => number, x: number, h: number) => (f(x + h) - f(x)) / h;
export function riemann(f: (x: number) => number, a: number, b: number, n: number, at: 'left' | 'mid' | 'right' = 'left'): number { const w = (b - a) / n, o = at === 'left' ? 0 : at === 'mid' ? 0.5 : 1; let s = 0; for (let i = 0; i < n; i++) s += f(a + (i + o) * w) * w; return s; }
export const geometricSum = (a: number, q: number, n: number) => (q === 1 ? a * n : (a * (1 - q ** n)) / (1 - q));
export const geometricLimit = (a: number, q: number): number | null => (Math.abs(q) < 1 ? a / (1 - q) : null);
/** f(x) = x³/6 − px has extrema at ±√(2p) for p > 0 and none otherwise. */
export const cubicExtrema = (p: number): { max: number; min: number } | null => (p > 0 ? { max: -Math.sqrt(2 * p), min: Math.sqrt(2 * p) } : null);

/* ---------- data ---------- */
export const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
export const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };
/** All most frequent values, or none when every value occurs equally often. */
export function modes(v: number[]): number[] { const c = new Map<number, number>(); for (const x of v) c.set(x, (c.get(x) ?? 0) + 1); const top = Math.max(...c.values()); return c.size > 1 && [...c.values()].every((n) => n === top) ? [] : [...c].filter(([, n]) => n === top).map(([x]) => x).sort((a, b) => a - b); }
export const variance = (v: number[]) => { const m = mean(v); return mean(v.map((x) => (x - m) ** 2)); };
/** Counts per interval [from + i·w, from + (i + 1)·w); the last interval also takes its right end. */
export function histogram(v: number[], from: number, to: number, w: number): number[] { const n = Math.ceil((to - from) / w), out = Array.from({ length: n }, () => 0); for (const x of v) if (x >= from && x <= to) out[Math.min(n - 1, Math.floor((x - from) / w))]!++; return out; }
/** Small repeatable generator: the same seed always gives the same experiment. */
export function random(seed: number): () => number { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let x = Math.imul(s ^ (s >>> 15), 1 | s); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; }
export const rollDice = (n: number, dice: 1 | 2, seed: number): number[] => { const r = random(seed); return Array.from({ length: n }, () => Array.from({ length: dice }, () => 1 + Math.floor(r() * 6)).reduce((a, b) => a + b, 0)); };
export const diceChance = (total: number, dice: 1 | 2) => (dice === 1 ? (total >= 1 && total <= 6 ? 1 / 6 : 0) : Math.max(0, 6 - Math.abs(total - 7)) / 36);
export const normalPdf = (x: number, m = 0, s = 1) => Math.exp(-(((x - m) / s) ** 2) / 2) / (s * Math.sqrt(2 * Math.PI));
/** Area under the normal curve by Simpson's rule; enough steps for four correct decimals. */
export function normalBetween(a: number, b: number, m = 0, s = 1): number { const n = 400, h = (b - a) / n; let t = normalPdf(a, m, s) + normalPdf(b, m, s); for (let i = 1; i < n; i++) t += (i % 2 ? 4 : 2) * normalPdf(a + i * h, m, s); return (t * h) / 3; }
export const choose = (n: number, k: number) => { if (k < 0 || k > n) return 0; let r = 1; for (let i = 1; i <= Math.min(k, n - k); i++) r = (r * (n - Math.min(k, n - k) + i)) / i; return Math.round(r); };
export function fitLine(p: Pt[]): { k: number; b: number; r: number } | null { const mx = mean(p.map((q) => q.x)), my = mean(p.map((q) => q.y)), sxy = p.reduce((s, q) => s + (q.x - mx) * (q.y - my), 0), sxx = p.reduce((s, q) => s + (q.x - mx) ** 2, 0), syy = p.reduce((s, q) => s + (q.y - my) ** 2, 0); return sxx ? { k: sxy / sxx, b: my - (sxy / sxx) * mx, r: syy ? sxy / Math.sqrt(sxx * syy) : 0 } : null; }
