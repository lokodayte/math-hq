/**
 * Exact polynomial algebra over the rationals for a small declared grammar:
 *   sum of products of numbers, single Latin letters, parentheses and natural powers.
 * Two expressions are equal only when their expanded forms match term by term, which is a proof, not a sample.
 * Anything outside the grammar (functions, roots, division by a variable) returns null and goes to self-review.
 */
import { add, eq, mul, neg, rational, toText, type Rational } from './rational.ts';

export type Poly = Map<string, Rational>;
const SUP: Record<string, string> = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9' };
const MAX_LEN = 160, MAX_EXP = 12, MAX_TERMS = 300;

export function normalizeExpression(raw: string): string {
  return raw
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (m) => '^' + [...m].map((c) => SUP[c]).join(''))
    .replace(/[\u2212\u2012\u2013\u2014]/g, '-').replace(/[·×∙⋅*]/g, '*').replace(/÷/g, '/').replace(/(\d),(\d)/g, '$1.$2').replace(/\s+/g, '');
}

const constant = (r: Rational): Poly => (r.n === 0n ? new Map() : new Map([['', r]]));
function addPoly(a: Poly, b: Poly): Poly {
  const out = new Map(a);
  for (const [k, v] of b) {
    const s = add(out.get(k) ?? rational(0), v);
    if (s.n === 0n) out.delete(k); else out.set(k, s);
  }
  return out;
}
const negPoly = (a: Poly): Poly => new Map([...a].map(([k, v]) => [k, neg(v)]));
function mulPoly(a: Poly, b: Poly): Poly {
  let out: Poly = new Map();
  for (const [ka, va] of a) for (const [kb, vb] of b) out = addPoly(out, new Map([[[...(ka + kb)].sort().join(''), mul(va, vb)]]));
  if (out.size > MAX_TERMS) throw new Error('too large');
  return out;
}

class Parser {
  i = 0;
  /** Top-level factors, recorded so that "factor this" answers can be compared as factorizations. */
  s: string;
  constructor(s: string) { this.s = s; }
  peek() { return this.s[this.i] ?? ''; }
  sum(): Poly {
    let sign = 1;
    if (this.peek() === '-' || this.peek() === '+') sign = this.s[this.i++] === '-' ? -1 : 1;
    let acc = this.product();
    if (sign < 0) acc = negPoly(acc);
    while (this.peek() === '+' || this.peek() === '-') {
      const op = this.s[this.i++];
      const t = this.product();
      acc = addPoly(acc, op === '-' ? negPoly(t) : t);
    }
    return acc;
  }
  product(): Poly {
    let acc = this.power();
    for (;;) {
      const c = this.peek();
      if (c === '*') { this.i++; acc = mulPoly(acc, this.power()); }
      else if (c === '/') {
        this.i++;
        const d = this.power(), k = d.get('');
        if (d.size !== 1 || !k) throw new Error('only constant divisors');
        acc = mulPoly(acc, constant(rational(k.d, k.n)));
      } else if (/[a-zA-Z(]/.test(c)) acc = mulPoly(acc, this.power());
      else return acc;
    }
  }
  power(): Poly {
    const base = this.atom();
    if (this.peek() !== '^') return base;
    this.i++;
    const paren = this.peek() === '(';
    if (paren) this.i++;
    const m = /^\d+/.exec(this.s.slice(this.i));
    if (!m) throw new Error('exponent');
    this.i += m[0].length;
    if (paren && this.s[this.i++] !== ')') throw new Error('exponent');
    const e = Number(m[0]);
    if (e > MAX_EXP) throw new Error('exponent too large');
    let out = constant(rational(1));
    for (let k = 0; k < e; k++) out = mulPoly(out, base);
    return out;
  }
  atom(): Poly {
    const c = this.peek();
    if (c === '(') {
      this.i++;
      const p = this.sum();
      if (this.s[this.i++] !== ')') throw new Error('unclosed');
      return p;
    }
    const m = /^\d+(?:\.(\d+))?/.exec(this.s.slice(this.i));
    if (m) {
      this.i += m[0].length;
      return constant(rational(BigInt(m[0].replace('.', '')), 10n ** BigInt(m[1]?.length ?? 0)));
    }
    if (/[a-zA-Z]/.test(c)) { this.i++; return new Map([[c, rational(1)]]); }
    throw new Error('unexpected');
  }
}

export function parsePolynomial(raw: string): Poly | null {
  const s = normalizeExpression(raw);
  if (!s || s.length > MAX_LEN || /sin|cos|tg|tan|ln|log|lim/i.test(s) || !/^[0-9a-zA-Z+\-*/^().]+$/.test(s)) return null;
  try {
    const p = new Parser(s);
    const out = p.sum();
    return p.i === s.length ? out : null;
  } catch { return null; }
}
export function polyEqual(a: Poly, b: Poly): boolean {
  return a.size === b.size && [...a].every(([k, v]) => { const w = b.get(k); return !!w && eq(v, w); });
}
const polyKey = (p: Poly) => [...p].map(([k, v]) => `${k}:${toText(v)}`).sort().join('|');

/** Splits a product at depth 0 into canonical factors; null when the top level is a sum. */
export function factorization(raw: string): string | null {
  const s = normalizeExpression(raw);
  const parts: string[] = [];
  let depth = 0, cur = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (depth === 0 && (c === '+' || c === '-') && i > 0) return null;
    if (depth === 0 && cur && (c === '*' || (/[a-zA-Z(]/.test(c) && s[i - 1] !== '^'))) { parts.push(cur); cur = ''; if (c === '*') continue; }
    if (c === '(') depth++;
    if (c === ')') depth--;
    cur += c;
  }
  if (cur) parts.push(cur);
  let scalar = constant(rational(1));
  const keys: string[] = [];
  for (const part of parts) {
    const m = /^(.*)\^(\d+)$/.exec(part);
    const p = parsePolynomial(m ? m[1]! : part);
    if (!p) return null;
    for (let k = 0; k < (m ? Math.min(Number(m[2]), MAX_EXP) : 1); k++) {
      if (p.size === 1 && p.has('')) scalar = mulPoly(scalar, p); else keys.push(polyKey(p));
    }
  }
  return [polyKey(scalar), ...keys.sort()].join(' * ');
}
export const hasParentheses = (raw: string) => raw.includes('(');
