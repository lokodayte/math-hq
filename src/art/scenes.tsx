import type { ReactNode } from 'react';
import type { Region } from '../domain/expedition.ts';

/**
 * Original geometric illustrations. They are drawn from triangles, arcs and grids, use only design tokens through classes,
 * and are decorative: every meaning they carry is also written next to them.
 */
export function Svg({ box, className, children, fit = 'xMidYMid meet' }: { box: string; className?: string; children: ReactNode; fit?: string }) {
  return <svg viewBox={box} preserveAspectRatio={fit} className={`art ${className ?? ''}`} aria-hidden="true" focusable="false">{children}</svg>;
}
/** A mountain of two facets with an optional snow line; `lean` moves the summit sideways. */
function Peak({ x, y, w, h, lean = 0.45, snow = 0, a = 'f-sage', b = 'f-green' }: { x: number; y: number; w: number; h: number; lean?: number; snow?: number; a?: string; b?: string }) {
  const sx = x + w * lean, top = y - h, foot = x + w * (lean + 0.1), cut = (k: number, px: number) => `${sx + (px - sx) * k} ${top + h * k}`;
  return <g><path className={a} d={`M${x} ${y}L${sx} ${top}L${foot} ${y}z`} /><path className={b} d={`M${foot} ${y}L${sx} ${top}L${x + w} ${y}z`} />
    {snow > 0 && <><path className="f-snow" d={`M${sx} ${top}L${cut(snow, x)}L${cut(snow * 0.72, x + w * 0.2)}L${cut(snow * 1.05, foot - w * 0.06)}L${cut(snow * 0.8, foot)}z`} /><path className="f-snow-shade" d={`M${sx} ${top}L${cut(snow * 0.8, foot)}L${cut(snow * 1.1, foot + w * 0.12)}L${cut(snow * 0.75, x + w * 0.8)}L${cut(snow, x + w)}z`} /></>}</g>;
}
const Ticks = ({ x1, x2, y, n }: { x1: number; x2: number; y: number; n: number }) => <path className="s-paper" d={`M${x1} ${y}H${x2}${Array.from({ length: n + 1 }, (_, i) => `M${x1 + ((x2 - x1) * i) / n} ${y - (i % 5 ? 4 : 7)}v${i % 5 ? 8 : 14}`).join('')}`} />;

const REGION_ART: Record<Region, ReactNode> = {
  // Green valleys whose road is a number line.
  number: <><path className="f-sky" d="M0 0h320v180H0z" /><circle className="f-gold" cx="252" cy="46" r="20" /><Peak x={150} y={122} w={150} h={64} a="f-soft" b="f-sage" /><path className="f-soft" d="M0 112Q70 70 150 104T320 96V180H0z" /><path className="f-sage" d="M0 138Q90 100 190 132T320 124V180H0z" /><path className="f-green" d="M0 164Q120 132 320 156V180H0z" /><path className="s-soft" d="M18 132Q80 108 150 126M24 142Q90 118 176 138M200 134Q260 122 312 130M214 142Q262 132 316 138" /><Ticks x1={24} x2={296} y={166} n={20} /></>,
  // Golden fields cut into equal parts, under a sun of eight sectors.
  fractions: <><path className="f-sky" d="M0 0h320v180H0z" /><g transform="translate(70 52)">{Array.from({ length: 8 }, (_, i) => <path key={i} className={i < 6 ? 'f-accent' : 'f-accent-soft'} d={`M0 0L${30 * Math.sin((i * Math.PI) / 4)} ${-30 * Math.cos((i * Math.PI) / 4)}A30 30 0 0 1 ${30 * Math.sin(((i + 1) * Math.PI) / 4)} ${-30 * Math.cos(((i + 1) * Math.PI) / 4)}z`} />)}<path className="s-paper thin" d="M0-30V30M-30 0H30M-21-21 21 21M21-21-21 21" /></g><path className="f-stone" d="M0 96L320 78V180H0z" />{Array.from({ length: 6 }, (_, i) => <path key={i} className={['f-gold', 'f-gold-soft', 'f-gold', 'f-sage', 'f-gold', 'f-gold-soft'][i]} d={`M${160 + (i - 3) * 34} 88L${160 + (i - 2) * 34} ${87 - i * 0.2}L${160 + (i - 2) * 92} 180L${160 + (i - 3) * 92} 180z`} />)}<path className="s-paper thin" d="M108 108H214M84 128H238M48 152H276" /></>,
  // Terracotta canyons joined by a balance beam and a parabolic arch.
  algebra: <><path className="f-sky" d="M0 0h320v180H0z" /><circle className="f-gold" cx="160" cy="44" r="16" /><path className="f-accent-soft" d="M0 74h46v14h30v18h26v74H0zM320 66h-52v18h-28v16h-24v80h104z" /><path className="f-accent" d="M0 104h34v16h28v18h24v42H0zM320 98h-38v18h-28v18h-26v46h92z" /><path className="f-accent-dark" d="M0 138h26v14h30v28H0zM320 134h-30v16h-30v30h60z" /><path className="s-green thick" d="M62 118H258" /><path className="s-green" d="M62 118Q160 218 258 118" /><path className="s-green thin" d="M94 118v26M127 118v42M160 118v50M193 118v42M226 118v26" /><path className="f-green" d="M160 98l12 20h-24z" /></>,
  // Mountains drawn as constructions: heights, right angles, arcs.
  geometry: <><path className="f-sky" d="M0 0h320v180H0z" /><circle className="s-gold" cx="258" cy="50" r="24" /><path className="s-gold thin" d="M258 50L275 33" /><circle className="f-gold" cx="258" cy="50" r="3" /><Peak x={150} y={152} w={170} h={86} a="f-soft" b="f-sage" /><Peak x={14} y={160} w={220} h={126} snow={0.26} /><path className="s-accent dash" d="M113 34V160" /><path className="s-accent" d="M113 148h12v12M38 160A24 24 0 0 0 32 142" /><path className="f-stone" d="M0 160H320V180H0z" /><path className="s-stone thin" d="M0 170H320" /></>,
  // A ridge that follows a sine wave, measured with a protractor.
  trig: <><path className="f-sky" d="M0 0h320v180H0z" /><path className="f-soft" d={`M0 ${100}${wave(0, 320, 74, 26, 160, 0)}V180H0z`} /><path className="f-sage" d={`M0 128${wave(0, 320, 112, 24, 160, 1.6)}V180H0z`} /><path className="f-green" d="M0 152H320V180H0z" /><path className="s-accent" d={`M0 100${wave(0, 320, 74, 26, 160, 0)}`} /><path className="f-gold-soft" d="M104 152A56 56 0 0 1 216 152z" /><path className="s-stone-dark" d="M104 152A56 56 0 0 1 216 152z" /><path className="s-stone-dark thin" d={Array.from({ length: 11 }, (_, i) => { const a = (Math.PI * (i + 1)) / 12; return `M${160 + 56 * Math.cos(a)} ${152 - 56 * Math.sin(a)}L${160 + 48 * Math.cos(a)} ${152 - 48 * Math.sin(a)}`; }).join('')} /><path className="s-accent thick" d="M160 152L196 104" /><circle className="f-accent" cx="160" cy="152" r="5" /></>,
  // A sage forest whose tree tops form a distribution.
  data: <><path className="f-sky" d="M0 0h320v180H0z" /><path className="f-soft" d="M0 120Q160 84 320 120V180H0z" />{Array.from({ length: 13 }, (_, i) => { const x = 28 + i * 22, h = 22 + 82 * Math.exp(-(((i - 6) / 2.9) ** 2)); return <g key={i}><path className={i % 2 ? 'f-sage' : 'f-green'} d={`M${x} ${156 - h}L${x + 10} ${156 - h * 0.35}H${x - 10}zM${x} ${156 - h * 0.72}L${x + 11} 156H${x - 11}z`} /><path className="s-stone-dark" d={`M${x} 156v8`} /></g>; })}<path className="s-accent" d={`M16 136${Array.from({ length: 60 }, (_, k) => { const i = (k / 59) * 12.6 - 0.3; return `L${28 + i * 22} ${152 - 22 - 86 * Math.exp(-(((i - 6) / 2.9) ** 2))}`; }).join('')}`} /><path className="f-stone" d="M0 164H320V180H0z" /></>,
  // The highest summits: a curve, its tangent, and the area below it.
  calculus: <><path className="f-sky" d="M0 0h320v180H0z" /><Peak x={186} y={166} w={134} h={120} snow={0.3} a="f-soft" b="f-sage" /><Peak x={0} y={166} w={130} h={92} snow={0.24} a="f-soft" b="f-sage" /><path className="f-green" d="M36 166C96 160 112 30 166 30S232 150 288 166z" />{Array.from({ length: 9 }, (_, i) => <path key={i} className="s-soft thin" d={`M${84 + i * 18} 166V${[128, 92, 60, 40, 32, 40, 62, 94, 126][i]}`} />)}<path className="s-accent" d="M56 128L160 -8" /><path className="s-paper" d="M36 166C96 160 112 30 166 30S232 150 288 166" /><circle className="f-accent" cx="112" cy="84" r="5" /><path className="f-stone" d="M0 166H320V180H0z" /></>,
};
function wave(from: number, to: number, mid: number, amp: number, period: number, phase: number): string {
  let d = '';
  for (let x = from; x <= to; x += 8) d += `L${x} ${(mid - amp * Math.sin((x / period) * 2 * Math.PI + phase)).toFixed(1)}`;
  return d;
}
export function RegionScene({ region, className }: { region: Region; className?: string }) { return <Svg box="0 0 320 180" fit="xMidYMid slice" className={`scene ${className ?? ''}`}>{REGION_ART[region]}</Svg>; }

/** The welcome panorama. The road carries one marker for each stage of today, so it is a picture of real progress. */
export function Panorama({ stages, className }: { stages: ('done' | 'next' | 'open')[]; className?: string }) {
  const road: [number, number][] = [[70, 366], [178, 336], [300, 342], [392, 300], [366, 252], [440, 214], [520, 176], [560, 122]];
  const at = (k: number): [number, number] => { const p = k * (road.length - 1), i = Math.min(road.length - 2, Math.floor(p)), f = p - i; return [road[i]![0] + (road[i + 1]![0] - road[i]![0]) * f, road[i]![1] + (road[i + 1]![1] - road[i]![1]) * f]; };
  const n = Math.max(1, stages.length);
  return <Svg box="0 0 800 400" fit="xMaxYMax slice" className={`panorama ${className ?? ''}`}>
    <circle className="f-gold" cx="300" cy="104" r="40" /><circle className="s-gold thin" cx="300" cy="104" r="56" /><circle className="s-gold thin dash" cx="300" cy="104" r="72" />
    <path className="s-stone thin" d="M0 176Q200 150 420 182T800 160M0 190Q220 166 440 196T800 176M0 206Q230 184 450 212T800 194" />
    <Peak x={150} y={300} w={280} h={134} lean={0.5} snow={0.22} a="f-soft" b="f-sage" /><Peak x={330} y={312} w={470} h={236} lean={0.48} snow={0.3} />
    <path className="f-stone" d="M0 300L120 280L260 296L420 284L620 300L800 280V400H0z" /><path className="f-soft" d="M0 326L150 306L330 330L520 312L800 332V400H0z" /><path className="f-sage" d="M0 362L200 350L420 372L640 352L800 368V400H0z" />
    <g className="f-gold-soft"><path d="M560 340l60-10 26 16-62 12zM634 326l54-6 30 14-58 8z" /></g><g className="s-green thin"><path d="M568 341l60-10M576 346l60-10M642 327l54-6M650 332l54-6" /></g>
    <path className="s-paper road" d={`M${road.map((p) => p.join(' ')).join('L')}`} /><path className="s-accent dash" d={`M${road.map((p) => p.join(' ')).join('L')}`} />
    {stages.map((s, i) => { const [x, y] = at(n === 1 ? 0.5 : 0.04 + (i / (n - 1)) * 0.9); return <g key={i} transform={`translate(${x} ${y})`}>{s === 'next' && <circle className="s-accent" r="19" />}<circle className={s === 'done' ? 'f-green s-snow' : s === 'next' ? 'f-accent s-snow' : 'f-snow s-green'} r="12" />{s === 'done' && <path className="s-snow" d="M-5 0l4 4 7-8" />}</g>; })}
    <path className="s-green" d="M562 118V78" /><path className={stages.length > 0 && stages.every((s) => s === 'done') ? 'f-accent' : 'f-gold'} d="M562 78l28 9-28 10z" />
  </Svg>;
}

/** A band of interlocking rhombs, after the plain geometry of woven borders. */
export function Band({ className }: { className?: string }) {
  return <svg className={`art band ${className ?? ''}`} aria-hidden="true" focusable="false" height="14" width="100%"><defs><pattern id="mhq-band" width="28" height="14" patternUnits="userSpaceOnUse"><path className="f-accent" d="M14 2l5 5-5 5-5-5z" /><path className="f-green" d="M0 2l5 5-5 5zM28 2l-5 5 5 5z" /><path className="s-green thin" d="M0 .5H28M0 13.5H28" /></pattern></defs><rect width="100%" height="14" fill="url(#mhq-band)" /></svg>;
}

export type Spot = 'review' | 'explain' | 'practice' | 'check' | 'assignment' | 'rest' | 'flag' | 'sign' | 'notes';
const SPOT: Record<Spot, ReactNode> = {
  review: <><path className="s-green thick" d="M32 12a20 20 0 1 1-18.5 12.4" /><path className="f-green" d="M8 28l6-13 10 9z" /><path className="s-accent" d="M32 32L40 21M32 32h-9" /><circle className="f-accent" cx="32" cy="32" r="3.5" /></>,
  explain: <><path className="f-gold-soft s-green" d="M8 16l16-5 16 5 16-5v37l-16 5-16-5-16 5z" /><path className="s-green thin" d="M24 11v37M40 16v37" /><path className="s-accent dash" d="M13 42l9-10 12 5 6-12 11-4" /><circle className="f-accent" cx="51" cy="21" r="3.5" /></>,
  practice: <><path className="f-gold s-green" d="M10 46L42 14l8 8-32 32-11 3z" /><path className="s-green thin" d="M36 20l8 8M14 42l8 8" /><path className="f-soft s-green" d="M34 56h22V34z" /><path className="s-green thin" d="M40 56v-4M46 56v-4M52 56v-4" /></>,
  check: <><path className="f-sage" d="M6 54L28 20l10 34z" /><path className="f-green" d="M38 54L28 20l30 34z" /><path className="s-green" d="M28 20V6" /><path className="f-accent" d="M28 6l16 5-16 6z" /><path className="s-snow" d="M22 42l6 6 11-13" /></>,
  assignment: <><path className="f-surface s-green" d="M8 16h48v34H8z" /><path className="s-green" d="M8 16l24 19 24-19" /><path className="f-accent" d="M32 40l8 6-8 8-8-8z" /></>,
  rest: <><path className="f-gold" d="M50 10a11 11 0 1 0 6 18 13 13 0 0 1-6-18z" /><path className="f-sage" d="M6 54L28 22l8 32z" /><path className="f-green" d="M36 54l-8-32 28 32z" /><path className="f-gold-soft" d="M22 54l6-14 7 14z" /></>,
  flag: <><path className="f-sage" d="M4 56L30 24l8 32z" /><path className="f-green" d="M38 56l-8-32 30 32z" /><path className="s-green" d="M30 24V6" /><path className="f-accent" d="M30 6l20 6-20 7z" /></>,
  sign: <><path className="s-green thick" d="M32 58V8" /><path className="f-gold s-green" d="M32 12h20l6 6-6 6H32z" /><path className="f-soft s-green" d="M32 28H12l-6 6 6 6h20z" /></>,
  notes: <><path className="f-surface s-green" d="M12 8h40v48H12z" /><path className="s-stone thin" d="M18 18h28M18 26h28M18 34h28M18 42h28M22 12v40M32 12v40M42 12v40" /><path className="s-accent" d="M18 46C26 46 28 20 46 18" /></>,
};
export function SpotArt({ name, size = 64 }: { name: Spot; size?: number }) { return <svg viewBox="0 0 64 64" width={size} height={size} className="art spot" aria-hidden="true" focusable="false">{SPOT[name]}</svg>; }

export type BadgeName = 'first-step' | 'fractions' | 'i-did-it' | 'solid' | 'solo' | 'summit';
const BADGE: Record<BadgeName, ReactNode> = {
  'first-step': <><path className="f-green" d="M26 66h48v8H26zM36 56h38v8H36zM48 46h26v8H48z" /><path className="s-accent" d="M30 56l12-13 10 2 12-17" /><circle className="f-accent" cx="64" cy="28" r="5" /></>,
  fractions: <>{Array.from({ length: 6 }, (_, i) => { const a = (i * Math.PI) / 3, b = a + Math.PI / 3; return <path key={i} className={i % 2 ? 'f-gold' : 'f-accent'} d={`M50 50L${50 + 24 * Math.sin(a)} ${50 - 24 * Math.cos(a)}A24 24 0 0 1 ${50 + 24 * Math.sin(b)} ${50 - 24 * Math.cos(b)}z`} />; })}<path className="s-snow" d="M50 26V74M29.2 38L70.8 62M70.8 38L29.2 62" /></>,
  'i-did-it': <><path className="s-stone-dark dash" d="M28 70C28 52 44 62 44 46" /><path className="s-accent" d="M44 46C44 34 58 40 66 26" /><path className="f-accent" d="M70 20l1 13-11-6z" /><path className="s-green thick" d="M58 58l7 8 13-17" /></>,
  solid: <><path className="f-green" d="M28 62h20v12H28zM52 62h20v12H52z" /><path className="f-sage" d="M40 48h20v12H40z" /><path className="f-gold" d="M50 24l11 11-11 11-11-11z" /></>,
  solo: <><circle className="f-gold-soft s-green" cx="50" cy="50" r="24" /><path className="f-accent" d="M50 32l7 18H43z" /><path className="f-green" d="M50 68l7-18H43z" /><path className="s-green thin" d="M50 22v6M50 72v6M22 50h6M72 50h6" /></>,
  summit: <><path className="f-sage" d="M20 74L46 34l12 40z" /><path className="f-green" d="M58 74L46 34l34 40z" /><path className="f-snow" d="M46 34l-7 11 6-2 5 4 3-5 3 3z" /><path className="s-green" d="M46 34V16" /><path className="f-accent" d="M46 16l18 6-18 6z" /></>,
};
/** An eight-sided stone medallion; one not reached yet is drawn as an outline only. */
export function BadgeArt({ name, earned = true, size = 84 }: { name: BadgeName; earned?: boolean; size?: number }) {
  return <svg viewBox="0 0 100 100" width={size} height={size} className={`art medal ${earned ? '' : 'medal-open'}`} aria-hidden="true" focusable="false"><path className="f-stone" d="M31 4h38l27 27v38L69 96H31L4 69V31z" /><path className="f-surface s-stone-dark" d="M34 11h32l23 23v32L66 89H34L11 66V34z" />{BADGE[name]}</svg>;
}
