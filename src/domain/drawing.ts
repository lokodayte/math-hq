/** A scratchpad page: strokes, shapes and short notes in a fixed 1000-unit wide coordinate system. No image, no history of what was undone. */
export type Ink = 'ink' | 'red' | 'green';
export type Shape = 'line' | 'rect' | 'circle' | 'triangle';
export type Item = { t: 'pen'; p: number[]; c: Ink } | { t: Shape; p: [number, number, number, number]; c: Ink } | { t: 'text'; x: number; y: number; s: string; c: Ink };
export interface Drawing { v: 1; w: number; h: number; items: Item[] }
export const PAD = { w: 1000, h: 520, maxItems: 600, maxPoints: 1200, maxText: 200, maxChars: 380_000 } as const;
export const emptyDrawing = (): Drawing => ({ v: 1, w: PAD.w, h: PAD.h, items: [] });
export const isBlank = (d: Drawing | null | undefined) => !d || d.items.length === 0;

export interface History { past: Item[][]; now: Item[]; future: Item[][] }
export const history = (items: Item[] = []): History => ({ past: [], now: items, future: [] });
const step = (h: History, now: Item[]): History => (now === h.now ? h : { past: [...h.past.slice(-49), h.now], now, future: [] });
export const add = (h: History, item: Item): History => (h.now.length >= PAD.maxItems ? h : step(h, [...h.now, item]));
export const clearAll = (h: History): History => (h.now.length ? step(h, []) : h);
export const undo = (h: History): History => (h.past.length ? { past: h.past.slice(0, -1), now: h.past.at(-1)!, future: [h.now, ...h.future] } : h);
export const redo = (h: History): History => (h.future.length ? { past: [...h.past, h.now], now: h.future[0]!, future: h.future.slice(1) } : h);

/** Drops points closer than two units: a smooth line needs far fewer points than a stylus reports. */
export function thin(p: number[]): number[] {
  const out = p.slice(0, 2);
  for (let i = 2; i + 1 < p.length; i += 2) if (Math.hypot(p[i]! - out.at(-2)!, p[i + 1]! - out.at(-1)!) >= 2 || i + 2 >= p.length) out.push(p[i]!, p[i + 1]!);
  return out.slice(0, PAD.maxPoints * 2);
}
const toSegment = (x: number, y: number, x1: number, y1: number, x2: number, y2: number) => { const dx = x2 - x1, dy = y2 - y1, l = dx * dx + dy * dy, k = l ? Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / l)) : 0; return Math.hypot(x - x1 - k * dx, y - y1 - k * dy); };
export function corners(i: { t: Shape; p: [number, number, number, number] }): number[] { const [a, b, c, d] = i.p; return i.t === 'rect' ? [a, b, c, b, c, d, a, d, a, b] : i.t === 'triangle' ? [(a + c) / 2, b, c, d, a, d, (a + c) / 2, b] : [a, b, c, d]; }
/** Whether the eraser at (x, y) touches an item. */
export function touches(i: Item, x: number, y: number, r = 14): boolean {
  if (i.t === 'text') return x >= i.x - r && x <= i.x + Math.max(20, i.s.length * 15) + r && y >= i.y - 28 - r && y <= i.y + 8 + r;
  if (i.t === 'circle') { const [a, b, c, d] = i.p, rx = Math.abs(c - a) / 2, ry = Math.abs(d - b) / 2; if (rx < 1 || ry < 1) return Math.hypot(x - a, y - b) <= r; const k = Math.hypot((x - (a + c) / 2) / rx, (y - (b + d) / 2) / ry); return Math.abs(k - 1) * Math.min(rx, ry) <= r; }
  const p = i.t === 'pen' ? i.p : corners(i);
  if (p.length < 4) return Math.hypot(x - p[0]!, y - p[1]!) <= r;
  for (let k = 0; k + 3 < p.length; k += 2) if (toSegment(x, y, p[k]!, p[k + 1]!, p[k + 2]!, p[k + 3]!) <= r) return true;
  return false;
}
export const eraseAt = (h: History, x: number, y: number, r?: number): History => { const left = h.now.filter((i) => !touches(i, x, y, r)); return left.length === h.now.length ? h : step(h, left); };

const INKS = new Set(['ink', 'red', 'green']), num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** A drawing read from storage or from another person is rebuilt field by field; anything unexpected is dropped. */
export function readDrawing(v: unknown): Drawing | null {
  const d = v as Partial<Drawing> | null;
  if (!d || typeof d !== 'object' || d.v !== 1 || !Array.isArray(d.items)) return null;
  const at = (n: number) => Math.round(Math.max(-50, Math.min(PAD.w + 50, n)));
  const items = d.items.slice(0, PAD.maxItems).flatMap((raw): Item[] => {
    const i = raw as unknown as Record<string, unknown> | null;
    if (!i || typeof i !== 'object') return [];
    const c = (INKS.has(String(i.c)) ? i.c : 'ink') as Ink, p = i.p;
    if (i.t === 'text') return num(i.x) && num(i.y) && typeof i.s === 'string' && i.s.trim() ? [{ t: 'text', x: at(i.x), y: at(i.y), s: i.s.slice(0, PAD.maxText), c }] : [];
    if (!Array.isArray(p) || !p.every(num) || p.length < 2 || p.length % 2) return [];
    if (i.t === 'pen') return [{ t: 'pen', p: p.slice(0, PAD.maxPoints * 2).map(at), c }];
    return ['line', 'rect', 'circle', 'triangle'].includes(String(i.t)) && p.length === 4 ? [{ t: i.t as Shape, p: p.map(at) as [number, number, number, number], c }] : [];
  });
  return { v: 1, w: PAD.w, h: PAD.h, items };
}
/** Small enough to be shared; the server checks the same limits. */
export const canShare = (d: Drawing) => d.items.length > 0 && d.items.length <= PAD.maxItems && JSON.stringify(d).length <= PAD.maxChars / 2;
