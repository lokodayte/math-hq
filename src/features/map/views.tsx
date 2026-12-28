import { useState } from 'react';
import { Link } from 'react-router';
import { RegionScene, SpotArt } from '../../art/scenes.tsx';
import { CoverageBar, CoverageKey } from '../../components/charts.tsx';
import { Icon } from '../../components/Icon.tsx';
import { Button, StatusBadge, STATUS_ICON, type NodeStatus } from '../../components/ui.tsx';
import type { Content } from '../../data/content.ts';
import { coverage } from '../../domain/analytics.ts';
import { linksOf, REGIONS, regionOf, type Milestone, type Station } from '../../domain/expedition.ts';
import type { Progress } from '../../domain/mastery.ts';
import { GRADES } from '../../domain/types.ts';
import { fmtDay, t, tx } from '../../i18n/index.ts';

interface Common { content: Content; statusOf: (id: string) => NodeStatus; current: string | null; selected: string | null; onSelect: (id: string) => void }

/* ---------- the personal route ---------- */
const BEND = [44, 92, 118, 92, 44, 26];
export function JourneyView({ content, statusOf, selected, onSelect, stations, stone, focusName, own }: Common & { own: boolean; stations: Station[]; stone: Milestone | null; focusName: string }) {
  const [all, setAll] = useState(false), here = stations.findIndex((s) => s.place === 'here'), cut = all ? 0 : Math.max(0, (here < 0 ? stations.filter((s) => s.place === 'behind').length : here) - 5), shown = stations.slice(cut);
  if (!stations.length) return <p className="empty">{t('journeyEmpty')}</p>;
  // Neighbouring stations in the same region are drawn as one land; a region may return later in the route.
  const lands: { region: Station['region']; from: number; stops: Station[] }[] = [];
  shown.forEach((s, i) => { const last = lands.at(-1); if (last?.region === s.region) last.stops.push(s); else lands.push({ region: s.region, from: i, stops: [s] }); });
  return <div className="journey"><p className="lead">{t(own ? 'journeyNote' : 'm.journeyNote')}</p>{cut > 0 && <Button small variant="quiet" onClick={() => setAll(true)}>{t('showEarlier', { n: cut })}</Button>}
    {lands.map((land) => <section key={land.from} className={`land land-${land.region}`}><div className="land-scene"><RegionScene region={land.region} /></div><header><h2>{t(`region_${land.region}`)}</h2><p>{t(`region_${land.region}_what`)}</p></header>
      <ol className="stops">{land.stops.map((s, k) => { const i = land.from + k, x = BEND[i % BEND.length]!, next = BEND[(i + 1) % BEND.length]!, last = i === shown.length - 1 && !stone, st = statusOf(s.lessonId), l = content.lesson.get(s.lessonId)!;
        return <li key={s.lessonId} className={`stop stop-${s.place} nd-${st} ${i === shown.length - 1 ? 'stop-end' : k === land.stops.length - 1 ? 'stop-last' : ''}`}>{!last && <svg className={`stop-road ${s.place === 'behind' ? 'walked' : ''}`} viewBox="0 0 150 100" preserveAspectRatio="none" aria-hidden="true"><path d={`M${x} 0C${x} 50 ${next} 50 ${next} 100`} /></svg>}
          <button type="button" data-lesson={s.lessonId} aria-pressed={selected === s.lessonId} aria-current={s.place === 'here' ? 'step' : undefined} onClick={() => onSelect(s.lessonId)}><span className="stop-mark" style={{ left: x }}><Icon name={STATUS_ICON[st]} size={20} /></span><span className="stop-text">{s.place === 'here' && <b className="stop-here">{focusName}</b>}<strong>{l.title}</strong><span className="stop-meta">{t('gradeN', { n: l.grade })} · {tx(st)}{s.place === 'behind' && s.day && ` · ${t('passedOn', { day: fmtDay(s.day) })}`}</span></span></button></li>; })}</ol></section>)}
    {stone && <section className="summit"><SpotArt name="flag" size={72} /><div><h2>{t('nextPeak')}</h2><p className="where-region">{t(`region_${stone.region}`)}</p><p>{t('milestoneText', { grade: stone.grade, n: stone.done, of: stone.total })}</p></div></section>}</div>;
}

/* ---------- the contents of every grade ---------- */
export function GradesView({ content, statusOf, current, selected, onSelect, progress }: Common & { progress: Progress }) {
  const mine = current ? content.lesson.get(current)!.grade : 4;
  return <div className="terraces"><CoverageKey />{GRADES.map((g) => { const ls = content.lessons.filter((l) => l.grade === g), c = coverage(content, progress, { grade: g });
    return <details key={g} className="terrace" open={g === mine}><summary><span className="terrace-n" aria-hidden="true">{g}</span><span className="terrace-head"><strong>{t('gradeN', { n: g })}</strong>{g === mine && current && <b className="stop-here">{t('youAreHere')}</b>}<span className="muted small">{t('topicsN', { n: ls.length })} · {t('gradeOpened', { n: c.started })} · {t('gradePracticed', { n: c.practiced })} · {t('gradeProficient', { n: c.proficient })}</span></span><CoverageBar c={c} label={t('gradeN', { n: g })} /></summary>
      <div className="terrace-body">{REGIONS.filter((r) => ls.some((l) => regionOf(l) === r)).map((r) => <section key={r} className={`land-${r}`}><h3><i aria-hidden="true" />{t(`region_${r}`)}</h3><ul>{ls.filter((l) => regionOf(l) === r).map((l) => <li key={l.id}><button type="button" data-lesson={l.id} aria-pressed={selected === l.id} className={l.id === current ? 'current' : ''} onClick={() => onSelect(l.id)}><span>{l.title}{l.id === current && <b className="stop-here">{t('youAreHere')}</b>}</span><StatusBadge status={statusOf(l.id)} /></button></li>)}</ul></section>)}</div></details>; })}</div>;
}

/* ---------- one topic and everything around it ---------- */
const NODE = 78, STEP = 92;
export function LinksView({ content, statusOf, current, selected, onSelect, lessonPath }: Common & { lessonPath?: (id: string) => string }) {
  const id = selected ?? current ?? content.lessons[0]!.id, l = content.lesson.get(id)!, k = linksOf(content, id);
  const cols: { title: string; ids: string[] }[] = [{ title: t('basis2'), ids: k.before[1] ?? [] }, { title: t('basis1'), ids: k.before[0] ?? [] }, { title: t('thisTopic'), ids: [id] }, { title: t('leadsTo'), ids: k.after }];
  const height = Math.max(...cols.map((c) => c.ids.length)) * STEP, y = (c: number, i: number) => (height - cols[c]!.ids.length * STEP) / 2 + i * STEP + (STEP - NODE) / 2, w = 21, gap = (100 - 4 * w) / 3;
  const lines = cols.slice(0, 3).flatMap((c, n) => c.ids.flatMap((a, i) => cols[n + 1]!.ids.flatMap((b, j) => (content.lesson.get(b)!.prerequisites.includes(a) ? [{ key: a + b, near: n > 0, d: `M${n * (w + gap) + w} ${y(n, i) + NODE / 2}C${n * (w + gap) + w + gap / 2} ${y(n, i) + NODE / 2} ${(n + 1) * (w + gap) - gap / 2} ${y(n + 1, j) + NODE / 2} ${(n + 1) * (w + gap)} ${y(n + 1, j) + NODE / 2}` }] : []))));
  const node = (x: string) => <button type="button" data-lesson={x} className={`link-node nd-${statusOf(x)} ${x === id ? 'centre' : ''}`} aria-current={x === id ? 'true' : undefined} onClick={() => onSelect(x)}><strong>{content.lesson.get(x)!.title}</strong><span><Icon name={STATUS_ICON[statusOf(x)]} size={14} />{tx(statusOf(x))}{x === current && ` · ${t('youAreHere')}`}</span></button>;
  const none = [t('noPrereq'), t('noPrereq'), '', t('unlocksNothing')], more = (title: string, note: string, ids: string[]) => <section><h3>{title}</h3><p className="muted small">{ids.length ? note : t('noFuture')}</p><ul className="link-row">{ids.map((x) => <li key={x}>{node(x)}</li>)}</ul></section>;
  return <div className="links"><label className="field links-pick"><span>{t('linksChoose')}</span><select value={id} onChange={(e) => onSelect(e.target.value)}>{GRADES.map((g) => <optgroup key={g} label={t('gradeN', { n: g })}>{content.lessons.filter((x) => x.grade === g).map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</optgroup>)}</select></label>
    <div className="link-graph" style={{ ['--h' as string]: `${height}px` }}><svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" aria-hidden="true">{lines.map((x) => <path key={x.key} d={x.d} className={x.near ? 'near' : ''} />)}</svg>
      {cols.map((c, n) => <section key={c.title} className={`link-col col-${n} ${c.ids.length ? '' : 'none'}`}><h3>{c.title}</h3><ul>{c.ids.map((x) => <li key={x}>{node(x)}</li>)}{!c.ids.length && <li className="muted small">{n === 0 ? '' : none[n]}</li>}</ul></section>)}</div>
    {lessonPath && <section className="link-parts"><h3>{t('lessonParts')}</h3><ul className="link-row parts">{(['explanation', 'workedExamples', 'practice', 'independent', 'summary'] as const).map((s, i) => <li key={s}><Link to={`${lessonPath(id)}/${i + 1}`}>{t(s)}</Link></li>)}</ul><p className="muted small">{t('gradeN', { n: l.grade })} · {t('exercisesN', { n: content.questionsByLesson.get(id)!.length })}</p></section>}
    <div className="two">{more(t('relatedTopics'), t('relatedNote'), k.related)}{more(t('futureTopics'), t('futureNote'), k.future)}</div></div>;
}
