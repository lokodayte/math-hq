import { useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { SpotArt, type Spot } from '../../art/scenes.tsx';
import type { Content } from '../../data/content.ts';
import type { Milestone, Station } from '../../domain/expedition.ts';
import type { Progress } from '../../domain/mastery.ts';
import { BRANCHES, GRADES, type Lesson } from '../../domain/types.ts';
import { t, tx } from '../../i18n/index.ts';
import { Icon } from '../../components/Icon.tsx';
import { Button, IconButton, StatusBadge, Tabs, type NodeStatus } from '../../components/ui.tsx';
import { searchKey } from '../library/LibraryPages.tsx';
import { MapCanvas, type MapHandle } from './MapCanvas.tsx';
import { GradesView, JourneyView, LinksView } from './views.tsx';

const VIEW_ART: Record<'journey' | 'grades' | 'universe' | 'links', Spot> = { journey: 'flag', grades: 'check', universe: 'explain', links: 'sign' };

const VIEWS = ['journey', 'grades', 'universe', 'links'] as const;
type View = (typeof VIEWS)[number];
export interface Layer { id: string; label: string; match: (id: string) => boolean }
/** One map for both people, in four connected views. The caller supplies the meaning of each node and the content of its panel. */
export function KnowledgeMap({ content, progress, stations, stone, statusOf, statuses, current, locateLabel, panel, include = () => true, storageKey, hint, layers = [], lessonPath }: {
  progress: Progress; stations: Station[]; stone: Milestone | null; layers?: Layer[]; lessonPath?: (id: string) => string;
  content: Content; statusOf: (id: string) => NodeStatus; statuses: readonly NodeStatus[]; current: string | null; locateLabel: string; panel: (l: Lesson, select: (id: string) => void, inLinks: boolean) => ReactNode; include?: (l: Lesson) => boolean; storageKey: string; hint?: ReactNode;
}) {
  const [params, setParams] = useSearchParams(), asked = params.get('lesson'), selected = asked && content.lesson.has(asked) ? asked : null, wanted = params.get('view') as View, view: View = VIEWS.includes(wanted) ? wanted : 'journey';
  const [mode, setMode] = useState<'map' | 'list'>(() => (matchMedia('(max-width: 640px)').matches ? 'list' : 'map'));
  const [q, setQ] = useState(''), [grade, setGrade] = useState(''), [branch, setBranch] = useState(''), [status, setStatus] = useState(''), [layer, setLayer] = useState(''), [cell, setCell] = useState<{ grade: number; branch: string } | null>(null);
  const map = useRef<MapHandle>(null), box = useRef<HTMLDivElement>(null), first = useRef(selected);
  const select = (id: string | null) => setParams((p) => { const n = new URLSearchParams(p); if (id) n.set('lesson', id); else n.delete('lesson'); return n; }, { replace: true });
  const show = (v: View, id: string | null = selected) => setParams((p) => { const n = new URLSearchParams(p); n.set('view', v); if (id) n.set('lesson', id); else n.delete('lesson'); return n; });
  // Searching and filtering belong to the whole map, so using them from another view opens it.
  const whole = (f: () => void) => { if (view !== 'universe') show('universe', null); f(); };
  const key = searchKey(q), picked = layers.find((x) => x.id === layer);
  const match = (l: Lesson) => include(l) && (!grade || String(l.grade) === grade) && (!branch || l.branch === branch) && (!status || statusOf(l.id) === status) && (!picked || picked.match(l.id)) && (!key || searchKey(l.title).includes(key));
  const shown = content.lessons.filter(match), filtered = !!(grade || branch || status || layer || key), lesson = selected ? content.lesson.get(selected)! : null;
  const go = (id: string) => { select(id); if (view === 'universe' && mode === 'map') map.current?.showLesson(id); else requestAnimationFrame(() => box.current?.querySelector(`[data-lesson="${id}"], [data-row="${id}"]`)?.scrollIntoView({ block: 'center' })); };
  const place = lesson ? { grade: lesson.grade, branch: lesson.branch } : cell;
  const common = { content, statusOf, current, selected, onSelect: view === 'links' ? go : select };
  return <div className="kmap">
    <div className="map-views" role="group" aria-label={t('mapView')}>{VIEWS.map((v) => <button key={v} type="button" aria-pressed={v === view} onClick={() => show(v, v === 'links' ? selected ?? current : null)}><SpotArt name={VIEW_ART[v]} size={40} /><span><strong>{t(v === 'journey' && !lessonPath ? 'm.mv_journey' : `mv_${v}`)}</strong><small>{t(v === 'journey' && !lessonPath ? 'm.mvl_journey' : `mvl_${v}`)}</small></span></button>)}</div>
    <div className="kmap-bar">
      {view === 'universe' && <Tabs label={t('mapView')} value={mode} onChange={setMode} tabs={[{ id: 'map', label: <><Icon name="map" size={16} />{t('mapWord')}</> }, { id: 'list', label: <><Icon name="list" size={16} />{t('listWord')}</> }]} />}
      {current && <Button small icon="locate" className="locate" onClick={() => go(current)}>{locateLabel}</Button>}
      <label className="filter search"><span className="sr-only">{t('search')}</span><input type="search" value={q} placeholder={t('searchTopic')} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && shown[0]) go(shown[0].id); }} /></label>
      <label className="filter"><span className="sr-only">{t('grade')}</span><select value={grade} onChange={(e) => { const v = e.target.value; whole(() => setGrade(v)); if (v && mode === 'map') map.current?.showCell(Number(v)); }}><option value="">{t('grade')}</option>{GRADES.map((g) => <option key={g} value={g}>{t('gradeN', { n: g })}</option>)}</select></label>
      <label className="filter"><span className="sr-only">{t('branch')}</span><select value={branch} onChange={(e) => { const v = e.target.value; whole(() => setBranch(v)); }}><option value="">{t('branch')}</option>{BRANCHES.map((b) => <option key={b} value={b}>{tx(`branch_${b}`)}</option>)}</select></label>
      <label className="filter"><span className="sr-only">{t('status')}</span><select value={status} onChange={(e) => { const v = e.target.value; whole(() => setStatus(v)); }}><option value="">{t('status')}</option>{statuses.map((s) => <option key={s} value={s}>{tx(s)}</option>)}</select></label>
      {filtered && <Button small variant="quiet" onClick={() => { setQ(''); setGrade(''); setBranch(''); setStatus(''); setLayer(''); }}>{t('clearFilters')}</Button>}
    </div>
    {layers.length > 0 && <div className="map-layers" role="group" aria-label={t('status')}>{layers.map((x) => { const n = content.lessons.filter((l) => x.match(l.id)).length; return <button key={x.id} type="button" aria-pressed={layer === x.id} disabled={!n && layer !== x.id} onClick={() => whole(() => setLayer(layer === x.id ? '' : x.id))}>{x.label} <b>{n}</b></button>; })}</div>}
    {key && <ul className="search-results" aria-label={t('foundN', { n: shown.length })}>{shown.slice(0, 6).map((l) => <li key={l.id}><button type="button" onClick={() => { go(l.id); setQ(''); }}>{l.title}<span className="muted"> · {t('gradeN', { n: l.grade })}</span></button></li>)}{!shown.length && <li className="muted">{t('nothingFound')}</li>}</ul>}
    {view === 'universe' && <nav className="crumbs" aria-label={t('breadcrumbs')}><ol><li><button type="button" onClick={() => { select(null); setCell(null); map.current?.fitAll(); }}>{t('mapWord')}</button></li>
      {place && <li><button type="button" onClick={() => { select(null); setCell(null); map.current?.showCell(place.grade); }}>{t('gradeN', { n: place.grade })}</button></li>}{place && <li><button type="button" onClick={() => { select(null); setCell(place); map.current?.showCell(place.grade, place.branch); }}>{tx(`branch_${place.branch}`)}</button></li>}{lesson && <li aria-current="page">{lesson.title}</li>}</ol></nav>}
    {view === 'universe' && hint}
    <div ref={box} className={`kmap-main view-${view} ${lesson ? 'with-panel' : ''}`}>
      {view === 'journey' ? <JourneyView {...common} own={!!lessonPath} stations={stations} stone={stone} focusName={t('youAreHere')} /> : view === 'grades' ? <GradesView {...common} progress={progress} /> : view === 'links' ? <LinksView {...common} lessonPath={lessonPath} />
        : mode === 'map' ? <MapCanvas ref={map} content={content} statusOf={statusOf} visible={(id) => match(content.lesson.get(id)!)} current={current} selected={selected} onSelect={select} onCell={(g, b) => { select(null); setCell({ grade: g, branch: b }); }} storageKey={storageKey} initial={first.current} />
        : <div className="route">{GRADES.filter((g) => shown.some((l) => l.grade === g)).map((g) => <details key={`${g}${filtered}`} open={filtered || g === (lesson ?? (current ? content.lesson.get(current)! : content.lessons[0]!)).grade}><summary><h2>{t('gradeN', { n: g })}</h2><span className="muted">{t('topicsN', { n: shown.filter((l) => l.grade === g).length })}</span></summary><ol>{shown.filter((l) => l.grade === g).map((l) => { const st = statusOf(l.id); return <li key={l.id} data-row={l.id} className={`route-item nd-${st} ${l.id === current ? 'current' : ''}`}><button type="button" aria-pressed={l.id === selected} onClick={() => select(l.id)}><span className="route-dot" aria-hidden="true" /><span className="route-text"><strong>{l.title}</strong><span className="muted">{tx(`branch_${l.branch}`)}{l.id === current && <> · <b>{t('youAreHere')}</b></>}</span></span><StatusBadge status={st} /></button></li>; })}</ol></details>)}{!shown.length && <p className="empty">{t('nothingFound')}</p>}</div>}
      {lesson && <aside className="map-panel" aria-label={lesson.title}><IconButton icon="close" label={t('close')} className="panel-close" onClick={() => select(null)} />{panel(lesson, go, view === 'links')}</aside>}
    </div>
    <details className="legend"><summary>{t('legend')}</summary><ul>{statuses.map((s) => <li key={s}><StatusBadge status={s} /></li>)}</ul></details>
  </div>;
}
