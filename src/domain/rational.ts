/** Exact rational arithmetic on BigInt. Denominators are always positive and fractions always reduced. */
export interface Rational { n: bigint; d: bigint }

const abs = (x: bigint) => (x < 0n ? -x : x);
export function gcd(a: bigint, b: bigint): bigint {
  a = abs(a); b = abs(b);
  while (b) [a, b] = [b, a % b];
  return a;
}
export function rational(n: bigint | number, d: bigint | number = 1n): Rational {
  let nn = BigInt(n), dd = BigInt(d);
  if (dd === 0n) throw new RangeError('zero denominator');
  if (dd < 0n) { nn = -nn; dd = -dd; }
  const g = gcd(nn, dd) || 1n;
  return { n: nn / g, d: dd / g };
}
export const add = (a: Rational, b: Rational) => rational(a.n * b.d + b.n * a.d, a.d * b.d);
export const sub = (a: Rational, b: Rational) => rational(a.n * b.d - b.n * a.d, a.d * b.d);
export const mul = (a: Rational, b: Rational) => rational(a.n * b.n, a.d * b.d);
export const div = (a: Rational, b: Rational) => rational(a.n * b.d, a.d * b.n);
export const neg = (a: Rational): Rational => ({ n: -a.n, d: a.d });
export const eq = (a: Rational, b: Rational) => a.n === b.n && a.d === b.d;
export const cmp = (a: Rational, b: Rational) => { const x = a.n * b.d - b.n * a.d; return x < 0n ? -1 : x > 0n ? 1 : 0; };
export const toNumber = (a: Rational) => Number(a.n) / Number(a.d);
export const toText = (a: Rational) => (a.d === 1n ? `${a.n}` : `${a.n}/${a.d}`);

/** Decimal text with the Armenian comma when the expansion is finite, otherwise null. */
export function toDecimal(a: Rational): string | null {
  let d = a.d, digits = 0;
  while (d % 10n === 0n) { d /= 10n; digits++; }
  while (d % 2n === 0n) { d /= 2n; digits++; }
  while (d % 5n === 0n) { d /= 5n; digits++; }
  if (d !== 1n || digits > 8) return null;
  const s = (abs(a.n) * 10n ** BigInt(digits) / a.d).toString().padStart(digits + 1, '0');
  const body = digits ? `${s.slice(0, -digits)},${s.slice(-digits).replace(/0+$/, '')}`.replace(/,$/, '') : s;
  return (a.n < 0n ? '−' : '') + body;
}

export type NumberForm = 'integer' | 'decimal' | 'fraction' | 'mixed';
export interface ParsedNumber { value: Rational; form: NumberForm; reduced: boolean; numerator?: bigint; denominator?: bigint }

const MAX_DIGITS = 40;
export function normalizeMinus(s: string): string { return s.replace(/[\u2212\u2012\u2013\u2014\uFE63\uFF0D]/g, '-'); }

/**
 * Accepts: integers, finite decimals (comma or dot), a/b, and mixed numbers "3 2/5".
 * Rejects everything else (expressions, exponents, thousands separators, 1/0) by returning null.
 */
export function parseNumber(raw: string): ParsedNumber | null {
  const s = normalizeMinus(raw).replace(/\u2044|\u2215/g, '/').trim().replace(/\s+/g, ' ').replace(/^([+-]) /, '$1').replace(/ ?\/ ?/g, '/');
  if (!s || s.replace(/\D/g, '').length > MAX_DIGITS) return null;
  let m = /^([+-]?)(\d+)$/.exec(s);
  const sign = (t: string) => (t === '-' ? -1n : 1n);
  if (m) return { value: rational(sign(m[1]!) * BigInt(m[2]!)), form: 'integer', reduced: true };
  m = /^([+-]?)(\d+)[.,](\d+)$/.exec(s);
  if (m) return { value: rational(sign(m[1]!) * BigInt(m[2]! + m[3]!), 10n ** BigInt(m[3]!.length)), form: 'decimal', reduced: true };
  m = /^([+-]?)(\d+)\/([+-]?)(\d+)$/.exec(s);
  if (m) {
    const n = BigInt(m[2]!), d = BigInt(m[4]!);
    if (d === 0n) return null;
    return { value: rational(sign(m[1]!) * sign(m[3]!) * n, d), form: 'fraction', reduced: gcd(n, d) === 1n && d !== 1n, numerator: n, denominator: d };
  }
  m = /^([+-]?)(\d+) (\d+)\/(\d+)$/.exec(s);
  if (m) {
    const w = BigInt(m[2]!), n = BigInt(m[3]!), d = BigInt(m[4]!);
    if (d === 0n || n >= d) return null;
    return { value: rational(sign(m[1]!) * (w * d + n), d), form: 'mixed', reduced: gcd(n, d) === 1n, numerator: n, denominator: d };
  }
  return null;
}
