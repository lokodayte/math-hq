import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { useAccount } from '../../cloud/account.tsx';
import { useStudent } from '../../app/student.tsx';
import { Button, Choice, Confirm, DaySelect, Dialog, Field, Notice, PageHead, Section, Toggle, useToast } from '../../components/ui.tsx';
import { addDays } from '../../domain/dates.ts';
import { LOCAL_ACCOUNT } from '../../storage/store.ts';
import { buildExport, download, parseImport, type ImportResult } from '../../storage/transfer.ts';
import { effectiveTheme } from '../../domain/defaults.ts';
import { GRADES } from '../../domain/types.ts';
import { fmtDateTime, fmtDay, t, weekdayName } from '../../i18n/index.ts';
import { effectivePrefs } from '../../domain/planner.ts';
import { LessonSelect, MINUTES } from '../onboarding.tsx';

const zones = () => { try { return Intl.supportedValuesOf('timeZone'); } catch { return ['Asia/Yerevan', 'Europe/Moscow', 'America/New_York', 'America/Los_Angeles', 'UTC']; } };
export default function SettingsPage() {
  const { content, store, data, today } = useStudent(), account = useAccount(), s = data.settings, [toast, say] = useToast();
  const [incoming, setIncoming] = useState<Extract<ImportResult, { ok: true }> | null>(null), [error, setError] = useState(''), [mode, setMode] = useState<'merge' | 'replace'>('merge'), [ask, setAsk] = useState<'reset' | 'replace' | null>(null), [rest, setRest] = useState('');
  // What the plan really uses: the newer of the learner's own choice and the mentor's.
  const minutes = effectivePrefs(s, data.plan, today).dailyMinutes, byMentor = !!data.plan?.dailyMinutes && data.plan.createdAt > s.minutesSetAt;
  const file = useRef<HTMLInputElement>(null), local = store.account === LOCAL_ACCOUNT;
  const exportAll = async (tag = 'export') => download(`math-hq-${tag}-${today}.json`, JSON.stringify(await buildExport(store, content)), 'application/json');
  const read = async (f: File | undefined) => { setError(''); if (!f) return; const r = f.size > 25 * 1024 * 1024 ? ({ ok: false, error: 'too-large' } as const) : await parseImport(await f.text(), content); if (r.ok) { setIncoming(r); setMode('merge'); } else setError(t(`import_${r.error}`)); if (file.current) file.current.value = ''; };
  const apply = async (replace: boolean) => {
    if (!incoming) return;
    if (replace) { await exportAll('backup'); await store.clear(); }
    const n = await store.merge({ ...incoming.state, cloud: null }, { enqueue: true });
    setIncoming(null); say(t('importDone', { n: n.attempts }));
  };
  return <><PageHead title={t('settings')} />
    <Section title={t('learningSettings')}><div className="form-grid">
      <Field label={t('nickname')}>{(p) => <input {...p} maxLength={40} defaultValue={s.nickname} onBlur={(e) => { if (e.target.value.trim() !== s.nickname) store.updateSettings({ nickname: e.target.value.trim() }); }} />}</Field>
      <Field label={t('grade')}>{(p) => <select {...p} value={s.grade ?? ''} onChange={(e) => store.updateSettings({ grade: e.target.value ? Number(e.target.value) : null })}><option value="">{t('dontKnowGrade')}</option>{GRADES.map((g) => <option key={g} value={g}>{t('gradeN', { n: g })}</option>)}</select>}</Field>
      <Field label={t('schoolTopic')} hint={data.plan?.schoolTopic ? t('topicByMentor', { lesson: content.lesson.get(data.plan.schoolTopic)?.title ?? '' }) : undefined}>{(p) => <LessonSelect {...p} value={s.schoolTopic ?? ''} onChange={(v) => store.updateSettings({ schoolTopic: v || null })} empty={t('noSchoolTopic')} />}</Field>
      <Field label={t('timeZone')} hint={t('timeZoneHint')}>{(p) => <select {...p} value={s.timeZone} onChange={(e) => store.updateSettings({ timeZone: e.target.value })}>{zones().map((z) => <option key={z} value={z}>{z.replaceAll('_', ' ')}</option>)}</select>}</Field></div>
      <Choice legend={t('howLong')} value={minutes} onChange={(v) => store.updateSettings({ dailyMinutes: v })} options={[...new Set<number>([...MINUTES, minutes])].sort((a, b) => a - b).map((v) => ({ value: v, label: t('minutesN', { n: v }) }))} />
      {byMentor && <p className="muted small">{t('minutesByMentor')}</p>}
      <Choice legend={t('whichGoal')} value={s.goal} onChange={(v) => store.updateSettings({ goal: v })} options={[{ value: 'foundation', label: t('goalFoundation') }, { value: 'school', label: t('goalSchool') }]} />
      <Choice legend={t('startWith')} value={s.startWith} onChange={(v) => store.updateSettings({ startWith: v })} options={[{ value: 'explanation', label: t('startExplanation'), note: t('startExplanationNote') }, { value: 'examples', label: t('startExamples'), note: t('startExamplesNote') }]} />
      <Choice legend={t('trackView')} value={s.trackView} onChange={(v) => store.updateSettings({ trackView: v })} options={[{ value: 'all', label: t('trackAll') }, { value: 'standard', label: t('trackStandard'), note: t('trackStandardNote') }]} />
      <Link to="/diagnostic">{t('diagnostic')}</Link></Section>
    <Section title={t('restSettings')}><fieldset className="choice"><legend>{t('restWeekdays')}</legend><div className="choice-row">{[0, 1, 2, 3, 4, 5, 6].map((d) => <label key={d} className={s.restWeekdays.includes(d) ? 'on' : ''}><input type="checkbox" checked={s.restWeekdays.includes(d)} disabled={!s.restWeekdays.includes(d) && s.restWeekdays.length >= 6} onChange={(e) => store.updateSettings({ restWeekdays: e.target.checked ? [...s.restWeekdays, d] : s.restWeekdays.filter((x) => x !== d) })} /><span>{weekdayName(d)}</span></label>)}</div></fieldset>
      {data.plan?.studyWeekdays && <Notice>{t('mentorSetsDays')}</Notice>}
      <div className="inline-form"><Field label={t('addRestDay')}>{(p) => <DaySelect id={p.id} days={Array.from({ length: 60 }, (_, i) => addDays(today, i))} value={rest} onChange={setRest} />}</Field><Button disabled={!rest} onClick={() => { store.updateSettings({ restDates: [...new Set([...s.restDates, rest])].sort() }); setRest(''); }}>{t('add')}</Button></div>
      {s.restDates.some((d) => d >= today) && <ul className="chips">{s.restDates.filter((d) => d >= today).map((d) => <li key={d}>{fmtDay(d)} <button type="button" aria-label={t('removeDay', { day: fmtDay(d) })} onClick={() => store.updateSettings({ restDates: s.restDates.filter((x) => x !== d) })}>×</button></li>)}</ul>}
      <Toggle label={t('pausePlan')} hint={t('pauseHint')} checked={s.paused} onChange={(v) => store.updateSettings({ paused: v })} /></Section>
    <Section title={t('appearance')}><Choice legend={t('theme')} value={effectiveTheme(s)} onChange={(v) => store.updateSettings({ theme: v, themeSetAt: new Date().toISOString() })} options={[{ value: 'system', label: t('themeSystem') }, { value: 'light', label: t('themeLight') }, { value: 'dark', label: t('themeDark') }]} /><Toggle label={t('celebrations')} hint={t('celebrationsHint')} checked={s.celebrations} onChange={(v) => store.updateSettings({ celebrations: v })} /></Section>
    <Section title={t('yourData')}><p>{local ? t('dataLocal') : t('dataCloud')}</p>{!store.durable && <Notice tone="warn">{t('notDurable')}</Notice>}
      <div className="runner-actions"><Button icon="download" onClick={() => void exportAll()}>{t('export')}</Button><Button icon="upload" onClick={() => file.current?.click()}>{t('import')}</Button><input ref={file} type="file" accept="application/json,.json" className="sr-only" tabIndex={-1} aria-label={t('import')} onChange={(e) => void read(e.target.files?.[0])} />{local && <Button variant="danger" onClick={() => setAsk('reset')}>{t('reset')}</Button>}</div>
      {error && <Notice tone="warn" role="alert">{error}</Notice>}{!local && <p className="muted small">{t('cloudDeleteWhere')} <Link to="/account">{t('account')}</Link></p>}</Section>
    {account.mode === 'local' && <Section title={t('account')}><p>{t('localMode')}</p><Link to="/account">{t('accountMore')}</Link></Section>}
    <p><Link to="/about">{t('about')}</Link></p>
    <Dialog open={!!incoming && ask !== 'replace'} title={t('importPreview')} onClose={() => setIncoming(null)} actions={<><Button variant="quiet" onClick={() => setIncoming(null)}>{t('cancel')}</Button><Button variant="primary" onClick={() => (mode === 'replace' ? setAsk('replace') : void apply(false))}>{t('importWord')}</Button></>}>
      {incoming && <><dl className="evidence"><div><dt>{t('exportedOn')}</dt><dd>{fmtDateTime(incoming.exportedAt, s.timeZone)}</dd></div><div><dt>{t('answersN')}</dt><dd>{incoming.state.attempts.length}</dd></div><div><dt>{t('sessionsN')}</dt><dd>{incoming.state.sessions.length}</dd></div><div><dt>{t('newAnswers')}</dt><dd>{incoming.state.attempts.filter((a) => !data.attempts.some((x) => x.id === a.id)).length}</dd></div></dl>{incoming.unknownLessons > 0 && <Notice>{t('importUnknown', { n: incoming.unknownLessons })}</Notice>}
        {local && <Choice legend={t('importMode')} value={mode} onChange={setMode} options={[{ value: 'merge', label: t('importMerge'), note: t('importMergeNote') }, { value: 'replace', label: t('importReplace'), note: t('importReplaceNote') }]} />}</>}</Dialog>
    <Confirm open={ask === 'replace'} danger title={t('importReplace')} body={t('replaceConfirm')} confirm={t('importReplace')} onClose={() => setAsk(null)} onConfirm={() => void apply(true)} />
    <Confirm open={ask === 'reset'} danger title={t('reset')} body={t('resetConfirm')} confirm={t('resetDo')} onClose={() => setAsk(null)} onConfirm={() => void (async () => { await exportAll('backup'); await store.clear(); say(t('resetDone')); })()} />{toast}</>;
}
/** Official records named in SOURCES_AND_LIMITATIONS.md. */
const SOURCES: Record<string, string> = { 'program-2024': 'https://www.arlis.am/hy/acts/192777', 'program-2022': 'https://www.arlis.am/en/acts/171261', 'program-2023': 'https://arlis.am/en/acts/179965' };
export function AboutPage() {
  const { content } = useStudent(), m = content.manifest;
  const rows: [string, string | number][] = [[t('abLessons'), m.lessonCount], [t('abExamples'), m.workedExampleCount], [t('abPractice'), m.authoredPracticeCount], [t('abVariants'), m.variantCount], [t('abMastery'), t('nOf', { n: m.lessonsWithMasteryPools, of: m.lessonCount })], [t('abVersion'), m.version]];
  return <><PageHead title={t('about')} /><Notice tone="warn">{t('curriculumNotice')}</Notice><Section title={t('coverageTitle')}><dl className="evidence">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl><p>{t('noFullGrade', { n: m.lessonCount - m.lessonsWithMasteryPools })}</p>
    <div className="table-scroll"><table className="table"><thead><tr><th>{t('grade')}</th><th>{t('abLessons')}</th><th>{t('abMastery')}</th></tr></thead><tbody>{GRADES.map((g) => { const l = content.lessons.filter((x) => x.grade === g); return <tr key={g}><th scope="row">{t('gradeN', { n: g })}</th><td>{l.length}</td><td>{t('nOf', { n: l.filter((x) => x.masteryEvidenceAvailable).length, of: l.length })}</td></tr>; })}</tbody></table></div></Section>
    <Section title={t('sources')}><p>{t('sourcesBody')}</p><ul className="plain">{[...new Set(content.lessons.map((l) => l.sourceReference))].map((r) => <li key={r}><a href={SOURCES[r]} target="_blank" rel="noreferrer">{t('sourceRow', { year: r.replace(/\D+/g, ''), n: content.lessons.filter((l) => l.sourceReference === r).length })}</a></li>)}</ul><p>{t('source2026')} <a href="https://www.arlis.am/hy/acts/229315" target="_blank" rel="noreferrer">ARLIS 229315</a></p><p className="muted">{t('languageReview')}</p></Section>
    <Section title={t('howJudged')}><ul className="facts"><li>{t('judge1')}</li><li>{t('judge2')}</li><li>{t('judge3')}</li><li>{t('judge4')}</li></ul></Section><Section title={t('privacy')}><p>{t('privacyLocal')}</p></Section></>;
}
