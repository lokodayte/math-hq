import type { Content } from '../../data/content.ts';
import { BRANCHES, GRADES, type Branch } from '../../domain/types.ts';

export const NODE_W = 230, NODE_H = 104, GAP = 22, PAD = 26, HEAD = 58, COLS = 2, CELL_GAP = 40;
export interface Box { x: number; y: number; w: number; h: number }
export interface Cell extends Box { grade: number; branch: Branch; ids: string[] }
export interface Layout { nodes: Map<string, Box>; cells: Cell[]; grades: { grade: number; x: number; w: number }[]; branches: { branch: Branch; y: number; h: number }[]; w: number; h: number; edges: { from: string; to: string; d: string }[] }

/** Fixed positions: grade columns by branch rows. The picture never depends on progress, so a topic is always found in the same place. */
export function layoutMap(content: Content): Layout {
  const of = (g: number, b: Branch) => content.lessons.filter((l) => l.grade === g && l.branch === b).map((l) => l.id);
  const colW = COLS * NODE_W + (COLS - 1) * GAP + 2 * PAD;
  const branches: Layout['branches'] = [];
  let y = 0;
  for (const branch of BRANCHES) { const rows = Math.max(...GRADES.map((g) => Math.ceil(of(g, branch).length / COLS))), h = HEAD + rows * (NODE_H + GAP) - GAP + PAD; branches.push({ branch, y, h }); y += h + CELL_GAP; }
  const grades = GRADES.map((grade, i) => ({ grade, x: i * (colW + CELL_GAP), w: colW }));
  const nodes = new Map<string, Box>(), cells: Cell[] = [];
  for (const g of grades) for (const b of branches) {
    const ids = of(g.grade, b.branch);
    if (!ids.length) continue;
    ids.forEach((id, i) => nodes.set(id, { x: g.x + PAD + (i % COLS) * (NODE_W + GAP), y: b.y + HEAD + Math.floor(i / COLS) * (NODE_H + GAP), w: NODE_W, h: NODE_H }));
    cells.push({ grade: g.grade, branch: b.branch, ids, x: g.x, y: b.y, w: colW, h: HEAD + Math.ceil(ids.length / COLS) * (NODE_H + GAP) - GAP + PAD });
  }
  const edges: Layout['edges'] = [];
  for (const l of content.lessons) for (const p of l.prerequisites) {
    const a = nodes.get(p)!, b = nodes.get(l.id)!, right = b.x >= a.x + a.w;
    const [x1, y1, x2, y2] = right ? [a.x + a.w, a.y + a.h / 2, b.x, b.y + b.h / 2] : b.y > a.y ? [a.x + a.w / 2, a.y + a.h, b.x + b.w / 2, b.y] : [a.x + a.w / 2, a.y, b.x + b.w / 2, b.y + b.h];
    const k = right ? Math.max(20, (x2 - x1) / 2) : Math.max(14, Math.abs(y2 - y1) / 2), s = y2 >= y1 ? 1 : -1;
    edges.push({ from: p, to: l.id, d: right ? `M${x1} ${y1}C${x1 + k} ${y1} ${x2 - k} ${y2} ${x2} ${y2}` : `M${x1} ${y1}C${x1} ${y1 + k * s} ${x2} ${y2 - k * s} ${x2} ${y2}` });
  }
  return { nodes, cells, grades, branches, w: grades.at(-1)!.x + colW, h: y - CELL_GAP, edges };
}
export interface Camera { x: number; y: number; z: number }
export const MIN_Z = 0.1, MAX_Z = 2;
export type Level = 'overview' | 'cluster' | 'focus';
export const levelOf = (z: number): Level => (z < 0.5 ? 'overview' : z < 1.05 ? 'cluster' : 'focus');
export function fit(b: Box, vw: number, vh: number, margin = 30, max = MAX_Z): Camera {
  const z = Math.max(MIN_Z, Math.min(max, (vw - margin * 2) / b.w, (vh - margin * 2) / b.h));
  return { z, x: vw / 2 - (b.x + b.w / 2) * z, y: vh / 2 - (b.y + b.h / 2) * z };
}
export function zoomAt(c: Camera, z: number, px: number, py: number): Camera { const n = Math.max(MIN_Z, Math.min(MAX_Z, z)); return { z: n, x: px - ((px - c.x) / c.z) * n, y: py - ((py - c.y) / c.z) * n }; }
/** The map can never be dragged completely out of sight. */
export function clamp(c: Camera, l: Pick<Layout, 'w' | 'h'>, vw: number, vh: number): Camera { const m = 120; return { z: c.z, x: Math.min(vw - m, Math.max(m - l.w * c.z, c.x)), y: Math.min(vh - m, Math.max(m - l.h * c.z, c.y)) }; }
