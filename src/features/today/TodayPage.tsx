import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useStudent } from '../../app/student.tsx';
import { Icon, type IconName } from '../../components/Icon.tsx';
import { Button, ButtonLink, Meter, Notice, PageHead, Section, StatusBadge } from '../../components/ui.tsx';
import { assignmentRemaining, effectivePrefs, previewDays, remainingSteps, type Task, type TaskKind } from '../../domain/planner.ts';
import { coverage } from '../../domain/analytics.ts';
import { addDays } from '../../domain/dates.ts';
import { fmtDay, fmtDayLong, fmtMinutes, t, tx } from '../../i18n/index.ts';
import { STEPS, taskPath } from '../lesson/LessonPage.tsx';

const TASK_ICON: Record<TaskKind, IconName> = { review: 'review', refresh: 'review', explain: 'library', practice: 'note', check: 'target', assignment: 'assignment' };

export function TaskRow({ task, next }: { task: Task; next?: boolean }) {
  const { content, data } = useStudent();
  const a = task.assignmentId ? data.assignments.find((x) => x.id === task.assignmentId) : null, lesson = content.lesson.get(task.lessonId ?? a?.lessonIds[0] ?? '');
  return <li className={`task ${task.done ? 'done' : ''} ${next ? 'next' : ''}`}><Link to={taskPath(task)}>
    <span className="task-icon"><Icon name={task.done ? 'check' : TASK_ICON[task.kind]} /></span>
    <span className="task-main"><strong>{a ? tx(`atype_${a.type}`) : t(`task_${task.kind}`)}{lesson && <>{t('colon')}{lesson.title}</>}</strong>
      <span className="muted">{t(`purpose_${task.purpose}`)}{task.towards && <> · {t('towards', { title: content.lesson.get(task.towards)!.title })}</>}{a?.dueOn && <> · {t('dueOn', { day: fmtDay(a.dueOn) })}</>}</span></span>
    <span className="task-time">{task.done ? t('done') : fmtMinutes(task.minutes)}</span></Link></li>;
}

export default function TodayPage() {
  const { content, store, data, progress, today, plan, mentor } = useStudent();
  const [place, setPlace] = useState<{ lessonId: string; step: number } | null>(null);
  useEffect(() => { void store.getLocal<{ lessonId: string; step: number }>('place').then((p) => setPlace(p && content.lesson.has(p.lessonId) ? p : null)); }, [store, content]);
  const planned = plan.tasks.find((x) => !x.done);
  // The plan is fixed for the day, but "continue" means the lesson that is really open, even if it was not planned.
  const elsewhere = place && planned && ['explain', 'practice', 'check'].includes(planned.kind) && place.lessonId !== planned.lessonId && data.attempts.some((a) => a.lessonId === place.lessonId && a.day === today) && remainingSteps(progress.states.get(place.lessonId)!).length > 0
    ? { ...planned, id: `continue:${place.lessonId}`, lessonId: place.lessonId, purpose: 'continue' as const, towards: null } : null;
  const first = elsewhere ?? planned, focus = plan.focus ? content.lesson.get(plan.focus)! : null, fs = focus && progress.states.get(focus.id)!;
  const doneMinutes = plan.tasks.filter((x) => x.done).reduce((n, x) => n + x.minutes, 0), total = plan.tasks.reduce((n, x) => n + x.minutes, 0);
  const c = coverage(content, progress), prefs = effectivePrefs(data.settings, data.plan, today), name = data.settings.nickname;
  const planNew = data.plan && data.plan.createdAt.slice(0, 10) >= addDays(today, -7) ? data.plan : null;
  // The same task that is already open continues at its saved step; anything else starts with the first unfinished task.
  const resume = first && place && first.lessonId === place.lessonId && !['review', 'refresh', 'assignment'].includes(first.kind) ? `/lesson/${place.lessonId}/${place.step}` : first ? taskPath(first) : null;
  const pendingAssignments = data.assignments.filter((a) => a.status === 'active' && assignmentRemaining(a, data.assignmentProgress.find((p) => p.assignmentId === a.id)) > 0 && !plan.tasks.some((x) => x.assignmentId === a.id));
  return <div className="today">
    <PageHead title={name ? t('helloName', { name }) : t('hello')} lead={fmtDayLong(today)} />
    {data.settings.paused ? <section className="hero"><h2>{t('pausedTitle')}</h2><p>{t('pausedBody')}</p><Button variant="primary" onClick={() => store.updateSettings({ paused: false })}>{t('resumePlan')}</Button></section>
      : plan.rest ? <section className="hero"><h2>{t('restTitle')}</h2><p>{t('restBody')}</p><div className="hero-actions"><ButtonLink to="/map" icon="map">{t('map')}</ButtonLink>{data.settings.restDates.includes(today) && <Button variant="quiet" onClick={() => store.updateSettings({ restDates: data.settings.restDates.filter((d) => d !== today) })}>{t('restUndo')}</Button>}</div></section>
        : plan.done ? <section className="hero hero-done"><h2>{t('dailyDone')}</h2><p>{t('continueTomorrow')}</p><div className="hero-actions"><ButtonLink to="/map" icon="map">{t('map')}</ButtonLink><ButtonLink variant="quiet" to="/progress">{t('progress')}</ButtonLink></div></section>
          : resume && first ? <section className="hero"><p className="eyebrow">{t('goal')}</p><h2>{content.lesson.get(first.lessonId ?? '')?.title ?? t('task_assignment')}</h2>
            <p>{t(`purposeLong_${first.purpose}`)}{first.towards && ` ${t('towardsLong', { title: content.lesson.get(first.towards)!.title })}`}</p>
            {resume.startsWith('/lesson') && place && first.lessonId === place.lessonId && place.step > 1 && <p className="muted">{t('youStoppedAt', { step: t(STEPS[place.step - 1]!) })}</p>}
            <div className="hero-actions"><ButtonLink variant="primary" className="btn-big" to={resume}>{data.attempts.length || place ? t('resume') : t('start')}</ButtonLink><span className="muted">{t('aboutMinutes', { time: fmtMinutes(first.minutes) })}</span></div></section>
            : <section className="hero"><h2>{t('nothingPlanned')}</h2><p>{t('nothingPlannedBody')}</p><ButtonLink variant="primary" to="/map" icon="map">{t('map')}</ButtonLink></section>}
    {planNew && <Notice><strong>{t('planChangedBy', { name: mentor?.name || t('mentor') })}</strong> {planNew.reason}</Notice>}
    <div className="today-columns"><div>
      {!plan.rest && plan.tasks.length > 0 && <Section title={t('todayPlan')} actions={<span className="muted">{t('minutesOf', { n: doneMinutes, total })}</span>}><Meter value={doneMinutes} max={total} label={t('todayPlan')} /><ol className="tasks">{plan.tasks.map((x) => <TaskRow key={x.id} task={x} next={x === first} />)}</ol>
        {plan.deferredReviews > 0 && <p className="muted small">{t('deferredReviews', { n: plan.deferredReviews })}</p>}</Section>}
      {pendingAssignments.length > 0 && <Section title={t('otherAssignments')}><ul className="tasks">{pendingAssignments.map((a) => <li key={a.id} className="task"><Link to={`/assignment/${a.id}`}><span className="task-icon"><Icon name="assignment" /></span><span className="task-main"><strong>{tx(`atype_${a.type}`)}{t('colon')}{a.lessonIds.map((id) => content.lesson.get(id)?.title).join(', ')}</strong>{a.dueOn && <span className="muted">{t('dueOn', { day: fmtDay(a.dueOn) })}</span>}</span><span className="task-time">{fmtMinutes(a.estimatedMinutes)}</span></Link></li>)}</ul></Section>}
      <Section title={t('comingUp')} actions={<Link to="/plan">{t('printPlan')}</Link>}><ol className="upcoming">{previewDays(content, data, today, 3).map((d) => <li key={d.day}><span className="up-day">{fmtDayLong(d.day)}</span><span>{d.rest ? t('restDay') : <>{d.focus ? content.lesson.get(d.focus)!.title : t('freeChoice')}{d.reviews.length > 0 && <span className="muted"> · {t('reviewsN', { n: d.reviews.length })}</span>}</>}</span></li>)}</ol><p className="muted small">{t('previewNote')}</p></Section>
    </div><aside>
      {focus && fs && <Section title={t('whereAmI')}><p className="where"><strong>{focus.title}</strong><span className="muted">{t('gradeN', { n: focus.grade })} · {content.manifest.branchLabels[focus.branch]}</span><StatusBadge status={fs.status} /></p>
        {content.dependents.get(focus.id)!.length > 0 && <><p>{t('unlocks')}</p><ul className="plain">{content.dependents.get(focus.id)!.slice(0, 3).map((d) => <li key={d}>{content.lesson.get(d)!.title}</li>)}</ul></>}
        <ButtonLink to={`/map?lesson=${focus.id}`} icon="map" small>{t('showOnMap')}</ButtonLink></Section>}
      <Section title={t('progress')}><p>{t('coverPracticed', { n: c.practiced, of: c.total })}</p><Meter value={c.practiced} max={c.total} label={t('coverPracticed', { n: c.practiced, of: c.total })} /><p>{t('coverProficient', { n: c.proficient, of: c.assessable })}</p><Meter tone="good" value={c.proficient} max={c.assessable} label={t('coverProficient', { n: c.proficient, of: c.assessable })} /></Section>
      {!plan.rest && <p className="quiet-actions"><Button small variant="quiet" icon="pause" onClick={() => { store.updateSettings({ restDates: [...data.settings.restDates, today] }); void store.event('rest-day'); }}>{t('restToday')}</Button><span className="muted small">{t('dailyMinutesNow', { n: prefs.dailyMinutes })}</span></p>}
    </aside></div>
  </div>;
}
export function PlanPrintPage() {
  const { content, data, today, plan } = useStudent();
  const days = previewDays(content, data, today, 13);
  return <div className="print-page"><PageHead back={{ to: '/', label: t('today') }} title={t('studyPlan')} lead={t('planFrom', { from: fmtDay(today), to: fmtDay(addDays(today, 13)) })}><Button icon="print" onClick={() => print()}>{t('print')}</Button></PageHead>
    <div className="table-wrap"><table className="table"><thead><tr><th>{t('day')}</th><th>{t('topic')}</th><th>{t('review')}</th><th>{t('doneMark')}</th></tr></thead><tbody>
      <tr><td>{fmtDayLong(today)}</td><td>{plan.rest ? t('restDay') : [...new Set(plan.tasks.filter((x) => !['review', 'refresh'].includes(x.kind)).map((x) => content.lesson.get(x.lessonId ?? data.assignments.find((a) => a.id === x.assignmentId)?.lessonIds[0] ?? '')?.title))].join(', ')}</td><td>{plan.tasks.filter((x) => ['review', 'refresh'].includes(x.kind)).map((x) => content.lesson.get(x.lessonId!)!.title).join(', ')}</td><td>☐</td></tr>
      {days.map((d) => <tr key={d.day}><td>{fmtDayLong(d.day)}</td><td>{d.rest ? t('restDay') : d.focus ? content.lesson.get(d.focus)!.title : t('freeChoice')}</td><td>{d.reviews.map((r) => content.lesson.get(r)!.title).join(', ')}</td><td>☐</td></tr>)}
    </tbody></table></div><p className="muted">{t('previewNote')}</p></div>;
}
