import { useMemo } from 'react';
import { Link } from 'react-router';
import { useStudent } from '../app/student.tsx';
import { BarChart, CoverageBar, CoverageKey } from '../components/charts.tsx';
import { ButtonLink, Empty, Notice, PageHead, Section } from '../components/ui.tsx';
import { coverage, improvement, MIN_SAMPLE, periodStats, trend } from '../domain/analytics.ts';
import { addDays } from '../domain/dates.ts';
import { BRANCHES, GRADES } from '../domain/types.ts';
import { fmtDay, fmtDayShort, fmtDuration, fmtMinutes, t } from '../i18n/index.ts';

export default function ProgressPage() {
  const { content, data, progress, today } = useStudent();
  const total = coverage(content, progress), from = addDays(today, -13), days = useMemo(() => trend(data, from, today), [data, from, today]), s = useMemo(() => periodStats(data, addDays(today, -29), today), [data, today]), better = useMemo(() => improvement(data, addDays(today, -29), today), [data, today]);
  const kept = [...progress.states.values()].filter((x) => x.retainedDay).sort((a, b) => (a.retainedDay! < b.retainedDay! ? 1 : -1)), checked = [...progress.states.values()].filter((x) => x.proficientDay && !x.retainedDay).sort((a, b) => (a.proficientDay! < b.proficientDay! ? 1 : -1));
  return <><PageHead title={t('progress')} lead={t('progressLead')}><ButtonLink to="/plan" icon="print" variant="quiet">{t('printPlan')}</ButtonLink></PageHead>
    <ul className="stats"><li><strong>{t('nOf', { n: total.practiced, of: total.total })}</strong><span>{t('statPracticed')}</span></li><li><strong>{t('nOf', { n: total.proficient, of: total.assessable })}</strong><span>{t('statProficient')}</span></li><li><strong>{t('nOf', { n: total.mastered, of: total.assessable })}</strong><span>{t('statMastered')}</span></li><li><strong>{total.unassessed}</strong><span>{t('statUnassessed')}</span></li></ul>
    <Notice>{t('noFullGrade', { n: total.total - total.assessable })}</Notice>
    <Section title={t('byGrade')}><CoverageKey /><ul className="cov-list">{GRADES.map((g) => { const c = coverage(content, progress, { grade: g }); return <li key={g}><Link to={`/library?grade=${g}`}>{t('gradeN', { n: g })}</Link><CoverageBar c={c} label={t('gradeN', { n: g })} /><span>{t('nOf', { n: c.practiced, of: c.total })}</span></li>; })}</ul></Section>
    <Section title={t('byBranch')}><ul className="cov-list">{BRANCHES.map((b) => { const c = coverage(content, progress, { branch: b }); return <li key={b}><Link to={`/library?branch=${b}`}>{content.manifest.branchLabels[b]}</Link><CoverageBar c={c} label={content.manifest.branchLabels[b]} /><span>{t('nOf', { n: c.practiced, of: c.total })}</span></li>; })}</ul></Section>
    <Section title={t('studyTime')}>{days.some((d) => d.stats.activeMs > 0) ? <BarChart title={t('activeMinutes14')} head={[t('day'), t('activeTime')]} unit={(v) => String(Math.round(v))} data={days.map((d) => ({ label: fmtDayShort(d.from), value: d.stats.activeMs / 60_000, text: fmtDuration(d.stats.activeMs) }))} target={{ value: data.settings.dailyMinutes, label: t('dailyTarget', { time: fmtMinutes(data.settings.dailyMinutes) }) }} note={t('activeTimeNote')} /> : <Empty>{t('noTimeYet')}</Empty>}</Section>
    <Section title={t('independentWork')}>{s.independent.of >= MIN_SAMPLE ? <p>{t('soloCorrect', { n: s.independent.n, of: s.independent.of })}</p> : <p className="muted">{t('tooFew', { n: s.independent.of })}</p>}
      {better.length > 0 && <><h3>{t('improvedTopics')}</h3><ul className="plain">{better.map((b) => <li key={b.lessonId}><Link to={`/lesson/${b.lessonId}`}>{content.lesson.get(b.lessonId)!.title}</Link> <span className="muted">{t('beforeAfter', { a: b.before.n, b: b.before.of, c: b.after.n, d: b.after.of })}</span></li>)}</ul></>}</Section>
    {(kept.length > 0 || checked.length > 0) && <Section title={t('achievements')}><ul className="plain">{kept.map((x) => <li key={x.lessonId}>{t('achKept', { title: content.lesson.get(x.lessonId)!.title, day: fmtDay(x.retainedDay!) })}</li>)}{checked.map((x) => <li key={x.lessonId}>{t('achChecked', { title: content.lesson.get(x.lessonId)!.title, day: fmtDay(x.proficientDay!) })}</li>)}</ul></Section>}</>;
}
