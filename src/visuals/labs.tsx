import { useId, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { gcd } from '../domain/rational.ts';
import { fmtNumber as fn, t } from '../i18n/index.ts';

const n = (v: number, d = 2) => fn(v, d);
function Slider({ label, value, min, max, step = 1, onChange, show }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; show?: string }) {
  const id = useId();
  return <div className="slider"><label htmlFor={id}>{label}</label><input id={id} type="range" min={min} max={max} step={step} value={value} aria-valuetext={show ?? n(value)} onChange={(e) => onChange(Number(e.target.value))} /><output htmlFor={id}>{show ?? n(value)}</output></div>;
}
function Lab({ picture, controls, say }: { picture: ReactNode; controls: ReactNode; say: string }) {
  return <div className="lab"><div className="lab-picture">{picture}</div><div className="lab-controls">{controls}</div><p className="lab-say" role="status">{say}</p></div>;
}

function Fractions() {
  const [a, setA] = useState(1), [b, setB] = useState(2), [c, setC] = useState(1), [d, setD] = useState(4);
  const g = Number(gcd(BigInt(b), BigInt(d))), common = (b * d) / g, sum = (a * common) / b + (c * common) / d;
  const strip = (y: number, num: number, den: number, cls: string, label: string) => <g>{Array.from({ length: den }, (_, i) => <rect key={i} x={10 + (i * 380) / den} y={y} width={380 / den} height={34} className={i < num ? cls : 'v-empty'} />)}<text x={405} y={y + 23} className="v-text">{label}</text></g>;
  return <Lab say={t('lab_fraction_say', { a, b, c, d, common, x: (a * common) / b, y: (c * common) / d, sum })}
    picture={<svg viewBox="0 0 460 150" role="img" aria-label={t('lab_fraction')}>{strip(8, a, b, 'v-a', `${a}/${b}`)}{strip(54, c, d, 'v-b', `${c}/${d}`)}
      <g>{Array.from({ length: common }, (_, i) => <rect key={i} x={10 + (i * 380) / common} y={104} width={380 / common} height={34} className={i < (a * common) / b ? 'v-a' : i < sum ? 'v-b' : 'v-empty'} />)}<text x={405} y={127} className="v-text">{sum}/{common}</text></g></svg>}
    controls={<><Slider label={t('lab_numerator', { n: 1 })} value={a} min={0} max={b} onChange={setA} /><Slider label={t('lab_denominator', { n: 1 })} value={b} min={1} max={12} onChange={(v) => { setB(v); setA(Math.min(a, v)); }} />
      <Slider label={t('lab_numerator', { n: 2 })} value={c} min={0} max={d} onChange={setC} /><Slider label={t('lab_denominator', { n: 2 })} value={d} min={1} max={12} onChange={(v) => { setD(v); setC(Math.min(c, v)); }} /></>} />;
}
function NumberLine() {
  const [a, setA] = useState(-3), [b, setB] = useState(5), x = (v: number) => 230 + v * 17, r = a + b;
  return <Lab say={t('lab_line_say', { a: n(a), b: n(b), abs: Math.abs(b), r: n(r), dir: b < 0 ? t('lab_left') : t('lab_right') })}
    picture={<svg viewBox="0 0 460 110" role="img" aria-label={t('lab_line')}><path d="M12 70H448M442 65l6 5-6 5" className="v-axis" />
      {Array.from({ length: 25 }, (_, i) => i - 12).map((v) => <g key={v}><path d={`M${x(v)} 65v10`} className="v-axis" />{v % 2 === 0 && <text x={x(v)} y={94} textAnchor="middle" className="v-tick">{n(v)}</text>}</g>)}
      {b !== 0 && <path d={`M${x(a)} 60Q${(x(a) + x(r)) / 2} ${60 - Math.min(48, Math.abs(b) * 7 + 8)} ${x(r)} 60`} className="v-arc" />}<circle cx={x(a)} cy={70} r={7} className="v-a" /><circle cx={x(r)} cy={70} r={7} className="v-b" /></svg>}
    controls={<><Slider label={t('lab_start')} value={a} min={-6} max={6} onChange={setA} /><Slider label={t('lab_move')} value={b} min={-6} max={6} onChange={setB} /></>} />;
}
function PlaceValue() {
  const [v, setV] = useState(2347), d = [Math.floor(v / 1000), Math.floor(v / 100) % 10, Math.floor(v / 10) % 10, v % 10];
  const names = [t('lab_thousands'), t('lab_hundreds'), t('lab_tens'), t('lab_ones')], size = [34, 26, 0, 0];
  return <Lab say={t('lab_place_say', { v, a: d[0]! * 1000, b: d[1]! * 100, c: d[2]! * 10, d: d[3]! })}
    picture={<svg viewBox="0 0 460 170" role="img" aria-label={t('lab_place')}>{d.map((k, col) => <g key={col}><text x={58 + col * 115} y={18} textAnchor="middle" className="v-text">{names[col]}</text>
      {Array.from({ length: k! }, (_, i) => { const x = 18 + col * 115, y = 30; if (col === 2) return <rect key={i} x={x + i * 9} y={y} width={6} height={62} className="v-b" />; if (col === 3) return <rect key={i} x={x + (i % 3) * 14} y={y + Math.floor(i / 3) * 14} width={10} height={10} className="v-c" />;
        const s = size[col]!; return <g key={i}><rect x={x + (i % 3) * (s - 4)} y={y + Math.floor(i / 3) * (s + 2)} width={s - 8} height={s - 6} className={col ? 'v-d' : 'v-a'} />{col === 0 && <path d={`M${x + (i % 3) * (s - 4)} ${y + Math.floor(i / 3) * (s + 2)}l4 -4h${s - 8}l-4 4M${x + (i % 3) * (s - 4) + s - 8} ${y + Math.floor(i / 3) * (s + 2)}l4 -4v${s - 6}l-4 4`} className="v-line" />}</g>; })}
      <text x={58 + col * 115} y={160} textAnchor="middle" className="v-big">{k}</text></g>)}</svg>}
    controls={d.map((k, i) => <Slider key={i} label={names[i]!} value={k!} min={i ? 0 : 1} max={9} onChange={(x) => setV(v + (x - k!) * 10 ** (3 - i))} />)} />;
}
function Balance() {
  const [k, setK] = useState(2), [b, setB] = useState(3), [x, setX] = useState(2);
  const target = 11, left = k * x + b, tilt = Math.max(-9, Math.min(9, (left - target) * 1.2));
  const mass = (cx: number, count: number, cls: string, text: string) => Array.from({ length: count }, (_, i) => <g key={cls + i}><rect x={cx + (i % 5) * 25} y={-24 - Math.floor(i / 5) * 25} width={22} height={22} rx={3} className={cls} /><text x={cx + 11 + (i % 5) * 25} y={-8 - Math.floor(i / 5) * 25} textAnchor="middle" className="v-in">{text}</text></g>);
  return <Lab say={left === target ? t('lab_balance_equal', { k, b, x: n(x), target }) : t('lab_balance_say', { k, b, x: n(x), left: n(left), target })}
    picture={<svg viewBox="0 0 460 190" role="img" aria-label={t('lab_balance')}><path d="M230 100v72M190 174h80" className="v-axis" /><g transform={`rotate(${-tilt} 230 100)`}><path d="M80 100h300" className="v-arc" /><g transform="translate(20 100)"><path d="M0 0h140" className="v-axis" />{mass(2, k, 'v-a', 'x')}<g transform="translate(0 -26)">{mass(2, b, 'v-c', '1')}</g></g><g transform="translate(300 100)"><path d="M0 0h140" className="v-axis" />{mass(2, target, 'v-c', '1')}</g></g>
      <text x={230} y={24} textAnchor="middle" className="v-big">{k}x + {b} {left === target ? '=' : left < target ? '<' : '>'} {target}</text></svg>}
    controls={<><Slider label="x" value={x} min={0} max={8} step={0.5} onChange={setX} /><Slider label={t('lab_coefficient')} value={k} min={1} max={4} onChange={setK} /><Slider label={t('lab_constant')} value={b} min={0} max={5} onChange={setB} /></>} />;
}

/** Square coordinate plane from −R to R; `sx`/`sy` convert to picture units. */
const S = 300;
function Plane({ r = 6, label, children, onDrag }: { r?: number; label: string; children: (sx: (x: number) => number, sy: (y: number) => number) => ReactNode; onDrag?: (x: number, y: number) => void }) {
  const ref = useRef<SVGSVGElement>(null), u = S / (2 * r), sx = (x: number) => S / 2 + x * u, sy = (y: number) => S / 2 - y * u, clip = useId();
  const move = (e: PointerEvent) => {
    if (!onDrag || !ref.current || (e.type === 'pointermove' && !e.buttons)) return;
    const b = ref.current.getBoundingClientRect(), lim = (v: number) => Math.max(-r, Math.min(r, Math.round(v)));
    onDrag(lim((((e.clientX - b.left) / b.width) * S - S / 2) / u), lim((S / 2 - ((e.clientY - b.top) / b.height) * S) / u));
  };
  return <svg ref={ref} viewBox={`0 0 ${S} ${S}`} className={`plane ${onDrag ? 'draggable' : ''}`} role="img" aria-label={label} onPointerDown={(e) => { if (onDrag) { e.currentTarget.setPointerCapture(e.pointerId); move(e); } }} onPointerMove={move}>
    <clipPath id={clip}><rect width={S} height={S} /></clipPath>
    {Array.from({ length: 2 * r + 1 }, (_, i) => i - r).map((v) => <g key={v}><path d={`M${sx(v)} 0V${S}M0 ${sy(v)}H${S}`} className={v === 0 ? 'v-axis' : 'v-grid'} />{v !== 0 && Math.abs(v) < r && v % (r > 6 ? 2 : 1) === 0 && <><text x={sx(v)} y={sy(0) + 13} textAnchor="middle" className="v-tick">{n(v)}</text><text x={sx(0) - 5} y={sy(v) + 4} textAnchor="end" className="v-tick">{n(v)}</text></>}</g>)}
    <text x={S - 9} y={sy(0) - 6} className="v-tick">x</text><text x={sx(0) + 6} y={11} className="v-tick">y</text><g clipPath={`url(#${clip})`}>{children(sx, sy)}</g></svg>;
}
const curve = (f: (x: number) => number, r: number, sx: (x: number) => number, sy: (y: number) => number) => Array.from({ length: 121 }, (_, i) => -r + (i * 2 * r) / 120).map((x, i) => `${i ? 'L' : 'M'}${sx(x).toFixed(1)} ${sy(Math.max(-50, Math.min(50, f(x)))).toFixed(1)}`).join('');

function Point() {
  const [p, set] = useState({ x: 3, y: -2 });
  const where = p.x === 0 && p.y === 0 ? t('lab_origin') : p.x === 0 ? t('lab_onY') : p.y === 0 ? t('lab_onX') : t('lab_quadrant', { q: p.x > 0 ? (p.y > 0 ? 'I' : 'IV') : p.y > 0 ? 'II' : 'III' });
  return <Lab say={`(${n(p.x)}; ${n(p.y)}) — ${where}`}
    picture={<Plane label={t('lab_point')} onDrag={(x, y) => set({ x, y })}>{(sx, sy) => <><path d={`M${sx(p.x)} ${sy(0)}V${sy(p.y)}H${sx(0)}`} className="v-dash" /><circle cx={sx(p.x)} cy={sy(p.y)} r={9} className="v-b" /></>}</Plane>}
    controls={<><Slider label="x" value={p.x} min={-6} max={6} onChange={(x) => set({ ...p, x })} /><Slider label="y" value={p.y} min={-6} max={6} onChange={(y) => set({ ...p, y })} /><p className="muted small">{t('lab_dragHint')}</p></>} />;
}
const signed = (v: number) => (v < 0 ? `− ${n(-v)}` : `+ ${n(v)}`);
function Line() {
  const [k, setK] = useState(1), [b, setB] = useState(1);
  return <Lab say={t('lab_linear_say', { k: n(k), b: n(b), trend: k > 0 ? t('lab_rising') : k < 0 ? t('lab_falling') : t('lab_flat') })}
    picture={<Plane label={t('lab_linear')}>{(sx, sy) => <><path d={curve((x) => k * x + b, 6, sx, sy)} className="v-curve" /><path d={`M${sx(0)} ${sy(b)}H${sx(1)}V${sy(k + b)}`} className="v-dash" /><circle cx={sx(0)} cy={sy(b)} r={6} className="v-b" /></>}</Plane>}
    controls={<><p className="formula">y = {n(k)}x {signed(b)}</p><Slider label="k" value={k} min={-4} max={4} step={0.5} onChange={setK} /><Slider label="b" value={b} min={-5} max={5} onChange={setB} /></>} />;
}
function Pythagoras() {
  const [a, setA] = useState(3), [b, setB] = useState(4), c2 = a * a + b * b, c = Math.sqrt(c2), u = 16, ox = 130, oy = 170;
  return <Lab say={t('lab_pyth_say', { a, b, a2: a * a, b2: b * b, c2, c: Number.isInteger(c) ? String(c) : `√${c2} ≈ ${n(c)}` })}
    picture={<svg viewBox="0 0 330 290" role="img" aria-label={t('lab_pyth')}><rect x={ox - a * u} y={oy - a * u} width={a * u} height={a * u} className="v-a soft" /><rect x={ox} y={oy} width={b * u} height={b * u} className="v-c soft" />
      <path d={`M${ox} ${oy - a * u}L${ox + b * u} ${oy}l${a * u} ${-b * u}l${-b * u} ${-a * u}z`} className="v-b soft" /><path d={`M${ox} ${oy}V${oy - a * u}L${ox + b * u} ${oy}z`} className="v-tri" /><path d={`M${ox} ${oy - 9}h9v9`} className="v-axis" />
      <text x={ox - (a * u) / 2} y={oy - (a * u) / 2 + 5} textAnchor="middle" className="v-text">{a * a}</text><text x={ox + (b * u) / 2} y={oy + (b * u) / 2 + 5} textAnchor="middle" className="v-text">{b * b}</text><text x={ox + ((a + b) * u) / 2} y={oy - ((a + b) * u) / 2 + 5} textAnchor="middle" className="v-text">{c2}</text></svg>}
    controls={<><Slider label="a" value={a} min={1} max={6} onChange={setA} /><Slider label="b" value={b} min={1} max={6} onChange={setB} /></>} />;
}
function TriangleArea() {
  const [a, setA] = useState(8), [h, setH] = useState(5), [k, setK] = useState(3), u = 24, ox = 30, oy = 190, top = ox + k * u;
  return <Lab say={t('lab_area_say', { a, h, p: a * h, s: n((a * h) / 2) })}
    picture={<svg viewBox="0 0 330 220" role="img" aria-label={t('lab_area')}><rect x={ox} y={oy - h * u} width={a * u} height={h * u} className="v-empty" /><path d={`M${ox} ${oy}L${top} ${oy - h * u}L${ox + a * u} ${oy}z`} className="v-tri" /><path d={`M${top} ${oy - h * u}V${oy}`} className="v-dash" /><text x={ox + (a * u) / 2} y={oy + 20} textAnchor="middle" className="v-text">a = {a}</text><text x={top + 6} y={oy - (h * u) / 2} className="v-text">h = {h}</text></svg>}
    controls={<><Slider label={t('lab_base')} value={a} min={2} max={11} onChange={(v) => { setA(v); setK(Math.min(k, v)); }} /><Slider label={t('lab_height')} value={h} min={1} max={7} onChange={setH} /><Slider label={t('lab_apex')} value={k} min={0} max={a} onChange={setK} /></>} />;
}
function Parabola() {
  const [a, setA] = useState(1), [h, setH] = useState(1), [k, setK] = useState(-2);
  return <Lab say={a === 0 ? t('lab_parabola_flat', { k: n(k) }) : t('lab_parabola_say', { h: n(h), k: n(k), dir: a > 0 ? t('lab_up') : t('lab_down') })}
    picture={<Plane label={t('lab_parabola')}>{(sx, sy) => <><path d={`M${sx(h)} 0V${S}`} className="v-dash" /><path d={curve((x) => a * (x - h) ** 2 + k, 6, sx, sy)} className="v-curve" />{a !== 0 && <circle cx={sx(h)} cy={sy(k)} r={6} className="v-b" />}</>}</Plane>}
    controls={<><p className="formula">y = {n(a)}(x {signed(-h).replace('+ −', '− ')})² {signed(k)}</p><Slider label="a" value={a} min={-3} max={3} step={0.5} onChange={setA} /><Slider label="h" value={h} min={-4} max={4} onChange={setH} /><Slider label="k" value={k} min={-5} max={5} onChange={setK} /></>} />;
}
const piText = (deg: number) => { const g = Number(gcd(BigInt(deg), 180n)), p = deg / g, q = 180 / g; return deg === 0 ? '0' : `${p === 1 ? '' : p}π${q === 1 ? '' : `/${q}`}`; };
function UnitCircle() {
  const [deg, set] = useState(30), r = (deg * Math.PI) / 180, R = 110, c = 150, x = c + R * Math.cos(r), y = c - R * Math.sin(r);
  const spoken = { deg, rad: piText(deg), sin: n(Math.sin(r), 3), cos: n(Math.cos(r), 3), tg: deg % 180 === 90 ? t('lab_undefined') : n(Math.tan(r), 3) };
  return <Lab say={t('lab_circle_say', spoken)}
    picture={<svg viewBox="0 0 300 300" className="plane" role="img" aria-label={t('lab_circle')}><path d="M0 150H300M150 0V300" className="v-axis" /><circle cx={c} cy={c} r={R} className="v-outline" />
      <path d={`M${c + 26} ${c}A26 26 0 ${deg > 180 ? 1 : 0} 0 ${c + 26 * Math.cos(r)} ${c - 26 * Math.sin(r)}`} className="v-arc" /><path d={`M${c} ${c}L${x} ${y}`} className="v-curve" /><path d={`M${c} ${c}H${x}`} className="v-line-a" /><path d={`M${x} ${c}V${y}`} className="v-line-b" /><circle cx={x} cy={y} r={7} className="v-b" />
      <text x={(c + x) / 2} y={c + 15} textAnchor="middle" className="v-tick">cos</text><text x={x + (x < c ? -24 : 6)} y={(c + y) / 2} className="v-tick">sin</text></svg>}
    controls={<Slider label={t('lab_angle')} value={deg} min={0} max={360} step={15} show={`${deg}° = ${piText(deg)}`} onChange={set} />} />;
}
const F = (x: number) => (x * x) / 4;
function Derivative() {
  const [x0, setX] = useState(2), [h, setH] = useState(2), slope = (F(x0 + h) - F(x0)) / h, limit = x0 / 2;
  const line = (m: number) => (x: number) => F(x0) + m * (x - x0);
  return <Lab say={t('lab_derivative_say', { x: n(x0), h: n(h), secant: n(slope, 3), tangent: n(limit, 3) })}
    picture={<Plane label={t('lab_derivative')}>{(sx, sy) => <><path d={curve(F, 6, sx, sy)} className="v-curve" /><path d={curve(line(slope), 6, sx, sy)} className="v-line-b" /><path d={curve(line(limit), 6, sx, sy)} className="v-dash" /><circle cx={sx(x0)} cy={sy(F(x0))} r={6} className="v-a" /><circle cx={sx(x0 + h)} cy={sy(F(x0 + h))} r={6} className="v-b" /></>}</Plane>}
    controls={<><p className="formula">y = x²/4</p><Slider label="x₀" value={x0} min={-4} max={3} step={0.5} onChange={setX} /><Slider label="h" value={h} min={0.1} max={2} step={0.1} onChange={setH} /></>} />;
}
function Integral() {
  const [b, setB] = useState(4), [k, setK] = useState(4), w = b / k, sum = Array.from({ length: k }, (_, i) => F(i * w) * w).reduce((x, y) => x + y, 0), exact = b ** 3 / 12;
  return <Lab say={t('lab_integral_say', { b: n(b), k, sum: n(sum, 3), exact: n(exact, 3) })}
    picture={<Plane label={t('lab_integral')}>{(sx, sy) => <><path d={`M${sx(0)} ${sy(0)}${Array.from({ length: 41 }, (_, i) => `L${sx((i * b) / 40)} ${sy(F((i * b) / 40))}`).join('')}L${sx(b)} ${sy(0)}z`} className="v-c soft" />{Array.from({ length: k }, (_, i) => <rect key={i} x={sx(i * w)} y={sy(F(i * w))} width={sx(w) - sx(0)} height={sy(0) - sy(F(i * w))} className="v-a soft" />)}<path d={curve(F, 6, sx, sy)} className="v-curve" /></>}</Plane>}
    controls={<><p className="formula">y = x²/4</p><Slider label={t('lab_upper')} value={b} min={1} max={4.5} step={0.5} onChange={setB} /><Slider label={t('lab_rectangles')} value={k} min={1} max={40} onChange={setK} /></>} />;
}

const LABS: Record<string, { title: 'lab_fraction' | 'lab_line' | 'lab_place' | 'lab_balance' | 'lab_point' | 'lab_linear' | 'lab_pyth' | 'lab_area' | 'lab_parabola' | 'lab_circle' | 'lab_derivative' | 'lab_integral'; view: () => ReactNode }> = {
  'n4-part': { title: 'lab_fraction', view: Fractions }, 'n5-frac': { title: 'lab_fraction', view: Fractions }, 'n5-fadd': { title: 'lab_fraction', view: Fractions },
  'n6-int': { title: 'lab_line', view: NumberLine }, 'n4-place': { title: 'lab_place', view: PlaceValue }, 'a7-eq': { title: 'lab_balance', view: Balance },
  'g6-coord': { title: 'lab_point', view: Point }, 'a7-func': { title: 'lab_linear', view: Line }, 'g8-pyth': { title: 'lab_pyth', view: Pythagoras }, 'g8-area': { title: 'lab_area', view: TriangleArea },
  'a9-parab': { title: 'lab_parabola', view: Parabola }, 'a10-radian': { title: 'lab_circle', view: UnitCircle }, 'a10-trig': { title: 'lab_circle', view: UnitCircle },
  'a11-deriv': { title: 'lab_derivative', view: Derivative }, 'a12-defint': { title: 'lab_integral', view: Integral }, 'a12-area': { title: 'lab_integral', view: Integral },
};
export const hasLab = (lessonId: string) => lessonId in LABS;
export function LessonLab({ lessonId }: { lessonId: string }) {
  const lab = LABS[lessonId];
  if (!lab) return null;
  const View = lab.view;
  return <figure className="lab-figure"><figcaption>{t(lab.title)}</figcaption><View /></figure>;
}
