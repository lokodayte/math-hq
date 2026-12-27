import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useStudent } from '../../app/student.tsx';
import { AnswerReview, Runner, toResult, useRun, type Run } from '../../components/Runner.tsx';
import { Button, ButtonLink, Notice, PageHead, Section } from '../../components/ui.tsx';
import { nextDiagnostic, type DiagnosticState } from '../../domain/selection.ts';
import { t } from '../../i18n/index.ts';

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
  const { run, save, restart } = useRun('diagnostic', () => { const q = pick({ questionIds: [], done: [] }); return q ? [q] : []; });
  const [begun, setBegun] = useState(false);
  const done = useMemo(() => (run?.done ?? []).map((d) => data.attempts.find((a) => a.id === d.attemptId)).filter((a) => !!a), [run, data.attempts]);
  if (!run) return <p className="muted">{t('loading')}</p>;
  const stop = (r: Run) => { const by = new Map(store.getData().attempts.map((a) => [a.id, a])), list = r.done.map((d) => by.get(d.attemptId)).filter((a) => !!a); if (list.length) { store.addResult(toResult('diagnostic', r, list, today)); void store.event('assessment-completed', { data: { contextId: r.id, kind: 'diagnostic', total: list.length } }); } };
  if (run.finished) {
    const lessons = (ok: boolean) => [...new Set(done.filter((a) => (a.correctness === 'correct') === ok).map((a) => a.lessonId))].map((id) => content.lesson.get(id)!);
    const focus = plan.focus ? content.lesson.get(plan.focus)! : null;
    return <><PageHead title={t('diagnosticDone')} lead={t('diagnosticCounts', { n: done.length, c: done.filter((a) => a.correctness === 'correct').length })} /><Notice>{t('diagnosticProvisional')}</Notice>
      {focus && <section className="hero"><p className="eyebrow">{t('startHere')}</p><h2>{focus.title}</h2><p>{t('gradeN', { n: focus.grade })} · {content.manifest.branchLabels[focus.branch]}</p><div className="hero-actions"><ButtonLink variant="primary" className="btn-big" to={`/lesson/${focus.id}/1`}>{t('start')}</ButtonLink><ButtonLink to={`/map?lesson=${focus.id}`} icon="map">{t('showOnMap')}</ButtonLink></div></section>}
      <div className="two"><Section title={t('diagKnown')}>{lessons(true).length ? <ul className="plain">{lessons(true).map((l) => <li key={l.id}><Link to={`/lesson/${l.id}`}>{l.title}</Link></li>)}</ul> : <p className="muted">{t('noneYet')}</p>}</Section>
        <Section title={t('diagLearn')}>{lessons(false).length ? <ul className="plain">{lessons(false).map((l) => <li key={l.id}><Link to={`/lesson/${l.id}`}>{l.title}</Link></li>)}</ul> : <p className="muted">{t('noneYet')}</p>}</Section></div>
      <Section title={t('answersReview')}><AnswerReview attempts={done} showLesson /></Section><Button onClick={() => { restart(); setBegun(false); }}>{t('diagnosticRepeat')}</Button></>;
  }
  if (!run.questionIds.length) return <><PageHead title={t('diagnostic')} /><Notice tone="warn">{t('diagnosticUsedUp')}</Notice><ButtonLink variant="primary" to="/">{t('today')}</ButtonLink></>;
  if (!begun && !run.done.length && !run.draft) return <><PageHead title={t('diagnostic')} lead={t('diagnosticLead')} /><ul className="facts"><li>{t('diagFact1', { n: DIAGNOSTIC_LIMIT })}</li><li>{t('diagFact2')}</li><li>{t('diagFact3')}</li><li>{t('diagFact4')}</li></ul>
    <div className="runner-actions"><Button variant="primary" onClick={() => { setBegun(true); void store.event('assessment-started', { data: { contextId: run.id, kind: 'diagnostic' } }); }}>{t('beginDiagnostic')}</Button><ButtonLink variant="quiet" to="/">{t('later')}</ButtonLink></div></>;
  return <><PageHead title={t('diagnostic')}>{run.done.length >= 5 && <Button small variant="quiet" onClick={() => { const r = { ...run, finished: true }; save(r); stop(r); }}>{t('finishEarly')}</Button>}</PageHead>
    <Runner run={run} save={save} context="diagnostic" mode="silent" label={t('diagnostic')} planned={DIAGNOSTIC_LIMIT} next={pick} onFinish={stop} /></>;
}
