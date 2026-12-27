import { Fragment, memo, type ReactNode } from 'react';
import { parseMath, type MathNode } from '../domain/mathText.ts';

/** The stacked picture is hidden from assistive technology, which gets the original linear text instead. */
function draw(n: MathNode, key: number): ReactNode {
  switch (n.kind) {
    case 'text': return <Fragment key={key}>{n.source}</Fragment>;
    case 'fraction': return <span key={key} className="mfrac"><span>{n.top.map(draw)}</span><span className="mbar" /><span>{n.bottom.map(draw)}</span></span>;
    case 'root': return <span key={key} className="mroot">{n.degree && <sup className="mdeg">{n.degree}</sup>}<svg viewBox="0 0 10 20" preserveAspectRatio="none" aria-hidden="true"><path d="M0 12 L2.5 10.5 L5.5 19 L10 .8" /></svg><span>{n.body.map(draw)}</span></span>;
    case 'sup': return <sup key={key}>{n.body.map(draw)}</sup>;
    case 'sub': return <sub key={key}>{n.body.map(draw)}</sub>;
  }
}
export const MathText = memo(function MathText({ children }: { children: string }) {
  return <>{parseMath(children).map((n, i) => (n.kind === 'text' ? <Fragment key={i}>{n.source}</Fragment>
    : <span key={i} className="math"><span className="sr-only">{n.source}</span><span aria-hidden="true">{draw(n, 0)}</span></span>))}</>;
});
