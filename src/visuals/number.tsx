import { useState } from 'react';
import { t } from '../i18n/index.ts';
import { Board, Lab, n, Options, T, useKnobs } from './kit.tsx';
import { combine, divide, gcd, reduce, roundTo } from './math.ts';

const strip = (y: number, num: number, den: number, cls: string, label: string, x = 10, w = 380) => <g key={y}>{Array.from({ length: den }, (_, i) => <rect key={i} x={x + (i * w) / den} y={y} width={w / den} height={34} className={i < num ? cls : 'v-empty'} />)}<T x={x + w + 15} y={y + 23} a="start">{label}</T></g>;
function PlaceValue() {
  const names = [t('lab_thousands'), t('lab_hundreds'), t('lab_tens'), t('lab_ones')], [v, ui] = useKnobs({ a: [names[0]!, 1, 9, 1, 2], b: [names[1]!, 0, 9, 1, 3], c: [names[2]!, 0, 9, 1, 4], d: [names[3]!, 0, 9, 1, 7] }), d = [v.a, v.b, v.c, v.d];
  return <Lab controls={ui} say={t('lab_place_say', { v: v.a * 1000 + v.b * 100 + v.c * 10 + v.d, a: v.a * 1000, b: v.b * 100, c: v.c * 10, d: v.d })} picture={<Board w={500} h={170} label={t('lab_place')}>{d.map((k, col) => <g key={col}><T x={62 + col * 125} y={18} c="v-label">{names[col]}</T>
    {Array.from({ length: k }, (_, i) => { const x = 22 + col * 125, y = 30, s = col ? 26 : 34, cx = x + (i % 3) * (s - 4), cy = y + Math.floor(i / 3) * (s + 2); return col === 2 ? <rect key={i} x={x + i * 9} y={y} width={6} height={62} className="v-b" /> : col === 3 ? <rect key={i} x={x + (i % 3) * 14} y={y + Math.floor(i / 3) * 14} width={10} height={10} className="v-c" /> : <g key={i}><rect x={cx} y={cy} width={s - 8} height={s - 6} className={col ? 'v-d' : 'v-a'} />{!col && <path d={`M${cx} ${cy}l4-4h${s - 8}l-4 4M${cx + s - 8} ${cy}l4-4v${s - 6}l-4 4`} className="v-line" />}</g>; })}<T x={62 + col * 125} y={160} c="v-big">{k}</T></g>)}</Board>} />;
}
function NumberLine() {
  const [{ a, b }, ui] = useKnobs({ a: [t('lab_start'), -6, 6, 1, -3], b: [t('lab_move'), -6, 6, 1, 5] }), x = (v: number) => 230 + v * 17, r = a + b;
  return <Lab controls={ui} formula={`${n(a)} + ${b < 0 ? `(${n(b)})` : b} = ${n(r)}`} say={b === 0 ? t('lab_line_stay', { a: n(a) }) : t('lab_line_say', { a: n(a), abs: Math.abs(b), r: n(r), dir: b < 0 ? t('lab_left') : t('lab_right') })} picture={<Board h={110} label={t('lab_line')}><path d="M12 70H448M442 65l6 5-6 5" className="v-axis" />{Array.from({ length: 25 }, (_, i) => i - 12).map((v) => <g key={v}><path d={`M${x(v)} 65v10`} className="v-axis" />{v % 2 === 0 && <T x={x(v)} y={94} c="v-tick">{n(v)}</T>}</g>)}
    {b !== 0 && <path d={`M${x(a)} 60Q${(x(a) + x(r)) / 2} ${60 - Math.min(48, Math.abs(b) * 7 + 8)} ${x(r)} 60`} className="v-arc" />}<circle cx={x(a)} cy={70} r={7} className="v-a" /><circle cx={x(r)} cy={70} r={7} className="v-b" /></Board>} />;
}
function Rounding() {
  const [unit, setUnit] = useState<'10' | '100' | '1000'>('10'), u = Number(unit), [{ v }, ui] = useKnobs({ v: [t('lab_number'), 0, 5000, 1, 2347] }), low = Math.floor(v / u) * u, r = roundTo(v, u), x = 40 + ((v - low) / u) * 380;
  return <Lab controls={<><Options label={t('lab_roundUnit')} value={unit} onChange={setUnit} options={[['10', '10'], ['100', '100'], ['1000', '1000']]} />{ui}</>} formula={`${v} ≈ ${r}`} say={t(v - low === u / 2 ? 'lab_round_half' : 'lab_round_say', { v, r, a: low, b: low + u, da: v - low, db: low + u - v })} picture={<Board h={120} label={t('lab_round')}><path d="M20 70H440" className="v-axis" />{Array.from({ length: 11 }, (_, i) => <path key={i} d={`M${40 + i * 38} ${i % 5 ? 65 : 58}V${i % 5 ? 75 : 82}`} className="v-axis" />)}<T x={40} y={102}>{low}</T><T x={230} y={102} c="v-tick">{low + u / 2}</T><T x={420} y={102}>{low + u}</T><path d={`M${x} 60Q${(x + (r === low ? 40 : 420)) / 2} 22 ${r === low ? 40 : 420} 58`} className="v-arc" /><circle cx={x} cy={70} r={7} className="v-a" /><circle cx={r === low ? 40 : 420} cy={70} r={7} className="v-b" /></Board>} />;
}
function Multiplication() {
  const [{ a, b, k }, ui] = useKnobs({ a: [t('lab_rows'), 1, 12, 1, 6], b: [t('lab_columns'), 2, 12, 1, 8], k: [t('lab_split'), 1, 11, 1, 5] }, (v) => ({ ...v, k: Math.min(v.k, v.b - 1) })), s = 22;
  return <Lab controls={ui} formula={`${a} × ${b} = ${a * b}`} say={t('lab_array_say', { a, b, k, m: b - k, x: a * k, y: a * (b - k), p: a * b })} picture={<Board w={300} h={290} label={t('lab_array')}>{Array.from({ length: a * b }, (_, i) => { const c = i % b, r = Math.floor(i / b); return <rect key={i} x={12 + c * s + (c >= k ? 8 : 0)} y={12 + r * s} width={s - 2} height={s - 2} className={c < k ? 'v-a' : 'v-b'} />; })}</Board>} />;
}
function Division() {
  const [{ a, b }, ui] = useKnobs({ a: [t('lab_dividend'), 1, 60, 1, 23], b: [t('lab_divisor'), 1, 12, 1, 5] }), { q, r } = divide(a, b), s = Math.min(22, 440 / Math.max(b, 1)), rows = Math.ceil(a / b), h = Math.min(s, 250 / rows);
  return <Lab controls={ui} formula={`${a} = ${b} × ${q}${r ? ` + ${r}` : ''}`} say={r ? t('lab_division_say', { a, b, q, r }) : t('lab_division_even', { a, b, q })} picture={<Board w={300} h={Math.max(80, rows * h + 24)} label={t('lab_division')}>{Array.from({ length: a }, (_, i) => <rect key={i} x={12 + (i % b) * s} y={12 + Math.floor(i / b) * h} width={s - 3} height={h - 3} rx={2} className={i < q * b ? 'v-a' : 'v-b'} />)}</Board>} />;
}
function Equivalent() {
  const [{ a, b, k }, ui] = useKnobs({ a: [t('lab_num'), 0, 8, 1, 2], b: [t('lab_den'), 1, 8, 1, 3], k: [t('lab_times'), 1, 5, 1, 2] }, (v) => ({ ...v, a: Math.min(v.a, v.b) })), r = reduce(a, b);
  return <Lab controls={ui} formula={`${a}/${b} = ${a * k}/${b * k}`} say={<>{t('lab_equivalent_say', { a, b, k, x: a * k, y: b * k })} {a > 0 && (r.d !== b ? t('lab_reduce_say', { a, b, n: r.n, d: r.d, g: gcd(a, b) }) : t('lab_reduced', { a, b }))}</>} picture={<Board h={100} label={t('lab_equivalent')}>{strip(8, a, b, 'v-a', `${a}/${b}`)}{strip(54, a * k, b * k, 'v-a', `${a * k}/${b * k}`)}</Board>} />;
}
const wedge = (cx: number, cy: number, r: number, i: number, d: number) => { if (d === 1) return `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`; const p = (k: number) => `${(cx + r * Math.sin((2 * Math.PI * k) / d)).toFixed(2)} ${(cy - r * Math.cos((2 * Math.PI * k) / d)).toFixed(2)}`; return `M${cx} ${cy}L${p(i)}A${r} ${r} 0 0 1 ${p(i + 1)}z`; };
function FractionCircle() {
  const [{ a, b }, ui] = useKnobs({ a: [t('lab_num'), 0, 24, 1, 7], b: [t('lab_den'), 1, 12, 1, 4] }, (v) => ({ ...v, a: Math.min(v.a, v.b * 3) })), whole = Math.floor(a / b), rest = a % b, count = Math.max(1, Math.ceil(a / b));
  return <Lab controls={ui} formula={whole && rest ? `${a}/${b} = ${whole} ${rest}/${b}` : whole ? `${a}/${b} = ${whole}` : `${a}/${b}`} say={t(a < b ? 'lab_proper' : rest ? 'lab_improper' : 'lab_wholeNumber', { a, b, w: whole, r: rest })} picture={<Board h={150} label={t('lab_fcircle')}>{Array.from({ length: count }, (_, c) => <g key={c}>{Array.from({ length: b }, (_, i) => <path key={i} d={wedge(80 + c * 150, 75, 64, i, b)} className={c * b + i < a ? 'v-a' : 'v-empty'} />)}</g>)}</Board>} />;
}
function AddFractions() {
  const [op, setOp] = useState<'+' | '−'>('+'), [{ a, b, c, d }, ui] = useKnobs({ a: [t('lab_numerator', { n: 1 }), 0, 12, 1, 1], b: [t('lab_denominator', { n: 1 }), 1, 12, 1, 2], c: [t('lab_numerator', { n: 2 }), 0, 12, 1, 1], d: [t('lab_denominator', { n: 2 }), 1, 12, 1, 4] }, (v) => ({ ...v, a: Math.min(v.a, v.b), c: Math.min(v.c, v.d) }));
  const r = combine(a, b, c, d, op === '+' ? 1 : -1), over = r.total > r.common, w = over ? 190 : 380;
  return <Lab controls={<><Options label={t('lab_operation')} value={op} onChange={setOp} options={[['+', '+'], ['−', '−']]} />{ui}</>} formula={`${a}/${b} ${op} ${c}/${d} = ${r.d === 1 ? n(r.n) : `${n(r.n)}/${r.d}`}`} say={<>{t('lab_add_say', { a, b, c, d, common: r.common, x: r.x, y: r.y, op, total: n(r.total) })}{r.total < 0 && ` ${t('lab_add_negative')}`}</>}
    picture={<Board h={150} label={t('lab_fraction')}>{strip(8, a, b, 'v-a', `${a}/${b}`)}{strip(54, c, d, 'v-b', `${c}/${d}`)}<g>{Array.from({ length: over ? 2 * r.common : r.common }, (_, i) => <rect key={i} x={10 + (i % r.common) * (w / r.common) + (i >= r.common ? w + 6 : 0)} y={104} width={w / r.common} height={34} className={op === '+' ? (i < r.x ? 'v-a' : i < r.total ? 'v-b' : 'v-empty') : i < r.total ? 'v-a' : i < r.x ? 'v-d soft' : 'v-empty'} />)}<T x={over ? 414 : 405} y={127} a="start">{n(r.total)}/{r.common}</T></g></Board>} />;
}
function MultiplyFractions() {
  const [{ a, b, c, d }, ui] = useKnobs({ a: [t('lab_numerator', { n: 1 }), 0, 8, 1, 2], b: [t('lab_denominator', { n: 1 }), 1, 8, 1, 3], c: [t('lab_numerator', { n: 2 }), 0, 8, 1, 3], d: [t('lab_denominator', { n: 2 }), 1, 8, 1, 4] }, (v) => ({ ...v, a: Math.min(v.a, v.b), c: Math.min(v.c, v.d) })), r = reduce(a * c, b * d);
  return <Lab controls={ui} formula={`${a}/${b} × ${c}/${d} = ${a * c}/${b * d}${r.d !== b * d ? ` = ${r.d === 1 ? r.n : `${r.n}/${r.d}`}` : ''}`} say={t('lab_multiply_say', { a, b, c, d, cells: b * d, both: a * c })} picture={<Board w={260} h={250} label={t('lab_multiply')}>{Array.from({ length: b * d }, (_, i) => { const x = i % b, y = Math.floor(i / b), A = x < a, C = y < c; return <rect key={i} x={20 + (x * 220) / b} y={12 + (y * 220) / d} width={220 / b} height={220 / d} className={A && C ? 'v-b' : A ? 'v-a soft' : C ? 'v-d soft' : 'v-empty'} />; })}</Board>} />;
}
function Decimals() {
  const [{ v, w }, ui] = useKnobs({ v: [t('lab_first'), 0, 1, 0.01, 0.4], w: [t('lab_second'), 0, 1, 0.01, 0.35] }), a = Math.round(v * 100), b = Math.round(w * 100);
  const grid = (x: number, k: number, cls: string) => <g>{Array.from({ length: 100 }, (_, i) => <rect key={i} x={x + Math.floor(i / 10) * 18} y={12 + (9 - (i % 10)) * 18} width={18} height={18} className={i < k ? cls : 'v-empty'} />)}<T x={x + 90} y={216} c="v-big">{n(k / 100)}</T></g>;
  return <Lab controls={ui} formula={`${n(a / 100)} ${a === b ? '=' : a > b ? '>' : '<'} ${n(b / 100)}`} say={t('lab_decimal_say', { a: n(a / 100), t: Math.floor(a / 10), h: a % 10, b: n(b / 100), u: Math.floor(b / 10), k: b % 10 })} picture={<Board h={230} label={t('lab_decimal')}>{grid(20, a, 'v-a')}{grid(250, b, 'v-b')}</Board>} />;
}
function Percent() {
  const [{ p, w }, ui] = useKnobs({ p: [t('lab_percentWord'), 0, 100, 1, 35, (v) => `${v}%`], w: [t('lab_wholeValue'), 20, 1000, 20, 400] }), part = (w * p) / 100, r = reduce(p, 100);
  return <Lab controls={ui} formula={`${p}% = ${p}/100 = ${n(p / 100)}`} say={t('lab_percent_say', { p, w, one: n(w / 100), part: n(part), f: r.d === 1 ? String(r.n) : `${r.n}/${r.d}` })} picture={<Board h={230} label={t('lab_percent')}>{Array.from({ length: 100 }, (_, i) => <rect key={i} x={20 + (i % 10) * 19} y={14 + Math.floor(i / 10) * 19} width={18} height={18} className={i < p ? 'v-b' : 'v-empty'} />)}<g transform="translate(270 14)"><rect width={46} height={190} className="v-empty" /><rect y={190 - 1.9 * p} width={46} height={1.9 * p} className="v-b" /><T x={58} y={8} a="start">{w}</T><T x={58} y={Math.min(176, Math.max(26, 195 - 1.9 * p))} a="start" c="v-big">{n(part)}</T><T x={58} y={194} a="start">0</T></g></Board>} />;
}
function Ratio() {
  const [{ a, b, k }, ui] = useKnobs({ a: [t('lab_partA'), 1, 6, 1, 2], b: [t('lab_partB'), 1, 6, 1, 3], k: [t('lab_onePart'), 1, 20, 1, 4] }), g = gcd(a, b), w = 400 / (a + b);
  return <Lab controls={ui} formula={`${a} : ${b} = ${a * k} : ${b * k}`} say={<>{t('lab_ratio_say', { a, b, k, x: a * k, y: b * k, s: a + b, total: (a + b) * k })}{g > 1 && ` ${t('lab_ratio_reduce', { a, b, n: a / g, d: b / g })}`}</>} picture={<Board h={120} label={t('lab_ratio')}>{Array.from({ length: a + b }, (_, i) => <g key={i}><rect x={30 + i * w} y={30} width={w - 3} height={44} className={i < a ? 'v-a' : 'v-b'} /><T x={30 + (i + 0.5) * w - 1} y={57} c={i < a ? 'v-in' : 'v-in dark'}>{k}</T></g>)}<T x={30 + (a * w) / 2} y={98} c="v-big">{a * k}</T><T x={30 + (a + b / 2) * w} y={98} c="v-big">{b * k}</T></Board>} />;
}
export default { place: PlaceValue, line: NumberLine, round: Rounding, array: Multiplication, division: Division, equivalent: Equivalent, fcircle: FractionCircle, fraction: AddFractions, multiply: MultiplyFractions, decimal: Decimals, percent: Percent, ratio: Ratio };
