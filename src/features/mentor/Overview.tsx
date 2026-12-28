import { useMemo } from 'react';
import { Link } from 'react-router';
import { CoverageBar, CoverageKey, LineChart } from '../../components/charts.tsx';
import { ButtonLink, Empty, PageHead, Section, StatusBadge } from '../../components/ui.tsx';
import { achievements } from '../../domain/achievements.ts';
import { coverage, interventions, MIN_SAMPLE, periodStats, presence, recommendedMinutes, type Ratio } from '../../domain/analytics.ts';
import { addDays, weekStart } from '../../domain/dates.ts';
import { buildDayPlan } from '../../domain/planner.ts';
import { GRADES } from '../../domain/types.ts';
import { fmtDateTime, fmtDay, fmtDayShort, fmtDuration, fmtMinutes, t, tx } from '../../i18n/index.ts';
import { describe, feedEvents } from './Activity.tsx';
import { useMentor } from './context.tsx';
import { AchievementRows, InterventionCard, LessonLink, ratioText, RatioText } from './shared.tsx';

export function PresenceLine() {
  const { data, now } = useMentor(), p = presence(data, now);
  return <span className={`presence presence-${p.state}`}>{t(`presence_${p.state}`)}{p.at && p.state !== 'studying' && <span className="muted"> · {fmtDateTime(p.at)}</span>}</span>;
}
export function OverviewPage() {
  const m = useMentor(), { content, data, progress, today, view, base, focus, rules } = m;
  const c = coverage(content, progress), day = periodStats(data, today, today), week = periodStats(data, weekStart(today), today), month = periodStats(data, `${today.slice(0, 8)}01`, today), recent = periodStats(data, addDays(today, -29), today);
  const alerts = useMemo(() => interventions(content, data, progress, today, rules), [content, data, progress, today, rules]), plan = useMemo(() => buildDayPlan(content, data, today), [content, data, today]);
  const open = data.assignments.filter((a) => a.status === 'active' && !data.assignmentProgress.find((p) => p.assignmentId === a.id)?.completedAt), upcoming = [...open.filter((a) => a.type === 'assessment' && a.dueOn).map((a) => ({ day: a.dueOn!, title: t('atype_assessment') })), ...(data.plan?.exams ?? []).filter((e) => e.date >= today).map((e) => ({ day: e.date, title: e.title }))].sort((a, b) => (a.day < b.day ? -1 : 1));
  const won = useMemo(() => achievements(content, data, progress).slice(0, 3), [content, data, progress]), pct = (r: Ratio) => ({ v: r.of >= MIN_SAMPLE ? r.value : null, text: ratioText(r) });
  const weeks = useMemo(() => { const start = weekStart(today); return Array.from({ length: 8 }, (_, i) => addDays(start, (i - 7) * 7)).map((from) => ({ from, stats: periodStats(data, from, addDays(from, 6)) })).filter((_, i, all) => all.slice(0, i + 1).some((x) => x.stats.attempts)); }, [data, today]);
  const f = focus ? content.lesson.get(focus)! : null, empty = data.attempts.length === 0 && data.events.length === 0;
  const stat = (value: React.ReactNode, label: string) => <li><strong>{value}</strong><span>{label}</span></li>;
  return <><PageHead title={m.name} lead={<><PresenceLine /> <span className="muted">· {view.lastSyncAt ? t('m.studentSync', { at: fmtDateTime(view.lastSyncAt) }) : t('neverSynced')} · {view.live ? t('m.live') : t('m.polling')}</span></>}><ButtonLink variant="primary" icon="eye" to={`${base}/view`}>{t('m.viewOpen')}</ButtonLink><ButtonLink icon="plus" to={`${base}/assignments`}>{t('m.newAssignment')}</ButtonLink></PageHead>
    {empty && <Empty>{t('m.noDataYet')}</Empty>}
    <div className="mentor-grid"><div>
      <Section title={t('m.needsAttention')}>{alerts.length ? <ul className="alert-list">{alerts.slice(0, 5).map((i, k) => <InterventionCard key={k} i={i} />)}</ul> : <p className="muted">{empty ? t('m.fewData') : t('m.allCalm')}</p>}</Section>
      <Section title={t('m.workNumbers')}><ul className="stats">{stat(fmtDuration(day.activeMs), t('m.timeToday', { goal: fmtMinutes(recommendedMinutes(data, today, today)) }))}{stat(fmtDuration(week.activeMs), t('m.timeWeek', { goal: fmtMinutes(recommendedMinutes(data, weekStart(today), today)) }))}{stat(fmtDuration(month.activeMs), t('m.timeMonth'))}{stat(<RatioText r={recent.independent} />, t('m.independent30'))}{stat(<RatioText r={recent.firstTry} />, t('m.firstTry30'))}{stat(<RatioText r={recent.assisted} />, t('m.assisted30'))}{stat(<RatioText r={recent.reviews} />, t('m.reviews30'))}{stat(<RatioText r={recent.retention} />, t('m.retention30'))}{stat(<RatioText r={recent.assignments} />, t('m.assignments30'))}</ul>{weeks.length > 1 && <LineChart title={t('m.weeksTrend')} note={t('m.accuracyNote', { n: MIN_SAMPLE })} head={t('day')} labels={weeks.map((w) => fmtDayShort(w.from))} series={[{ name: t('m.solo'), values: weeks.map((w) => pct(w.stats.independent)) }, { name: t('m.helped'), values: weeks.map((w) => pct(w.stats.assisted)) }]} />}</Section>
      <Section title={t('m.recent')} actions={<Link to={`${base}/activity`}>{t('m.seeAll')}</Link>}>{data.events.length ? <ol className="feed">{feedEvents(data).slice(0, 8).map((e) => <li key={e.id}><time dateTime={e.at}>{fmtDateTime(e.at)}</time><span>{describe(e, content)}</span></li>)}</ol> : <p className="muted">{t('m.noActivity')}</p>}</Section>
    </div><aside>
      <Section title={t('m.whereNow')}>{f ? <p className="now-topic"><strong><LessonLink id={f.id} /></strong><span className="muted">{t('gradeN', { n: f.grade })} · {tx(`branch_${f.branch}`)}</span><StatusBadge status={m.status(f.id)} /></p> : <p className="muted">{t('noneYet')}</p>}<p>{plan.rest ? t('restDay') : t('m.todayTasks', { n: plan.tasks.filter((x) => x.done).length, of: plan.tasks.length })}</p></Section>
      {won.length > 0 && <Section title={t('m.achievements')} actions={<Link to={`${base}/reports`}>{t('m.reports')}</Link>}><AchievementRows items={won} /></Section>}
      <Section title={t('m.coverage')}><p>{t('coverPracticed', { n: c.practiced, of: c.total })}</p><p>{t('coverProficient', { n: c.proficient, of: c.assessable })}</p><p>{t('m.unassessed', { n: c.unassessed, of: c.total })}</p><CoverageKey /><ul className="cov-list">{GRADES.map((g) => { const x = coverage(content, progress, { grade: g }); return <li key={g}><span>{t('gradeN', { n: g })}</span><CoverageBar c={x} label={t('gradeN', { n: g })} /><span>{t('nOf', { n: x.practiced, of: x.total })}</span></li>; })}</ul></Section>
      <Section title={t('m.openAssignments')}>{open.length ? <ul className="plain">{open.slice(0, 5).map((a) => { const p = data.assignmentProgress.find((x) => x.assignmentId === a.id); return <li key={a.id}><Link to={`${base}/assignments`}>{tx(`atype_${a.type}`)}</Link> <span className="muted">{p ? t('nOf', { n: p.completed, of: p.total }) : t('m.notOpened')}{a.dueOn && ` · ${t('dueOn', { day: fmtDay(a.dueOn) })}`}</span></li>; })}</ul> : <p className="muted">{t('noneYet')}</p>}</Section>
      <Section title={t('m.upcoming')}>{upcoming.length ? <ul className="plain">{upcoming.map((u, i) => <li key={i}>{fmtDay(u.day)} — {u.title}</li>)}</ul> : <p className="muted">{t('noneYet')}</p>}</Section>
    </aside></div></>;
}
