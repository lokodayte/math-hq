import { describe, expect, it } from 'vitest';
import { checkAnswer, isAutoCheckable } from '../domain/checker.ts';
import { parseNumber, rational, toDecimal } from '../domain/rational.ts';
import { content, variants } from './helpers.ts';

const r = (answer: string, input: string, question = 'x=?') => checkAnswer({ question, answer, answerMode: 'rational' }, input);
const v = (answer: string, input: string, question = '') => checkAnswer({ question, answer, answerMode: 'reviewable' }, input);

describe('rational answers', () => {
  it('accepts exact equivalents', () => {
    for (const s of ['1/2', '0,5', '0.5', '2/4', ' 1 / 2 ', 'x=1/2', '−1/−2']) expect(r('1/2', s).verdict, s).toBe('correct');
    expect(r('-17/2', '−8 1/2').verdict).toBe('correct');
    expect(r('-5', '−5').verdict).toBe('correct');
    expect(r('247/25', '9,88').verdict).toBe('correct');
  });
  it('rejects malformed input without recording a wrong answer', () => {
    for (const s of ['', '   ', '1/0', '1+1', '2^3', 'abc', '1e5', 'Infinity', 'NaN', '1,2,3', '3 5/2', '--1', 'alert(1)', '<img src=x>', '9'.repeat(300)]) expect(r('1/2', s).verdict, s).toBe('invalid');
    expect(r('24', '24 սմ')).toEqual({ verdict: 'invalid', detail: 'number-only' });
  });
  it('is exact far beyond floating point', () => {
    expect(r('1/3', '0,3333333333333333').verdict).toBe('incorrect');
    expect(r('9007199254740993', '9007199254740992').verdict).toBe('incorrect');
  });
  it('enforces a form only when the prompt asks for it', () => {
    const reduce = 'Կրճատի՛ր 12/16 կոտորակը մինչև անկրճատելի տեսք։';
    expect(r('3/4', '6/8', reduce)).toEqual({ verdict: 'incorrect', detail: 'form-reduced' });
    expect(r('3/4', '3/4', reduce).verdict).toBe('correct');
    const improper = '3 3/10 խառը թիվը գրի՛ր անկանոն կոտորակով։';
    expect(r('33/10', '3 3/10', improper).detail).toBe('form-improper');
    expect(r('33/10', '33/10', improper).verdict).toBe('correct');
  });
  it('accepts every supplied key and rejects its neighbour', () => {
    for (const q of variants) {
      expect(checkAnswer(q, q.answer).verdict, q.id).toBe('correct');
      const p = parseNumber(q.answer)!;
      expect(checkAnswer(q, `${p.value.n + p.value.d}/${p.value.d}`).verdict, q.id).toBe('incorrect');
    }
  });
  it('shows finite decimals', () => {
    expect(toDecimal(rational(247, 25))).toBe('9,88');
    expect(toDecimal(rational(-1, 8))).toBe('−0,125');
    expect(toDecimal(rational(1, 3))).toBeNull();
    expect(toDecimal(rational(300))).toBe('300');
  });
});

describe('authored answers', () => {
  it('accepts every supplied key', () => { for (const l of content.lessons) for (const q of l.practice) expect(checkAnswer(q, q.answer).verdict, q.id).toBe('correct'); });
  it('distinguishes sets, ordered pairs and intervals', () => {
    expect(v('{2,3}', '{3,2}').verdict).toBe('correct');
    expect(v('{2,3}', '{2,4}').verdict).toBe('incorrect');
    expect(v('(4,3)', '(3,4)').verdict).toBe('incorrect');
    expect(v('(4,3)', '( 4 ; 3 )').verdict).toBe('correct');
    expect(v('{2,3}', '(2,3)').verdict).not.toBe('correct');
    expect(v('[0,9)', '[0,9]').verdict).toBe('incorrect');
    expect(v('(−∞,−3)∪(3,∞)', '(3,∞)∪(−∞,−3)').verdict).toBe('correct');
    expect(v('{(−3,9),(3,9)}', '{(3,9),(-3,9)}').verdict).toBe('correct');
    expect(v('∅', '{}').verdict).toBe('correct');
    // A bare comma is ambiguous between a decimal and a list.
    expect(v('{2,3}', '2,3').verdict).toBe('unverified');
  });
  it('proves polynomial identities exactly and keeps the requested form', () => {
    expect(v('x²+6x+5', '5+6x+x^2').verdict).toBe('correct');
    expect(v('x²+6x+5', 'x²+6x+4').verdict).toBe('incorrect');
    expect(v('4x(2x−3)', '(2x-3)·4x').verdict).toBe('correct');
    expect(v('4x(2x−3)', '8x²−12x')).toEqual({ verdict: 'unverified', detail: 'form-expression' });
    expect(v('4x(2x−3)', '2x(4x-6)').verdict).toBe('unverified');
    expect(v('x⁴+C', 'x^4').verdict).toBe('incorrect');
    expect(v('x⁴+C', 'C+x⁴').verdict).toBe('correct');
  });
  it('never calls an unprovable alternative wrong', () => {
    expect(v('7√2', '√98').verdict).toBe('unverified');
    expect(v('2cos 2x', 'cos2x·2').verdict).toBe('unverified');
    expect(v('x=kπ,k∈Z', 'πn').verdict).toBe('unverified');
    expect(v('R\\{0}', 'x≠0').verdict).toBe('unverified');
    expect(v('5 կմ', '5000 մ').verdict).toBe('unverified');
    expect(v('2²×3²', '2·2·3·3').verdict).toBe('unverified');
  });
  it('preserves units, ratios, remainders and words', () => {
    expect(v('40 մ²', '40')).toEqual({ verdict: 'unverified', detail: 'missing-unit' });
    expect(v('40 մ²', '40 մ^2').verdict).toBe('correct');
    expect(v('40 մ²', '41 մ²').verdict).toBe('incorrect');
    expect(v('3:5', '21:35').detail).toBe('form-ratio');
    expect(v('8 մնացորդ 2', '8 մնացորդ 2').verdict).toBe('correct');
    expect(v('8 մնացորդ 2', '8 մնացորդ 3').verdict).toBe('incorrect');
    expect(v('այո', 'Այո։').verdict).toBe('correct');
    expect(v('այո', 'ոչ').verdict).toBe('incorrect');
    expect(v('x>2', '2<x').verdict).toBe('correct');
    expect(v('x>2', 'x≥2').verdict).toBe('incorrect');
    expect(v('5π/6', '5/6 π').verdict).toBe('correct');
    expect(v('8π սմ', '8π սմ').verdict).toBe('correct');
    expect(v('8π սմ', '8 սմ').verdict).toBe('incorrect');
  });
  it('honours prompt forms for authored items', () => {
    expect(v('9/24', '3/8', '3/8-ը բեր 24 հայտարարի։').detail).toBe('form-denominator');
    expect(v('3 5/6', '23/6', '23/6-ը գրի՛ր խառը թվով։').detail).toBe('form-mixed');
  });
  it('reports which items need a person', () => {
    const manual = content.lessons.flatMap((l) => l.practice).filter((q) => !isAutoCheckable(q)).map((q) => q.id);
    expect(manual).toContain('a12-integral-p2');
    expect(manual.length).toBeLessThan(20);
  });
});
