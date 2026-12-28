import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type Ref } from 'react';
import type { Content } from '../../data/content.ts';
import { t, tx } from '../../i18n/index.ts';
import { Icon } from '../../components/Icon.tsx';
import { IconButton, STATUS_ICON, type NodeStatus } from '../../components/ui.tsx';
import { clamp, fit, layoutMap, levelOf, zoomAt, type Box, type Camera, type Level } from './layout.ts';

const SIDE = 168;
export interface MapHandle { showLesson(id: string): void; showCell(grade: number, branch?: string): void; fitAll(): void }
interface Props { content: Content; statusOf: (id: string) => NodeStatus; visible: (id: string) => boolean; current: string | null; selected: string | null; onSelect: (id: string | null) => void; onCell: (grade: number, branch: string) => void; storageKey: string; initial: string | null; ref?: Ref<MapHandle> }

export function MapCanvas({ content, statusOf, visible, current, selected, onSelect, onCell, storageKey, initial, ref }: Props) {
  const l = useMemo(() => layoutMap(content), [content]);
  const view = useRef<HTMLDivElement>(null), [size, setSize] = useState({ w: 0, h: 0 }), [cam, setCam] = useState<Camera | null>(null), [smooth, setSmooth] = useState(false), [past, setPast] = useState<Camera[]>([]);
  const pointers = useRef(new Map<number, { x: number; y: number }>()), moved = useRef(false), camRef = useRef(cam), sizeRef = useRef(size);
  camRef.current = cam; sizeRef.current = size;

  const jump = useCallback((next: Camera, remember = true) => { const c = camRef.current; if (c && remember) setPast((p) => [...p.slice(-9), c]); setSmooth(true); setCam(next); }, []);
  const change = useCallback((f: (c: Camera) => Camera) => { setSmooth(false); setCam((c) => (c ? clamp(f(c), l, sizeRef.current.w, sizeRef.current.h) : c)); }, [l]);
  const lessonCam = useCallback((id: string, w: number, h: number): Camera => { const b = l.nodes.get(id)!, z = Math.max(1.1, Math.min(1.25, camRef.current?.z ?? 0)); return { z, x: w * (w > 900 ? 0.38 : 0.5) - (b.x + b.w / 2) * z, y: h / 2 - (b.y + b.h / 2) * z }; }, [l]);
  const whole = useMemo<Box>(() => ({ x: 0, y: 0, w: l.w, h: l.h }), [l]);
  // The whole map leaves room for the grade ruler above and, where there is space, the area names on the left.
  const all = useCallback((w: number, h: number): Camera => { const left = w > 700 ? SIDE : 0, c = fit(whole, w - left, h - 28, 14); return { z: c.z, x: c.x + left, y: c.y + 28 }; }, [whole]);
  useImperativeHandle(ref, () => ({
    showLesson: (id) => { if (l.nodes.has(id)) jump(lessonCam(id, sizeRef.current.w, sizeRef.current.h)); },
    showCell: (grade, branch) => { const g = l.grades.find((x) => x.grade === grade)!, c = branch ? l.cells.find((x) => x.grade === grade && x.branch === branch) : null; jump(fit(c ?? { x: g.x, y: 0, w: g.w, h: l.h }, sizeRef.current.w, sizeRef.current.h, 40, 1)); },
    fitAll: () => jump(all(sizeRef.current.w, sizeRef.current.h)),
  }), [l, jump, lessonCam, all]);

  useLayoutEffect(() => {
    const el = view.current!;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const o = new ResizeObserver(measure);
    o.observe(el);
    return () => o.disconnect();
  }, []);
  // First view: the requested topic, else the last camera, else the whole map.
  useEffect(() => {
    if (cam || !size.w) return;
    let saved: Camera | null = null;
    try { saved = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null') as Camera | null; } catch { /* unreadable state falls back to the whole map */ }
    setCam(initial && l.nodes.has(initial) ? lessonCam(initial, size.w, size.h) : saved && Number.isFinite(saved.z) ? clamp(saved, l, size.w, size.h) : all(size.w, size.h));
  }, [cam, size, initial, l, storageKey, lessonCam, all]);
  useEffect(() => { if (!cam) return; const id = setTimeout(() => sessionStorage.setItem(storageKey, JSON.stringify(cam)), 250); return () => clearTimeout(id); }, [cam, storageKey]);
  // React attaches wheel listeners passively, but the page must not scroll or zoom while the map does.
  useEffect(() => {
    const el = view.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const b = el.getBoundingClientRect(), mouse = e.deltaMode !== 0 || (e.deltaX === 0 && Math.abs(e.deltaY) >= 80);
      if (e.ctrlKey || e.metaKey || mouse) change((c) => zoomAt(c, c.z * Math.exp(-Math.sign(e.deltaY) * Math.min(0.25, Math.abs(e.deltaY) * (mouse && !e.ctrlKey ? 0.0018 : 0.01))), e.clientX - b.left, e.clientY - b.top));
      else change((c) => ({ ...c, x: c.x - e.deltaX, y: c.y - e.deltaY }));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [change]);

  const down = (e: PointerEvent) => { if (e.button !== 0) return; pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pointers.current.size === 1) moved.current = false; };
  const move = (e: PointerEvent) => {
    const p = pointers.current.get(e.pointerId);
    if (!p) return;
    const next = { x: e.clientX, y: e.clientY }, dx = next.x - p.x, dy = next.y - p.y;
    if (pointers.current.size === 1) {
      if (!moved.current && Math.hypot(dx, dy) < 5) return;
      if (!moved.current) view.current!.setPointerCapture(e.pointerId);
      moved.current = true;
      change((c) => ({ ...c, x: c.x + dx, y: c.y + dy }));
    } else {
      moved.current = true;
      const other = [...pointers.current].find(([id]) => id !== e.pointerId)![1], b = view.current!.getBoundingClientRect(), before = Math.hypot(p.x - other.x, p.y - other.y), after = Math.hypot(next.x - other.x, next.y - other.y);
      if (before > 0) change((c) => { const m = zoomAt(c, (c.z * after) / before, (next.x + other.x) / 2 - b.left, (next.y + other.y) / 2 - b.top); return { ...m, x: m.x + dx / 2, y: m.y + dy / 2 }; });
    }
    pointers.current.set(e.pointerId, next);
  };
  const up = (e: PointerEvent) => { pointers.current.delete(e.pointerId); };
  const click = (f: () => void) => () => { if (!moved.current) f(); };
  const zoomBy = (k: number) => { const c = camRef.current; if (c) { setSmooth(true); setCam(clamp(zoomAt(c, c.z * k, size.w / 2, size.h / 2), l, size.w, size.h)); } };
  const near = (from: string, dx: number, dy: number): string | null => {
    const a = l.nodes.get(from)!; let best: string | null = null, score = Infinity;
    for (const [id, b] of l.nodes) { if (id === from) continue; const x = b.x - a.x, y = b.y - a.y, along = x * dx + y * dy, off = Math.abs(x * dy) + Math.abs(y * dx); if (along > 5 && along + off * 2.5 < score) { score = along + off * 2.5; best = id; } }
    return best;
  };
  const keys = (e: KeyboardEvent) => {
    const dir = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key], node = (e.target as HTMLElement).dataset.lesson;
    if (dir) { e.preventDefault(); const to = node && near(node, ...dir); if (to) { onSelect(to); jump(lessonCam(to, size.w, size.h), false); requestAnimationFrame(() => view.current?.querySelector<HTMLElement>(`[data-lesson="${to}"]`)?.focus({ preventScroll: true })); } else if (!node) change((c) => ({ ...c, x: c.x - dir[0] * 80, y: c.y - dir[1] * 80 })); }
    else if (e.key === '+' || e.key === '=') zoomBy(1.3); else if (e.key === '-') zoomBy(1 / 1.3); else if (e.key === '0') jump(all(size.w, size.h)); else if (e.key === 'Escape') onSelect(null);
  };

  const c = cam ?? { x: 0, y: 0, z: 0.2 }, level: Level = levelOf(c.z), focus = selected ?? null;
  const related = useMemo(() => { if (!focus) return null; const r = new Set([focus]); const back = (id: string) => { for (const p of content.lesson.get(id)!.prerequisites) if (!r.has(p)) { r.add(p); back(p); } }; back(focus); content.dependents.get(focus)!.forEach((d) => r.add(d)); return r; }, [focus, content]);
  const onScreen = (b: Box) => (b.x + b.w) * c.z + c.x > -80 && b.x * c.z + c.x < size.w + 80 && (b.y + b.h) * c.z + c.y > -80 && b.y * c.z + c.y < size.h + 80;
  const tabStop = selected ?? current ?? content.lessons[0]!.id;
  return <div className={`map-view level-${level}`}>
    <div className="map-canvas" ref={view} tabIndex={0} role="application" aria-label={t('mapLabel')} aria-describedby="map-keys" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={keys} data-level={level}>
      <p id="map-keys" className="sr-only">{t('mapKeys')}</p>
      <div className={`map-world ${smooth ? 'smooth' : ''}`} style={{ transform: `translate(${c.x}px, ${c.y}px) scale(${c.z})`, width: l.w, height: l.h }}>
        {l.cells.map((cell) => <div key={`${cell.grade}${cell.branch}`} className={`map-cell br-${cell.branch}`} style={{ left: cell.x, top: cell.y, width: cell.w, height: cell.h }}>
          <button type="button" tabIndex={level === 'overview' ? 0 : -1} className="cell-head" onClick={click(() => { onCell(cell.grade, cell.branch); jump(fit(cell, size.w, size.h, 40, 1)); })}><span className="cell-name">{tx(`branch_${cell.branch}`)}</span><span className="cell-count">{t('topicsN', { n: cell.ids.length })}</span></button></div>)}
        <svg className="map-edges" width={l.w} height={l.h} aria-hidden="true">{l.edges.map((e) => { const on = related?.has(e.from) && related.has(e.to); return level === 'overview' && !on ? null : <path key={`${e.from}>${e.to}`} d={e.d} className={on ? 'on' : related ? 'off' : ''} />; })}</svg>
        {content.lessons.map((x) => { const b = l.nodes.get(x.id)!; if (!onScreen(b)) return null; const st = statusOf(x.id), dim = !visible(x.id) || (level === 'focus' && related && !related.has(x.id));
          return <button key={x.id} type="button" data-lesson={x.id} tabIndex={x.id === tabStop && level !== 'overview' ? 0 : -1} className={`map-node nd-${st} ${dim ? 'dim' : ''} ${x.id === current ? 'current' : ''} ${x.id === selected ? 'selected' : ''}`} style={{ left: b.x, top: b.y, width: b.w, height: b.h }}
            aria-label={`${x.title}. ${t('gradeN', { n: x.grade })}. ${tx(st)}${x.id === current ? `. ${t('current')}` : ''}`} aria-pressed={x.id === selected} onClick={click(() => { onSelect(x.id); jump(lessonCam(x.id, size.w, size.h)); })}>
            <span className="node-title">{x.title}</span><span className="node-status"><Icon name={STATUS_ICON[st]} size={16} /><span>{tx(st)}</span>{level === 'focus' && <span className="node-min">{t('minutesN', { n: x.estimatedMinutes })}</span>}</span>{x.id === current && <span className="node-here">{t('youAreHere')}</span>}</button>; })}
      </div>
      <div className="map-ruler ruler-x" aria-hidden="true">{l.grades.map((g) => <span key={g.grade} style={{ left: Math.max(g.x * c.z + c.x, Math.min(60, (g.x + g.w) * c.z + c.x - 90)), width: g.w * c.z }}>{level === 'overview' ? g.grade : t('gradeN', { n: g.grade })}</span>)}</div>
      {level === 'overview' && size.w > 700 && <div className="map-rows" aria-hidden="true" style={{ width: SIDE - 8 }}>{l.branches.map((b) => <span key={b.branch} style={{ top: b.y * c.z + c.y, height: b.h * c.z }}><i style={{ WebkitLineClamp: Math.max(1, Math.floor((b.h * c.z) / 15)) }}>{tx(`branch_${b.branch}`)}</i></span>)}</div>}
    </div>
    <div className="map-controls"><IconButton icon="plus" label={t('zoomIn')} onClick={() => zoomBy(1.4)} /><IconButton icon="minus" label={t('zoomOut')} onClick={() => zoomBy(1 / 1.4)} /><IconButton icon="fit" label={t('fitAll')} onClick={() => { onSelect(null); jump(all(size.w, size.h)); }} />
      {past.length > 0 && <IconButton icon="left" label={t('previousView')} onClick={() => { setSmooth(true); setCam(past.at(-1)!); setPast(past.slice(0, -1)); }} />}</div>
    <div className="map-levels" role="group" aria-label={t('mapLevels')}>{(['overview', 'cluster', 'focus'] as const).map((k) => <button key={k} type="button" aria-pressed={k === level} onClick={() => { const at = selected ?? current ?? content.lessons[0]!.id; if (k === 'overview') jump(all(size.w, size.h)); else if (k === 'focus') { onSelect(at); jump(lessonCam(at, size.w, size.h)); } else { const cell = l.cells.find((x) => x.ids.includes(at))!, f = fit(cell, size.w, size.h, 40, 1); jump(f.z >= 0.5 ? f : zoomAt(f, 0.62, size.w / 2, size.h / 2)); } }}>{t(`level_${k}`)}</button>)}</div>
    {level !== 'overview' && <svg className="minimap" viewBox={`-40 -40 ${l.w + 80} ${l.h + 80}`} aria-hidden="true" onPointerDown={(e) => { const b = e.currentTarget.getBoundingClientRect(), x = ((e.clientX - b.left) / b.width) * (l.w + 80) - 40, y = ((e.clientY - b.top) / b.height) * (l.h + 80) - 40; jump(clamp({ z: c.z, x: size.w / 2 - x * c.z, y: size.h / 2 - y * c.z }, l, size.w, size.h)); }}>
      {l.cells.map((x) => <rect key={`${x.grade}${x.branch}`} x={x.x} y={x.y} width={x.w} height={x.h} className="mini-cell" />)}{current && <circle cx={l.nodes.get(current)!.x + 115} cy={l.nodes.get(current)!.y + 50} r={80} className="mini-here" />}
      <rect x={-c.x / c.z} y={-c.y / c.z} width={size.w / c.z} height={size.h / c.z} className="mini-view" /></svg>}
  </div>;
}
