import { useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import type { Content } from '../../data/content.ts';
import { BRANCHES, GRADES, type Lesson } from '../../domain/types.ts';
import { t, tx } from '../../i18n/index.ts';
import { Icon } from '../../components/Icon.tsx';
import { Button, IconButton, StatusBadge, Tabs, type NodeStatus } from '../../components/ui.tsx';
import { searchKey } from '../library/LibraryPages.tsx';
import { MapCanvas, type MapHandle } from './MapCanvas.tsx';

/** One map for both people. The caller supplies the meaning of each node and the content of its panel. */
export function KnowledgeMap({ content, statusOf, statuses, current, locateLabel, panel, include = () => true, storageKey, hint }: {
  content: Content; statusOf: (id: string) => NodeStatus; statuses: readonly NodeStatus[]; current: string | null; locateLabel: string; panel: (l: Lesson, select: (id: string) => void) => ReactNode; include?: (l: Lesson) => boolean; storageKey: string; hint?: ReactNode;
}) {
  const [params, setParams] = useSearchParams(), asked = params.get('lesson'), selected = asked && content.lesson.has(asked) ? asked : null;
  const [mode, setMode] = useState<'map' | 'list'>(() => (matchMedia('(max-width: 720px)').matches ? 'list' : 'map'));
  const [q, setQ] = useState(''), [grade, setGrade] = useState(''), [branch, setBranch] = useState(''), [status, setStatus] = useState(''), [cell, setCell] = useState<{ grade: number; branch: string } | null>(null);
  const map = useRef<MapHandle>(null), list = useRef<HTMLDivElement>(null), first = useRef(selected);
  const select = (id: string | null) => setParams((p) => { const n = new URLSearchParams(p); if (id) n.set('lesson', id); else n.delete('lesson'); return n; }, { replace: true });
  const key = searchKey(q);
  const match = (l: Lesson) => include(l) && (!grade || String(l.grade) === grade) && (!branch || l.branch === branch) && (!status || statusOf(l.id) === status) && (!key || searchKey(l.title).includes(key));
  const shown = content.lessons.filter(match), filtered = !!(grade || branch || status || key), lesson = selected ? content.lesson.get(selected)! : null;
  const go = (id: string) => { select(id); if (mode === 'map') map.current?.showLesson(id); else requestAnimationFrame(() => list.current?.querySelector(`[data-row="${id}"]`)?.scrollIntoView({ block: 'center' })); };
  const place = lesson ? { grade: lesson.grade, branch: lesson.branch } : cell;
  return <div className="kmap">
    <div className="kmap-bar">
      <Tabs label={t('mapView')} value={mode} onChange={setMode} tabs={[{ id: 'map', label: <><Icon name="map" size={16} />{t('mapWord')}</> }, { id: 'list', label: <><Icon name="list" size={16} />{t('listWord')}</> }]} />
      {current && <Button small icon="locate" onClick={() => go(current)}>{locateLabel}</Button>}
      <label className="filter search"><span className="sr-only">{t('search')}</span><input type="search" value={q} placeholder={t('searchTopic')} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && shown[0]) go(shown[0].id); }} /></label>
      <label className="filter"><span className="sr-only">{t('grade')}</span><select value={grade} onChange={(e) => { setGrade(e.target.value); if (e.target.value && mode === 'map') map.current?.showCell(Number(e.target.value)); }}><option value="">{t('grade')}</option>{GRADES.map((g) => <option key={g} value={g}>{t('gradeN', { n: g })}</option>)}</select></label>
      <label className="filter"><span className="sr-only">{t('branch')}</span><select value={branch} onChange={(e) => setBranch(e.target.value)}><option value="">{t('branch')}</option>{BRANCHES.map((b) => <option key={b} value={b}>{tx(`branch_${b}`)}</option>)}</select></label>
      <label className="filter"><span className="sr-only">{t('status')}</span><select value={status} onChange={(e) => setStatus(e.target.value)}><option value="">{t('status')}</option>{statuses.map((s) => <option key={s} value={s}>{tx(s)}</option>)}</select></label>
      {filtered && <Button small variant="quiet" onClick={() => { setQ(''); setGrade(''); setBranch(''); setStatus(''); }}>{t('clearFilters')}</Button>}
    </div>
    {key && <ul className="search-results" aria-label={t('foundN', { n: shown.length })}>{shown.slice(0, 6).map((l) => <li key={l.id}><button type="button" onClick={() => { go(l.id); setQ(''); }}>{l.title}<span className="muted"> · {t('gradeN', { n: l.grade })}</span></button></li>)}{!shown.length && <li className="muted">{t('nothingFound')}</li>}</ul>}
    <nav className="crumbs" aria-label={t('breadcrumbs')}><ol><li><button type="button" onClick={() => { select(null); setCell(null); map.current?.fitAll(); }}>{t('mapWord')}</button></li>
      {place && <li><button type="button" onClick={() => { select(null); setCell(null); map.current?.showCell(place.grade); }}>{t('gradeN', { n: place.grade })}</button></li>}{place && <li><button type="button" onClick={() => { select(null); setCell(place); map.current?.showCell(place.grade, place.branch); }}>{tx(`branch_${place.branch}`)}</button></li>}{lesson && <li aria-current="page">{lesson.title}</li>}</ol></nav>
    {hint}
    <div className={`kmap-main ${lesson ? 'with-panel' : ''}`}>
      {mode === 'map' ? <MapCanvas ref={map} content={content} statusOf={statusOf} visible={(id) => match(content.lesson.get(id)!)} current={current} selected={selected} onSelect={select} onCell={(g, b) => { select(null); setCell({ grade: g, branch: b }); }} storageKey={storageKey} initial={first.current} />
        : <div className="route" ref={list}>{GRADES.filter((g) => shown.some((l) => l.grade === g)).map((g) => <section key={g}><h2>{t('gradeN', { n: g })}</h2><ol>{shown.filter((l) => l.grade === g).map((l) => { const st = statusOf(l.id); return <li key={l.id} data-row={l.id} className={`route-item nd-${st} ${l.id === current ? 'current' : ''}`}><button type="button" aria-pressed={l.id === selected} onClick={() => select(l.id)}><span className="route-dot" aria-hidden="true" /><span className="route-text"><strong>{l.title}</strong><span className="muted">{tx(`branch_${l.branch}`)}{l.id === current && <> · <b>{t('youAreHere')}</b></>}</span></span><StatusBadge status={st} /></button></li>; })}</ol></section>)}{!shown.length && <p className="empty">{t('nothingFound')}</p>}</div>}
      {lesson && <aside className="map-panel" aria-label={lesson.title}><IconButton icon="close" label={t('close')} className="panel-close" onClick={() => select(null)} />{panel(lesson, go)}</aside>}
    </div>
    <details className="legend"><summary>{t('legend')}</summary><ul>{statuses.map((s) => <li key={s}><StatusBadge status={s} /></li>)}</ul></details>
  </div>;
}
