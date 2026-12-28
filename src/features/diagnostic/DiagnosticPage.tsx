import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useStudent } from '../../app/student.tsx';
import { Panorama } from '../../art/scenes.tsx';
import { AnswerReview, Runner, toResult, useRun, type Run } from '../../components/Runner.tsx';
import { Button, ButtonLink, Notice, PageHead, Section } from '../../components/ui.tsx';
import { nextDiagnostic, type DiagnosticState } from '../../domain/selection.ts';
import { previewDays } from '../../domain/planner.ts';
import { fmtDayLong, t } from '../../i18n/index.ts';

export const DIAGNOSTIC_LIMIT = 20;
export default function DiagnosticPage() {
  const { content, store, data, progress, today, plan } = useStudent();
  // Eligibility is fixed by what had been seen before this diagnostic, so its own answers do not remove questions mid-way.
  const pick = (run: Pick<Run, 'questionIds' | 'done'>): string | null => {
    if (run.questionIds.length >= DIAGNOSTIC_LIMIT) return null;
    const all = new Map(store.getData().attempts.map((a) => [a.id, a]));
    const st: DiagnosticState = { asked: run.done.map((d) => ({ questionId: d.questionId, lessonId: content.question.get(d.questionId)!.lessonId, correct: all.get(d.attemptId)?.correctness === 'correct' })) };
    return nextDiagnostic(content, progress.evidence, st, data.settings.grade)?.id ?? null;
  };
  const { run, save, restart, live } = useRun('diagnostic', () => { const q = pick({ questionIds: [], done: [] }); return q ? [q] : []; });
  const [begun, setBegun] = useState(false);
  const done = useMemo(() => (run?.done ?? []).map((d) => data.attempts.find((a) => a.id === d.attemptId)).filter((a) => !!a), [run, data.attempts]);
  if (!run) return <p className="muted">{t('loading')}</p>;
  const stop = (r: Run) => { const by = new Map(store.getData().attempts.map((a) => [a.id, a])), list = r.done.map((d) => by.get(d.attemptId)).filter((a) => !!a); if (list.length) { store.addResult(toResult('diagnostic', r, list, today)); void store.event('assessment-completed', { data: { contextId: r.id, kind: 'diagnostic', total: list.length } }); } };
  if (run.finished) {
    const lessons = (ok: boolean) => [...new Set(done.filter((a) => (a.correctness === 'correct') === ok).map((a) => a.lessonId))].map((id) => content.lesson.get(id)!);
    const focus = plan.focus ? content.lesson.get(plan.focus)! : null, school = data.settings.schoolTopic ? content.lesson.get(data.settings.schoolTopic) : null, week = previewDays(content, data, today, 6);
    const list = (ok: boolean) => (lessons(ok).length ? <ul className="plain">{lessons(ok).map((l) => <li key={l.id}><Link to={`/lesson/${l.id}`}>{l.title}</Link> <span className="muted">{t('gradeShort', { n: l.grade })}</span></li>)}</ul> : <p className="muted">{t('noneYet')}</p>);
    return <><section className="hero hero-done"><Panorama stages={['done', 'next', 'open', 'open']} /><div className="hero-text"><PageHead title={t('diagTitle')} lead={t('diagnosticCounts', { n: done.length, c: done.filter((a) => a.correctness === 'correct').length })} />
      {focus && <><p className="eyebrow">{t('startHere')}</p><h2>{focus.title}</h2><p>{t('gradeN', { n: focus.grade })} · {content.manifest.branchLabels[focus.branch]}</p><div className="hero-actions"><ButtonLink variant="primary" className="btn-big" to={`/lesson/${focus.id}/1`}>{t('start')}</ButtonLink><ButtonLink to="/map" icon="map">{t('mapFull')}</ButtonLink></div></>}</div></section>
      <div className="two day-two"><Section title={t('diagBase')}><p className="muted">{t('diagBaseLead')}</p>{list(false)}</Section><Section title={t('diagStrong')}><p className="muted">{t('diagStrongLead')}</p>{list(true)}</Section></div>
      <Section title={t('diagWeek')}><p className="lead">{t('diagWeekLead')}</p>{school && school.id !== focus?.id && <p>{t('diagSchool', { lesson: school.title })}</p>}<ol className="upcoming">{focus && <li><span className="up-day">{t('today')}</span><span>{focus.title}</span></li>}{week.map((d) => <li key={d.day}><span className="up-day">{fmtDayLong(d.day)}</span><span>{d.rest ? t('restDay') : d.focus ? content.lesson.get(d.focus)!.title : t('freeChoice')}{d.reviews.length > 0 && <span className="muted"> · {t('reviewsN', { n: d.reviews.length })}</span>}</span></li>)}</ol></Section>
      <Section title={t('answersReview')}><AnswerReview attempts={done} showLesson /></Section><Button disabled={store.viewOnly} onClick={() => { restart(); setBegun(false); }}>{t('diagnosticRepeat')}</Button></>;
  }
  if (!run.questionIds.length) return <><PageHead title={t('diagnostic')} /><Notice tone="warn">{t('diagnosticUsedUp')}</Notice><ButtonLink variant="primary" to="/">{t('today')}</ButtonLink></>;
  if (!begun && !live && !run.done.length && !run.draft) return <><PageHead title={t('diagnostic')} lead={t('diagnosticLead')} /><ul className="facts"><li>{t('diagFact1', { n: DIAGNOSTIC_LIMIT })}</li><li>{t('diagFact2')}</li><li>{t('diagFact3')}</li><li>{t('diagFact4')}</li></ul>
    <div className="runner-actions"><Button variant="primary" disabled={store.viewOnly} onClick={() => { setBegun(true); void store.event('assessment-started', { data: { contextId: run.id, kind: 'diagnostic' } }); }}>{t('beginDiagnostic')}</Button><ButtonLink variant="quiet" to="/">{t('later')}</ButtonLink></div></>;
  return <><PageHead title={t('diagnostic')}>{run.done.length >= 5 && <Button small variant="quiet" disabled={store.viewOnly} onClick={() => { const r = { ...run, finished: true }; save(r); stop(r); }}>{t('finishEarly')}</Button>}</PageHead>
    <Runner run={run} save={save} context="diagnostic" mode="silent" label={t('diagnostic')} planned={DIAGNOSTIC_LIMIT} next={pick} onFinish={stop} /></>;
}
