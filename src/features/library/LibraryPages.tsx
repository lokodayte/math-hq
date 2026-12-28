import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useStudent } from '../../app/student.tsx';
import { Icon } from '../../components/Icon.tsx';
import { MathText } from '../../components/MathText.tsx';
import { Button, Empty, PageHead, StatusBadge } from '../../components/ui.tsx';
import { coverage } from '../../domain/analytics.ts';
import { BRANCHES, GRADES, type Lesson } from '../../domain/types.ts';
import { t, tx } from '../../i18n/index.ts';

export const searchKey = (s: string) => s.toLowerCase().replace(/\u0565\u0582/g, '\u0587').replace(/[\u0559-\u055f\u0589.,]/g, '').trim();
export const STATUS_FILTERS = ['notStarted', 'learning', 'needsPractice', 'practiced', 'proficient', 'mastered', 'reviewDue', 'insufficient'] as const;
export default function LibraryPage() {
  const { content, store, data, progress } = useStudent();
  const [params, setParams] = useSearchParams();
  const get = (k: string) => params.get(k) ?? '', set = (k: string, v: string) => setParams((p) => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); return n; }, { replace: true });
  const [q, setQ] = useState(get('q')), key = searchKey(q);
  const show = (l: Lesson) => { const s = progress.states.get(l.id)!, st = get('status'); return (!key || searchKey(l.title).includes(key) || searchKey(l.explanation).includes(key)) && (!get('grade') || String(l.grade) === get('grade')) && (!get('branch') || l.branch === get('branch')) && (!get('track') || l.track === get('track'))
    && (!st || (st === 'insufficient' ? s.insufficient && !s.proficientDay : s.status === st)) && (!get('saved') || data.bookmarks.includes(l.id)) && (data.settings.trackView === 'all' || l.track !== 'advanced'); };
  const list = content.lessons.filter(show), active = ['grade', 'branch', 'track', 'status', 'saved'].some((k) => get(k)) || !!q;
  const select = (k: string, label: string, options: [string, string][]) => <label className="filter"><span>{label}</span><select value={get(k)} onChange={(e) => set(k, e.target.value)}><option value="">{t('all')}</option>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>;
  return <><PageHead title={t('library')} lead={t('libraryLead', { n: content.lessons.length })} />
    <div className="filters"><label className="filter search"><span>{t('search')}</span><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('searchHint')} /></label>
      {select('grade', t('grade'), GRADES.map((g) => [String(g), t('gradeN', { n: g })]))}{select('branch', t('branch'), BRANCHES.map((b) => [b, content.manifest.branchLabels[b]]))}{select('status', t('status'), STATUS_FILTERS.map((s) => [s, s === 'insufficient' ? t('filterInsufficient') : tx(s)]))}{select('track', t('track'), ['common', 'standard', 'advanced', 'placement-unverified'].map((x) => [x, tx(`track_${x}`)]))}
      <Button small icon="bookmark" aria-pressed={!!get('saved')} className={get('saved') ? 'on' : ''} onClick={() => set('saved', get('saved') ? '' : '1')}>{t('bookmarks')}</Button></div>
    <p className="muted" role="status">{t('foundN', { n: list.length })}{active && <> · <button type="button" className="link" onClick={() => { setQ(''); setParams({}, { replace: true }); }}>{t('clearFilters')}</button></>}</p>
    {list.length === 0 && <Empty>{t('nothingFound')}</Empty>}
    {GRADES.filter((g) => list.some((l) => l.grade === g)).map((g) => { const c = coverage(content, progress, { grade: g }); return <section key={g} className="grade-group"><div className="section-head"><h2>{t('gradeN', { n: g })}</h2><span className="muted">{t('coverPracticed', { n: c.practiced, of: c.total })}</span></div><ul className="lesson-list">{list.filter((l) => l.grade === g).map((l) => <li key={l.id}><Link to={`/lesson/${l.id}`}><span className="ll-title">{l.title}</span><span className="muted ll-meta">{content.manifest.branchLabels[l.branch]} · {t('minutesN', { n: l.estimatedMinutes })}{l.track === 'advanced' && ` · ${t('advanced')}`}</span><StatusBadge status={progress.states.get(l.id)!.status} /></Link>
      <button type="button" className={`icon-btn ${data.bookmarks.includes(l.id) ? 'on' : ''}`} aria-pressed={data.bookmarks.includes(l.id)} aria-label={`${data.bookmarks.includes(l.id) ? t('bookmarkRemove') : t('bookmarkAdd')}: ${l.title}`} disabled={store.viewOnly} onClick={() => store.toggleBookmark(l.id)}><Icon name="bookmark" size={18} /></button></li>)}</ul></section>; })}</>;
}
export function GlossaryPage() {
  const { content } = useStudent(), [q, setQ] = useState('');
  const list = useMemo(() => [...content.glossary].filter((g) => !q || searchKey(`${g.term} ${g.definition}`).includes(searchKey(q))).sort((a, b) => a.term.localeCompare(b.term, 'hy')), [content, q]);
  return <><PageHead title={t('glossary')} lead={t('glossaryLead')} /><div className="filters"><label className="filter search"><span>{t('search')}</span><input type="search" value={q} onChange={(e) => setQ(e.target.value)} /></label></div><p className="muted" role="status">{t('foundN', { n: list.length })}</p>
    <dl className="glossary">{list.map((g) => <div key={g.term} className="card"><dt>{g.term}</dt><dd><p><MathText>{g.definition}</MathText></p><p className="muted">{t('forExample')} <MathText>{g.example}</MathText></p><Link to={`/lesson/${g.lessonId}`}>{content.lesson.get(g.lessonId)!.title}</Link></dd></div>)}</dl>{!list.length && <Empty>{t('nothingFound')}</Empty>}</>;
}
