import { useId, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { Tabs } from '../components/ui.tsx';
import { fmtNumber, t } from '../i18n/index.ts';
import type { Pt } from './math.ts';

export const n = (v: number, d = 2) => fmtNumber(Object.is(v, -0) || Math.abs(v) < 5e-10 ? 0 : v, d);
/** " + 3" or " − 3", for writing expressions. */
export const signed = (v: number, d = 2) => (v < 0 ? `− ${n(-v, d)}` : `+ ${n(v, d)}`);
/** Coefficient in front of a letter: 1x is written x. */
export const coef = (k: number, x: string) => (k === 1 ? x : k === -1 ? `−${x}` : `${n(k)}${x}`);

export function Slider({ label, value, min, max, step = 1, onChange, show }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; show?: string }) {
  const id = useId();
  return <div className="slider"><label htmlFor={id}>{label}</label><input id={id} type="range" min={min} max={max} step={step} value={value} aria-valuetext={show ?? n(value)} onChange={(e) => onChange(Number(e.target.value))} /><output htmlFor={id}>{show ?? n(value)}</output></div>;
}
/** [label, smallest, largest, step, start, how the value is shown] */
export type Knob = [label: string, min: number, max: number, step: number, start: number, show?: (v: number) => string];
/** A row of sliders with its values. `fix` may correct impossible combinations after a change. */
export function useKnobs<K extends string>(knobs: Record<K, Knob>, fix?: (v: Record<K, number>) => Record<K, number>): [Record<K, number>, ReactNode, (v: Record<K, number>) => void] {
  const keys = Object.keys(knobs) as K[], [v, set] = useState(() => Object.fromEntries(keys.map((k) => [k, knobs[k][4]])) as Record<K, number>);
  return [v, keys.map((k) => { const [label, min, max, step, , show] = knobs[k]; return <Slider key={k} label={label} min={min} max={max} step={step} value={v[k]} show={show?.(v[k])} onChange={(x) => { const next = { ...v, [k]: x }; set(fix ? fix(next) : next); }} />; }), set];
}
export function Options<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: [T, string][] }) { return <Tabs label={label} value={value} onChange={onChange} tabs={options.map(([id, text]) => ({ id, label: text }))} />; }
/** The picture, its controls and one sentence that says in words what the picture shows. */
export function Lab({ picture, controls, say, formula }: { picture: ReactNode; controls: ReactNode; say: ReactNode; formula?: ReactNode }) {
  return <div className="lab"><div className="lab-picture">{picture}</div><div className="lab-controls">{formula && <p className="formula">{formula}</p>}{controls}</div><p className="lab-say" role="status">{say}</p></div>;
}
export const Board = ({ w = 460, h, label, children }: { w?: number; h: number; label: string; children: ReactNode }) => <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label}>{children}</svg>;
export const T = ({ x, y, children, c = 'v-text', a = 'middle' }: { x: number; y: number; children: ReactNode; c?: string; a?: 'start' | 'middle' | 'end' }) => <text x={x} y={y} textAnchor={a} className={c}>{children}</text>;

export const S = 300;
export interface Scale { sx: (x: number) => number; sy: (y: number) => number; u: number }
/** Square coordinate plane from −r to r. `handles` are points that can be dragged, or moved with the arrow keys. */
export function Plane({ r = 6, label, children, handles = [], onMove, step = 1, axes = true }: { r?: number; label: string; children: (s: Scale) => ReactNode; handles?: (Pt & { name: string })[]; onMove?: (i: number, p: Pt) => void; step?: number; axes?: boolean }) {
  const ref = useRef<SVGSVGElement>(null), held = useRef<number | null>(null), u = S / (2 * r), sx = (x: number) => S / 2 + x * u, sy = (y: number) => S / 2 - y * u, clip = useId();
  const lim = (v: number) => Math.max(-r, Math.min(r, Math.round(v / step) * step)), at = (e: PointerEvent) => { const b = ref.current!.getBoundingClientRect(); return { x: (((e.clientX - b.left) / b.width) * S - S / 2) / u, y: (S / 2 - ((e.clientY - b.top) / b.height) * S) / u }; };
  const down = (e: PointerEvent) => { if (!onMove || !handles.length) return; const p = at(e), near = handles.map((h, i) => [Math.hypot(h.x - p.x, h.y - p.y), i] as const).sort((a, b) => a[0] - b[0])[0]!; if (near[0] * u > 60) return; held.current = near[1]; ref.current!.setPointerCapture(e.pointerId); onMove(near[1], { x: lim(p.x), y: lim(p.y) }); };
  const drag = (e: PointerEvent) => { if (held.current === null || !onMove) return; const p = at(e); onMove(held.current, { x: lim(p.x), y: lim(p.y) }); };
  const keys = (i: number) => (e: KeyboardEvent) => { const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] } as Record<string, [number, number]>)[e.key]; if (!d || !onMove) return; e.preventDefault(); onMove(i, { x: lim(handles[i]!.x + d[0] * step), y: lim(handles[i]!.y + d[1] * step) }); };
  const cx = handles.reduce((s, h) => s + h.x, 0) / (handles.length || 1), cy = handles.reduce((s, h) => s + h.y, 0) / (handles.length || 1), out = handles.length === 3 || handles.length === 4;
  /** Corner names stand outside the figure. */
  const nameAt = (h: Pt) => { const l = Math.hypot(h.x - cx, h.y - cy); return out && l ? [sx(h.x) + ((h.x - cx) / l) * 18, sy(h.y) - ((h.y - cy) / l) * 18 + 5] as const : [sx(h.x) + 14, sy(h.y) - 10] as const; };
  return <svg ref={ref} viewBox={`0 0 ${S} ${S}`} className={`plane ${onMove ? 'draggable' : ''}`} role={onMove ? 'group' : 'img'} aria-label={label} onPointerDown={down} onPointerMove={drag} onPointerUp={() => { held.current = null; }} onPointerCancel={() => { held.current = null; }}>
    <clipPath id={clip}><rect width={S} height={S} /></clipPath>
    <g aria-hidden="true">{Array.from({ length: 2 * r + 1 }, (_, i) => i - r).map((v) => <g key={v}><path d={`M${sx(v)} 0V${S}M0 ${sy(v)}H${S}`} className={v === 0 && axes ? 'v-axis' : 'v-grid'} />{axes && v !== 0 && Math.abs(v) < r && v % (r > 6 ? 2 : 1) === 0 && <><T x={sx(v)} y={sy(0) + 13} c="v-tick">{n(v)}</T><T x={sx(0) - 5} y={sy(v) + 4} a="end" c="v-tick">{n(v)}</T></>}</g>)}
      {axes && <><T x={S - 9} y={sy(0) - 6} c="v-tick">x</T><T x={sx(0) + 9} y={11} c="v-tick">y</T></>}</g><g clipPath={`url(#${clip})`}>{children({ sx, sy, u })}</g>
    {handles.map((h, i) => <g key={h.name} tabIndex={0} role="button" aria-label={`${h.name} (${n(h.x)}; ${n(h.y)})`} className="handle" onKeyDown={keys(i)}><circle cx={sx(h.x)} cy={sy(h.y)} r={18} className="handle-area" /><circle cx={sx(h.x)} cy={sy(h.y)} r={7} className="v-b" /><T x={nameAt(h)[0]} y={nameAt(h)[1]} c="v-text">{h.name}</T></g>)}</svg>;
}
/** Path of a function; undefined and far-away values interrupt the line instead of joining across a gap. */
export function curve(f: (x: number) => number, r: number, { sx, sy }: Scale, from = -r, to = r, steps = 240): string {
  let d = '', pen = false;
  for (let i = 0; i <= steps; i++) { const x = from + ((to - from) * i) / steps, y = f(x); if (!Number.isFinite(y) || Math.abs(y) > r * 6) { pen = false; continue; } d += `${pen ? 'L' : 'M'}${sx(x).toFixed(1)} ${sy(y).toFixed(1)}`; pen = true; }
  return d;
}
export const shape = (ps: Pt[], { sx, sy }: Scale) => `M${ps.map((p) => `${sx(p.x)} ${sy(p.y)}`).join('L')}z`;
export const dragHint = () => <p className="muted small">{t('lab_handles')}</p>;
