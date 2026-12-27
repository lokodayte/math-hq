import { useId, useRef, useState, type ReactNode } from 'react';
import type { Coverage } from '../domain/analytics.ts';
import { t } from '../i18n/index.ts';

/** Every chart carries the same numbers as a table, so nothing depends on seeing the picture. */
export function ChartFrame({ title, note, head, rows, children }: { title: string; note?: ReactNode; head: string[]; rows: (string | number)[][]; children: ReactNode }) {
  return <figure className="chart"><figcaption>{title}</figcaption>{children}{note && <p className="muted small">{note}</p>}
    <details className="chart-table"><summary>{t('asTable')}</summary><div className="table-scroll"><table className="table"><caption className="sr-only">{title}</caption><thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => (j ? <td key={j}>{c}</td> : <th key={j} scope="row">{c}</th>))}</tr>)}</tbody></table></div></details></figure>;
}
const W = 640, H = 200, L = 42, B = 26, T = 12;
const nice = (m: number) => { const p = 10 ** Math.floor(Math.log10(m || 1)); return [1, 2, 5, 10].map((k) => k * p).find((x) => x >= m) ?? m; };
function usePoint(n: number) {
  const [i, set] = useState<number | null>(null), ref = useRef<SVGSVGElement>(null);
  const at = (x: number) => { const b = ref.current!.getBoundingClientRect(); return Math.max(0, Math.min(n - 1, Math.floor((((x - b.left) / b.width) * W - L) / ((W - L) / n)))); };
  return { i, ref, on: { onPointerMove: (e: { clientX: number }) => set(at(e.clientX)), onPointerLeave: () => set(null) } };
}
function Tip({ i, n, children }: { i: number; n: number; children: ReactNode }) { return <div className="tip" style={{ left: `${Math.max(14, Math.min(86, ((L + ((i + 0.5) * (W - L)) / n) / W) * 100))}%` }}>{children}</div>; }
function Axis({ max, unit, labels }: { max: number; unit: (v: number) => string; labels: string[] }) {
  const every = Math.ceil(labels.length / 7);
  return <>{[0, 0.5, 1].map((f) => { const y = T + (1 - f) * (H - T - B); return <g key={f}><path d={`M${L} ${y}H${W}`} className={f ? 'c-grid' : 'c-base'} /><text x={L - 6} y={y + 4} textAnchor="end" className="c-text">{unit(max * f)}</text></g>; })}
    {labels.map((x, i) => i % every === 0 && <text key={i} x={L + ((i + 0.5) * (W - L)) / labels.length} y={H - 8} textAnchor="middle" className="c-text">{x}</text>)}</>;
}
export interface Datum { label: string; value: number; text: string }
export function BarChart({ title, note, data, unit, target, head }: { title: string; note?: ReactNode; data: Datum[]; unit: (v: number) => string; target?: { value: number; label: string }; head: [string, string] }) {
  const max = nice(Math.max(target?.value ?? 0, ...data.map((d) => d.value), 1)), p = usePoint(data.length), step = (W - L) / data.length, w = Math.min(28, step - 4), y = (v: number) => T + (1 - v / max) * (H - T - B);
  return <ChartFrame title={title} note={note} head={head} rows={data.map((d) => [d.label, d.text])}><div className="plot"><svg ref={p.ref} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title} {...p.on}><Axis max={max} unit={unit} labels={data.map((d) => d.label)} />
    {data.map((d, i) => { const x = L + step * i + (step - w) / 2, h = y(0) - y(d.value), r = Math.min(4, h, w / 2); return h > 0 && <path key={i} d={`M${x} ${y(0)}V${y(d.value) + r}q0 ${-r} ${r} ${-r}H${x + w - r}q${r} 0 ${r} ${r}V${y(0)}z`} className={`c-bar ${p.i === i ? 'hot' : ''}`} />; })}
    {target && target.value > 0 && <path d={`M${L} ${y(target.value)}H${W}`} className="c-target" />}</svg>{p.i !== null && data[p.i] && <Tip i={p.i} n={data.length}><strong>{data[p.i]!.text}</strong>{data[p.i]!.label}</Tip>}</div>{target && target.value > 0 && <p className="key"><i className="k-target" />{target.label}</p>}</ChartFrame>;
}
export interface Series { name: string; values: { v: number | null; text: string }[] }
/** Gaps stay gaps: a period without data is not drawn as zero. */
export function LineChart({ title, note, labels, series, head }: { title: string; note?: ReactNode; labels: string[]; series: Series[]; head: string }) {
  const p = usePoint(labels.length), x = (i: number) => L + ((i + 0.5) * (W - L)) / labels.length, y = (v: number) => T + (1 - v) * (H - T - B);
  return <ChartFrame title={title} note={note} head={[head, ...series.map((s) => s.name)]} rows={labels.map((l, i) => [l, ...series.map((s) => s.values[i]!.text)])}>
    <p className="key">{series.map((s, i) => <span key={s.name}><i className={`k-line s${i + 1}`} />{s.name}</span>)}</p>
    <div className="plot"><svg ref={p.ref} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title} {...p.on}><Axis max={1} unit={(v) => `${Math.round(v * 100)}%`} labels={labels} />{p.i !== null && <path d={`M${x(p.i)} ${T}V${H - B}`} className="c-cross" />}
      {series.map((s, k) => { let pen = false; const d = s.values.map((q, i) => { if (q.v === null) { pen = false; return ''; } const c = `${pen ? 'L' : 'M'}${x(i)} ${y(q.v)}`; pen = true; return c; }).join(''); return <g key={s.name} className={`s${k + 1}`}><path d={d} className="c-line" />{s.values.map((q, i) => q.v !== null && <circle key={i} cx={x(i)} cy={y(q.v)} r={p.i === i ? 6 : 4.5} className="c-dot" />)}</g>; })}</svg>
      {p.i !== null && <Tip i={p.i} n={labels.length}>{series.map((s, k) => <span key={s.name}><i className={`k-line s${k + 1}`} /><strong>{s.values[p.i!]!.text}</strong> {s.name}</span>)}{labels[p.i]}</Tip>}</div></ChartFrame>;
}
/** One ordered scale: the further a topic has come, the darker the segment. */
export function CoverageBar({ c, label }: { c: Coverage; label: string }) {
  const id = useId();
  const parts = ([['mastered', c.mastered], ['proficient', c.proficient - c.mastered], ['practiced', c.practiced - c.proficient], ['needsPractice', c.needsPractice], ['learning', c.started - c.practiced - c.needsPractice], ['notStarted', c.total - c.started]] as const).filter(([, n]) => n > 0);
  return <div className="cov"><div className="cov-bar" role="img" aria-labelledby={id}>{parts.map(([k, n]) => <span key={k} className={`cv-${k}`} style={{ flexGrow: n }} title={`${t(k)}: ${n}`} />)}</div><p id={id} className="sr-only">{label}: {parts.map(([k, n]) => `${t(k)} ${n}`).join(', ')}</p></div>;
}
export function CoverageKey() { return <p className="key">{(['mastered', 'proficient', 'practiced', 'learning', 'needsPractice', 'notStarted'] as const).map((k) => <span key={k}><i className={`k-box cv-${k}`} />{t(k)}</span>)}</p>; }
