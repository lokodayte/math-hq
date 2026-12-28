import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { useStudent } from '../app/student.tsx';
import { add, clearAll, corners, eraseAt, history, PAD, readDrawing, redo, thin, undo, type Drawing, type History, type Ink, type Item, type Shape } from '../domain/drawing.ts';
import { t } from '../i18n/index.ts';
import { Confirm, IconButton } from './ui.tsx';

export const padKey = (questionId: string) => `pad:${questionId}`;
/** Draws a page made only of strokes, shapes and short notes, so it can be shown safely to someone else. */
export function DrawingView({ items, label, className = '' }: { items: Item[]; label: string; className?: string }) {
  return <svg viewBox={`0 0 ${PAD.w} ${PAD.h}`} className={`pad-page ${className}`} role="img" aria-label={label}>{items.map((i, k) => <Piece key={k} i={i} />)}</svg>;
}
const line = (p: number[]) => p.reduce((d, v, k) => d + (k % 2 ? ` ${v}` : `${k ? 'L' : 'M'}${v}`), '');
function Piece({ i }: { i: Item }) {
  const c = `ink-${i.c}`;
  if (i.t === 'text') return <text x={i.x} y={i.y} className={c}>{i.s}</text>;
  if (i.t === 'pen') return i.p.length < 4 ? <circle cx={i.p[0]} cy={i.p[1]} r={3} className={`${c} ink-dot`} /> : <path d={line(i.p)} className={c} />;
  if (i.t === 'circle') { const [a, b, x, y] = i.p; return <ellipse cx={(a + x) / 2} cy={(b + y) / 2} rx={Math.abs(x - a) / 2} ry={Math.abs(y - b) / 2} className={c} />; }
  return <path d={line(corners(i))} className={c} />;
}
type Tool = 'pen' | Shape | 'text' | 'erase';
const TOOLS: Tool[] = ['pen', 'line', 'rect', 'circle', 'triangle', 'text', 'erase'], INKS: Ink[] = ['ink', 'red', 'green'];

/** Freehand notes for one exercise. They stay on this device; nothing here is sent anywhere. */
export function Scratchpad({ questionId, onChange }: { questionId: string; onChange?: (d: Drawing | null) => void }) {
  const { store } = useStudent(), [h, setH] = useState<History | null>(null), [tool, setTool] = useState<Tool>('pen'), [ink, setInk] = useState<Ink>('ink'), [live, setLive] = useState<Item | null>(null), [note, setNote] = useState<{ x: number; y: number; s: string } | null>(null), [ask, setAsk] = useState(false);
  const svg = useRef<SVGSVGElement>(null), pointer = useRef<number | null>(null), start = useRef<[number, number]>([0, 0]), tell = useRef(onChange);
  tell.current = onChange;
  useEffect(() => { let on = true; setH(null); setNote(null); void store.getLocal(padKey(questionId)).then((v) => { if (!on) return; const d = readDrawing(v); setH(history(d?.items ?? [])); tell.current?.(d?.items.length ? d : null); }); return () => { on = false; }; }, [store, questionId]);
  const commit = (next: History) => { if (next === h) return; setH(next); const d: Drawing = { v: 1, w: PAD.w, h: PAD.h, items: next.now }; void store.setLocal(padKey(questionId), next.now.length ? d : undefined); tell.current?.(next.now.length ? d : null); };
  if (!h) return <p className="muted small">{t('loading')}</p>;
  const at = (e: PointerEvent): [number, number] => { const b = svg.current!.getBoundingClientRect(); return [Math.round(((e.clientX - b.left) / b.width) * PAD.w), Math.round(((e.clientY - b.top) / b.height) * PAD.h)]; };
  const down = (e: PointerEvent) => {
    // One pointer draws; a resting palm or a second finger is ignored.
    if (e.button !== 0 || pointer.current !== null) return;
    const [x, y] = at(e);
    if (tool === 'text') { e.preventDefault(); if (!note) setNote({ x: Math.min(x, PAD.w - 260), y, s: '' }); return; }
    pointer.current = e.pointerId; start.current = [x, y]; svg.current!.setPointerCapture(e.pointerId);
    if (tool === 'erase') commit(eraseAt(h, x, y)); else setLive(tool === 'pen' ? { t: 'pen', p: [x, y], c: ink } : { t: tool, p: [x, y, x, y], c: ink });
  };
  const move = (e: PointerEvent) => {
    if (pointer.current !== e.pointerId) return;
    const [x, y] = at(e);
    if (tool === 'erase') commit(eraseAt(h, x, y));
    else if (live?.t === 'pen') setLive({ ...live, p: [...live.p, x, y] });
    else if (live && live.t !== 'text') setLive({ ...live, p: [...start.current, x, y] });
  };
  const up = (e: PointerEvent) => {
    if (pointer.current !== e.pointerId) return;
    pointer.current = null; setLive(null);
    if (live?.t === 'pen') commit(add(h, { ...live, p: thin(live.p) }));
    else if (live && live.t !== 'text' && Math.hypot(live.p[2] - live.p[0], live.p[3] - live.p[1]) > 6) commit(add(h, live));
  };
  const write = () => { if (note?.s.trim()) commit(add(h, { t: 'text', x: note.x, y: note.y, s: note.s.trim().slice(0, PAD.maxText), c: ink })); setNote(null); };
  return <section className="pad" aria-label={t('pad')} onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !(e.target instanceof HTMLInputElement)) { e.preventDefault(); commit(e.shiftKey ? redo(h) : undo(h)); } }}>
    <div className="pad-tools" role="toolbar" aria-label={t('padTools')}>{TOOLS.map((k) => <IconButton key={k} icon={`pad-${k}`} label={t(`pad_${k}`)} aria-pressed={tool === k} onClick={() => { write(); setTool(k); }} />)}<span className="pad-gap" />
      {INKS.map((c) => <button key={c} type="button" className={`pad-ink ink-${c}`} aria-label={t(`padInk_${c}`)} title={t(`padInk_${c}`)} aria-pressed={ink === c} onClick={() => setInk(c)}><span /></button>)}<span className="pad-gap" />
      <IconButton icon="undo" label={t('padUndo')} disabled={!h.past.length} onClick={() => commit(undo(h))} /><IconButton icon="redo" label={t('padRedo')} disabled={!h.future.length} onClick={() => commit(redo(h))} /><IconButton icon="trash" label={t('padClear')} disabled={!h.now.length} onClick={() => setAsk(true)} /></div>
    <div className="pad-sheet"><svg ref={svg} viewBox={`0 0 ${PAD.w} ${PAD.h}`} className={`pad-page live tool-${tool}`} role="img" aria-label={t('padPage', { n: h.now.length })} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <path className="pad-grid" d={`${Array.from({ length: 19 }, (_, i) => `M${(i + 1) * 50} 0V${PAD.h}`).join('')}${Array.from({ length: 10 }, (_, i) => `M0 ${(i + 1) * 50}H${PAD.w}`).join('')}`} />
      {h.now.map((i, k) => <Piece key={k} i={i} />)}{live && <Piece i={live} />}</svg>
      {note && <input className="pad-note" autoFocus maxLength={PAD.maxText} aria-label={t('pad_text')} style={{ left: `${(note.x / PAD.w) * 100}%`, top: `${(note.y / PAD.h) * 100}%` }} value={note.s} onChange={(e) => setNote({ ...note, s: e.target.value })} onBlur={write} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); write(); } if (e.key === 'Escape') setNote(null); }} />}</div>
    <p className="muted small">{t('padPrivate')}</p>
    <Confirm open={ask} title={t('padClear')} body={t('padClearBody')} confirm={t('padClearDo')} onClose={() => setAsk(false)} onConfirm={() => commit(clearAll(h))} /></section>;
}
