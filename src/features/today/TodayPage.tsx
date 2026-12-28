import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useStudent } from '../../app/student.tsx';
import { BadgeArt, Panorama, RegionScene, SpotArt } from '../../art/scenes.tsx';
import { HelpButton } from '../../components/Help.tsx';
import { Icon } from '../../components/Icon.tsx';
import { Button, ButtonLink, Meter, PageHead, Section, StatusBadge } from '../../components/ui.tsx';
import { achievements } from '../../domain/achievements.ts';
import { addDays } from '../../domain/dates.ts';
import { milestone, nodeStatus, openAssignments, regionOf } from '../../domain/expedition.ts';
import { assignmentRemaining, previewDays, remainingSteps, type PlanNote, type Task, type TaskKind } from '../../domain/planner.ts';
import { fmtDay, fmtDayLong, fmtMinutes, t, tx } from '../../i18n/index.ts';
import { STEPS, taskPath } from '../lesson/LessonPage.tsx';

type Stage = 'review' | 'explain' | 'practice' | 'check' | 'assignment';
const STAGE: Record<TaskKind, Stage> = { review: 'review', refresh: 'review', explain: 'explain', practice: 'practice', check: 'check', assignment: 'assignment' };
/** Consecutive tasks of one kind form one stage of the day, so three short reviews read as a single step. */
export function stagesOf(tasks: Task[]): { stage: Stage; tasks: Task[]; done: boolean; minutes: number }[] {
  const out: ReturnType<typeof stagesOf> = [];
  for (const x of tasks) { const last = out.at(-1); if (last && last.stage === STAGE[x.kind]) { last.tasks.push(x); last.done &&= x.done; last.minutes += x.minutes; } else out.push({ stage: STAGE[x.kind], tasks: [x], done: x.done, minutes: x.minutes }); }
  return out;
}
export function NoteText({ note }: { note: PlanNote }) {
  const { content } = useStudent(), title = (id: string) => content.lesson.get(id)!.title;
  switch (note.kind) {
    case 'prerequisite-first': return <>{t('pn_prerequisite-first', { lesson: title(note.lessonId), towards: title(note.towards) })}</>;
    case 'mentor-plan': return <>{t('pn_mentor-plan', { reason: note.reason })}</>;
    case 'moving-faster': return <>{t('pn_moving-faster', { lesson: title(note.lessonId) })}</>;
    case 'more-reviews': case 'assignments-later': return <>{t(`pn_${note.kind}`, { count: note.count })}</>;
    default: return <>{t(`pn_${note.kind}`)}</>;
  }
}

export default function TodayPage() {
  const { content, store, data, progress, today, plan, mentors } = useStudent();
  const [place, setPlace] = useState<{ lessonId: string; step: number } | null>(null);
  useEffect(() => { void store.getLocal<{ lessonId: string; step: number }>('place').then((p) => setPlace(p && content.lesson.has(p.lessonId) ? p : null)); }, [store, content]);
  const planned = plan.tasks.find((x) => !x.done), active = data.attempts.some((a) => a.day === today);
  // The plan is fixed for the day, but "continue" means the lesson that is really open, even if it was not planned.
  const elsewhere = place && planned && ['explain', 'practice', 'check'].includes(planned.kind) && place.lessonId !== planned.lessonId && data.attempts.some((a) => a.lessonId === place.lessonId && a.day === today) && remainingSteps(progress.states.get(place.lessonId)!).length > 0
    ? { ...planned, id: `continue:${place.lessonId}`, lessonId: place.lessonId, purpose: 'continue' as const, towards: null } : null;
  const first = elsewhere ?? planned, stages = stagesOf(plan.tasks), nowAt = stages.findIndex((s) => !s.done), left = plan.tasks.filter((x) => !x.done).reduce((n, x) => n + x.minutes, 0);
  // The same task that is already open continues at its saved step; anything else starts with the first unfinished task.
  const resume = first && place && first.lessonId === place.lessonId && !['review', 'refresh', 'assignment'].includes(first.kind) ? `/lesson/${place.lessonId}/${place.step}` : first ? taskPath(first) : null;
  const waiting = data.assignments.filter((a) => a.status === 'active' && assignmentRemaining(a, data.assignmentProgress.find((p) => p.assignmentId === a.id)) > 0 && !plan.tasks.some((x) => x.assignmentId === a.id));
  const focus = plan.focus ? content.lesson.get(plan.focus)! : null, assigned = useMemo(() => openAssignments(data), [data]), stone = useMemo(() => milestone(content, progress, plan.focus), [content, progress, plan.focus]);
  const won = useMemo(() => achievements(content, data, progress).filter((a, i, all) => all.findIndex((b) => b.kind === a.kind) === i).slice(0, 3), [content, data, progress]), ahead = useMemo(() => previewDays(content, data, today, 4), [content, data, today]);
  const name = data.settings.nickname, title = (id: string | null | undefined) => content.lesson.get(id ?? '')?.title, back = plan.notes.some((n) => n.kind === 'welcome-back'), short = data.settings.shortDay === today;
  const mode = data.settings.paused ? 'paused' : plan.rest ? 'rest' : plan.done ? 'done' : resume && first ? 'go' : 'free';
  const marks = mode === 'done' ? stages.map(() => 'done' as const) : stages.map((s, i) => (s.done ? 'done' as const : i === nowAt ? 'next' as const : 'open' as const));
  const firstAssignment = first?.assignmentId ? data.assignments.find((a) => a.id === first.assignmentId) : null;
  return <div className="today">
    <section className={`hero hero-${mode}`}>
      <Panorama stages={marks} />
      <div className="hero-text">
        <PageHead title={name ? t('helloName', { name }) : t('hello')} lead={fmtDayLong(today)} />
        {mode === 'paused' && <><h2>{t('pausedTitle')}</h2><p>{t('pausedBody')}</p><div className="hero-actions"><Button variant="primary" className="btn-big" disabled={store.viewOnly} onClick={() => store.updateSettings({ paused: false })}>{t('resumePlan')}</Button></div></>}
        {mode === 'rest' && <><h2>{t('restTitle')}</h2><p>{t('restBody')}</p><div className="hero-actions"><ButtonLink to="/map" icon="map">{t('map')}</ButtonLink>{data.settings.restDates.includes(today) && <Button variant="quiet" disabled={store.viewOnly} onClick={() => store.updateSettings({ restDates: data.settings.restDates.filter((d) => d !== today) })}>{t('restUndo')}</Button>}</div></>}
        {mode === 'done' && <><h2>{t('dailyDone')}</h2><p>{t('continueTomorrow')}</p><div className="hero-actions"><ButtonLink variant="primary" className="btn-big" to="/day">{t('seeDay')}</ButtonLink><ButtonLink to="/map" icon="map">{t('map')}</ButtonLink></div></>}
        {mode === 'free' && <><h2>{t('nothingPlanned')}</h2><p>{t('nothingPlannedBody')}</p><div className="hero-actions"><ButtonLink variant="primary" className="btn-big" to="/map" icon="map">{t('map')}</ButtonLink></div></>}
        {mode === 'go' && first && resume && <><p className="hero-motto">{t('everyDay')}</p><p className="eyebrow">{t(['review', 'refresh'].includes(first.kind) ? 'stage_review' : 'current')}</p><h2>{title(first.lessonId ?? firstAssignment?.lessonIds[0]) ?? t('stage_assignment')}</h2>
          <p>{back ? t('welcomeReturn') : first.towards ? <>{t(`purposeLong_${first.purpose}`)} {t('towardsLong', { title: title(first.towards)! })}</> : data.attempts.length || place ? t(`purposeLong_${first.purpose}`) : t('welcomeNew')}</p>
          {resume.startsWith('/lesson') && place && first.lessonId === place.lessonId && place.step > 1 && <p className="hero-stop">{t('youStoppedAt', { step: t(STEPS[place.step - 1]!) })}</p>}
          <div className="hero-actions"><ButtonLink variant="primary" className="btn-big" to={resume}>{data.attempts.length || place ? t('resume') : t('start')}<Icon name="right" size={20} /></ButtonLink>
            <p className="hero-facts"><span><Icon name="clock" size={18} />{t('timeLeft', { time: fmtMinutes(left) })}</span><span><Icon name="path" size={18} />{t('stagePlace', { n: nowAt + 1, total: stages.length })}</span></p></div></>}
      </div>
    </section>

    {mode !== 'rest' && mode !== 'paused' && stages.length > 0 && <Section title={t('todayPath')} className="day-path" actions={active && !plan.done ? <Link to="/day">{t('finishDay')}</Link> : undefined}>
      <ol className="tasks trail">{stages.map((s, i) => { const here = i === nowAt, state = s.done ? 'done' : here ? 'next' : 'later'; return <li key={s.tasks[0]!.id} className={`task ${state}`} aria-current={here ? 'step' : undefined}>
        <span className="stone"><SpotArt name={s.stage} size={46} />{s.done && <span className="stone-check"><Icon name="check" size={16} /></span>}</span>
        <div className="task-main"><h3>{t(`stage_${s.stage}`)}</h3><p className="task-state">{t(s.done ? 'stageDone' : here ? 'stageNow' : 'stageLater')} · {fmtMinutes(s.minutes)}</p>
          <p className="task-what">{t(`stage_${s.stage}_what`)}</p>
          <ul>{s.tasks.map((x) => { const a = x.assignmentId ? data.assignments.find((y) => y.id === x.assignmentId) : null; return <li key={x.id} className={x.done ? 'ok' : ''}><Link to={taskPath(x)}>{a ? <>{tx(`atype_${a.type}`)}{t('colon')}{title(a.lessonIds[0])}</> : title(x.lessonId)}{x.done && <Icon name="check" size={16} aria-label={t('done')} aria-hidden={undefined} />}</Link>{a?.dueOn && <span className="muted small"> {t('dueOn', { day: fmtDay(a.dueOn) })}</span>}</li>; })}</ul></div></li>; })}</ol>
      {plan.notes.length > 0 && <div className="why"><h3>{t('whyToday')}</h3><ul>{plan.notes.slice(0, 3).map((n) => <li key={n.kind}><NoteText note={n} /></li>)}</ul></div>}
      {!plan.done && <p className="quiet-actions">{(short || plan.budget > 15) && <Button small variant="quiet" icon="clock" disabled={store.viewOnly} onClick={() => store.updateSettings({ shortDay: short ? null : today })}>{t(short ? 'shortTodayUndo' : 'shortToday')}</Button>}<Button small variant="quiet" icon="pause" disabled={store.viewOnly} onClick={() => { store.updateSettings({ restDates: [...data.settings.restDates, today] }); void store.event('rest-day'); }}>{t('restToday')}</Button></p>}
    </Section>}

    <div className="today-columns">
      {focus && stone && <section className="where" aria-labelledby="where-h"><div className="where-scene"><RegionScene region={stone.region} /></div><div className="where-text"><h2 id="where-h">{t('whereAmI')}</h2><p className="where-region">{t(`region_${stone.region}`)}</p><p><strong>{focus.title}</strong></p><StatusBadge status={nodeStatus(content, progress, assigned, focus.id)} />
        <h3>{t('nextPeak')}</h3><p>{t('milestoneText', { grade: stone.grade, n: stone.done, of: stone.total })}</p><Meter value={stone.done} max={stone.total} label={t('milestoneText', { grade: stone.grade, n: stone.done, of: stone.total })} />
        <ButtonLink to="/map" icon="map">{t('mapFull')}</ButtonLink></div></section>}
      <div className="today-side">
        <Section title={t('comingUp')} actions={<Link to="/plan">{t('printPlan')}</Link>}><ol className="upcoming">{ahead.map((d) => <li key={d.day}><span className="up-day">{fmtDayLong(d.day)}</span><span>{d.rest ? t('restDay') : d.focus ? title(d.focus) : t('freeChoice')}{d.reviews.length > 0 && <span className="muted"> · {t('reviewsN', { n: d.reviews.length })}</span>}</span></li>)}</ol></Section>
        {waiting.length > 0 && <Section title={t('otherAssignments')}><ul className="plain">{waiting.map((a) => <li key={a.id}><Link to={`/assignment/${a.id}`}>{tx(`atype_${a.type}`)}{t('colon')}{a.lessonIds.map(title).join(', ')}</Link>{a.dueOn && <span className="muted small"> {t('dueOn', { day: fmtDay(a.dueOn) })}</span>}</li>)}</ul></Section>}
        <Section title={t('recentAchievements')} actions={<Link to="/progress">{t('allAchievements')}</Link>}>{won.length ? <ul className="won">{won.map((a) => <li key={a.id}><BadgeArt name={a.kind} size={64} /><div><strong>{t(`ach_${a.kind}`)}</strong><span className="muted">{a.lessonId ? title(a.lessonId) : a.region && t(`region_${a.region}`)}</span></div></li>)}</ul> : <p className="won-none"><BadgeArt name="first-step" earned={false} size={64} /><span>{t('noAchievements')}</span></p>}</Section>
        <section className="help-corner"><SpotArt name="sign" size={52} /><div><h2>{t('needHelp')}</h2><p>{t(mentors.length ? 'needHelpBody' : 'needHelpSolo')}</p><p className="quiet-actions">{focus && <ButtonLink small to={`/lesson/${focus.id}/1`}>{t('openExplanation')}</ButtonLink>}<HelpButton lessonId={focus?.id ?? null} /></p></div></section>
      </div>
    </div>
  </div>;
}
export const regionTitle = (l: Parameters<typeof regionOf>[0]) => t(`region_${regionOf(l)}`);
export function PlanPrintPage() {
  const { content, data, today, plan } = useStudent();
  const days = previewDays(content, data, today, 13);
  return <div className="print-page"><PageHead back={{ to: '/', label: t('today') }} title={t('studyPlan')} lead={t('planFrom', { from: fmtDay(today), to: fmtDay(addDays(today, 13)) })}><Button icon="print" onClick={() => print()}>{t('print')}</Button></PageHead>
    <div className="table-wrap"><table className="table"><thead><tr><th>{t('day')}</th><th>{t('topic')}</th><th>{t('review')}</th><th>{t('doneMark')}</th></tr></thead><tbody>
      <tr><td>{fmtDayLong(today)}</td><td>{plan.rest ? t('restDay') : [...new Set(plan.tasks.filter((x) => !['review', 'refresh'].includes(x.kind)).map((x) => content.lesson.get(x.lessonId ?? data.assignments.find((a) => a.id === x.assignmentId)?.lessonIds[0] ?? '')?.title))].join(', ')}</td><td>{plan.tasks.filter((x) => ['review', 'refresh'].includes(x.kind)).map((x) => content.lesson.get(x.lessonId!)!.title).join(', ')}</td><td>☐</td></tr>
      {days.map((d) => <tr key={d.day}><td>{fmtDayLong(d.day)}</td><td>{d.rest ? t('restDay') : d.focus ? content.lesson.get(d.focus)!.title : t('freeChoice')}</td><td>{d.reviews.map((r) => content.lesson.get(r)!.title).join(', ')}</td><td>☐</td></tr>)}
    </tbody></table></div><p className="muted">{t('previewNote')}</p></div>;
}
