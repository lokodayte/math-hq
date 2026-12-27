/** Splits supplied plain-text mathematics into display parts. Joining `source` of all parts returns the original text unchanged. */
export type MathNode =
  | { kind: 'text'; source: string }
  | { kind: 'fraction'; source: string; top: MathNode[]; bottom: MathNode[] }
  | { kind: 'root'; source: string; degree: string; body: MathNode[] }
  | { kind: 'sup' | 'sub'; source: string; body: MathNode[] };

const DEGREE: Record<string, string> = { '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', 'ⁿ': 'n' };
const FN = '(?:arcsin|arccos|arctg|arcctg|sin|cos|ctg|tg|log|lg|ln)';
const SMALL = '[²³⁴⁵⁶⁰¹ⁿ₀₁₂₃₄₅₆ₙₓᵧₐ]*';
/** Things that can stand above or below a fraction bar without parentheses. "0,1/2" is an interval end, not 0.1 over 2, so commas are excluded. */
const ATOM = new RegExp(`^(?:${FN}${SMALL}[a-zA-Zα-ωπ]${SMALL}|√\\d+|\\d+(?:√\\d+)?(?:[a-zA-Zα-ωπ]${SMALL})*|(?:[a-zA-Zα-ωπ]${SMALL})+)`);
const RAW_FN = new RegExp(FN);

function group(s: string, i: number): number {
  const open = s[i], close = open === '(' ? ')' : '}';
  let depth = 0;
  for (let j = i; j < s.length; j++) { if (s[j] === open) depth++; else if (s[j] === close && --depth === 0) return j + 1; }
  return -1;
}
/** End of an operand starting at `i`, or -1. */
function operand(s: string, i: number): number {
  if (s[i] === '(') { const e = group(s, i); if (e < 0) return -1; let j = e; while ('²³⁴⁵⁶ⁿ'.includes(s[j] ?? ' ')) j++; return j; }
  const m = ATOM.exec(s.slice(i));
  return m ? i + m[0].length : -1;
}
const strip = (x: string) => (x[0] === '(' && group(x, 0) === x.length ? x.slice(1, -1) : x);

export function parseMath(s: string): MathNode[] {
  const out: MathNode[] = [];
  let text = '';
  const flush = () => { if (text) { out.push({ kind: 'text', source: text }); text = ''; } };
  const add = (n: MathNode, end: number) => { flush(); out.push(n); return end; };
  for (let i = 0; i < s.length;) {
    const c = s[i]!, before = s[i - 1] ?? ' ';
    const rootAt = c === '√' ? i : c in DEGREE && s[i + 1] === '√' && !/[\wα-ωπ)]/.test(before) ? i + 1 : -1;
    if (rootAt >= 0) {
      const from = rootAt + 1, e = s[from] === '(' ? group(s, from) : from + (/^(?:\d+(?:,\d+)?|[a-zα-ω])[²³⁴⁵⁶]?/.exec(s.slice(from))?.[0].length ?? 0);
      if (e > from) {
        const source = s.slice(i, e);
        if (s[e] !== '/' || !/^[\d(a-zα-ωπ]/.test(s[e + 1] ?? '')) { i = add({ kind: 'root', source, degree: rootAt > i ? DEGREE[c]! : '', body: parseMath(strip(s.slice(from, e))) }, e); continue; }
        const be = operand(s, e + 1);
        if (be > 0) { i = add({ kind: 'fraction', source: s.slice(i, be), top: [{ kind: 'root', source, degree: rootAt > i ? DEGREE[c]! : '', body: parseMath(strip(s.slice(from, e))) }], bottom: parseMath(strip(s.slice(e + 1, be))) }, be); continue; }
      }
    }
    if ((c === '^' || c === '_') && i > 0) {
      const from = i + 1;
      const e = s[from] === '(' || s[from] === '{' ? group(s, from) : from + (/^[−-]?(?:\d+|[a-zα-ω])/.exec(s.slice(from))?.[0].length ?? 0);
      if (e > from) { const raw = s.slice(from, e); i = add({ kind: c === '^' ? 'sup' : 'sub', source: s.slice(i, e), body: parseMath(/^[({]/.test(raw) ? raw.slice(1, -1) : raw) }, e); continue; }
    }
    if (!/[a-zA-Zα-ωπ\d\u0531-\u0587]/.test(before) || (c === '(' && !RAW_FN.test(s.slice(Math.max(0, i - 6), i)) && !/[a-zA-Zα-ω]/.test(before))) {
      const e = operand(s, i);
      if (e > 0 && s[e] === '/' && s[e + 1] !== '/') {
        const be = operand(s, e + 1);
        // «կմ/ժ» and similar units have no operand here and stay as they are.
        if (be > 0 && s[be] !== '/') { i = add({ kind: 'fraction', source: s.slice(i, be), top: parseMath(strip(s.slice(i, e))), bottom: parseMath(strip(s.slice(e + 1, be))) }, be); continue; }
      }
      if (e > 0 && s[i] !== '(' && s[e] !== '/' && !s.slice(i, e).includes('√')) { text += s.slice(i, e); i = e; continue; }
    }
    text += c; i++;
  }
  flush();
  return out;
}
export const mathSource = (nodes: MathNode[]): string => nodes.map((n) => n.source).join('');
