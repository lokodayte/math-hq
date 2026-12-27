import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useStudent } from '../../app/student.tsx';
import { AnswerReview, Expected, ResultCounts, Runner, tally, useRun } from '../../components/Runner.tsx';
import { Icon } from '../../components/Icon.tsx';
import { MathText } from '../../components/MathText.tsx';
import { ButtonLink, Choice, Empty, Notice, PageHead, Section, StatusBadge } from '../../components/ui.tsx';
import { mistakeViews } from '../../domain/analytics.ts';
import { isUnseen, RULES, unseenQuestions } from '../../domain/mastery.ts';
import { practiceQueue, seededOrder } from '../../domain/selection.ts';
import { STUDENT_REASONS, type StudentReason } from '../../domain/types.ts';
import { fmtDay, fmtDateTime, t, tx } from '../../i18n/index.ts';

export function ReviewListPage() {
  const { content, progress, today } = useStudent();
  const all = [...progress.states.values()].filter((s) => s.nextReview).sort((a, b) => (a.nextReview! < b.nextReview! ? -1 : 1)), due = all.filter((s) => s.status === 'reviewDue'), later = all.filter((s) => s.nextReview! > today);
  return <><PageHead title={t('review')} lead={t('reviewLead')} />
    <Section title={t('dueNow')}>{due.length ? <ul className="rows">{due.map((s) => <li key={s.lessonId}><div><strong>{content.lesson.get(s.lessonId)!.title}</strong><span className="muted">{s.reviewKind === 'retention' ? t('reviewRetention') : t('reviewRefresh')}</span></div><ButtonLink small variant="primary" to={`/review/${s.lessonId}`}>{t('beginReview')}</ButtonLink></li>)}</ul> : <Empty>{t('nothingDue')}</Empty>}</Section>
    {later.length > 0 && <Section title={t('scheduled')}><ul className="rows">{later.map((s) => <li key={s.lessonId}><div><strong>{content.lesson.get(s.lessonId)!.title}</strong><StatusBadge status={s.status} /></div><span className="muted">{fmtDay(s.nextReview!)}</span></li>)}</ul></Section>}
    <p className="muted small">{t('intervalsNote', { list: RULES.intervals.join(', ') })}</p></>;
}
export function ReviewPage() {
  const { id = '' } = useParams();
  const { content, store, data, progress, today } = useStudent();
  const lesson = content.lesson.get(id), s = progress.states.get(id), kind = s?.reviewKind === 'retention' ? 'retention' : 'refresh';
  const { run, save } = useRun(`review:${id}:${today}`, () => (kind === 'retention' ? seededOrder(unseenQuestions(content, progress.evidence, id, 'review'), id) : practiceQueue(content, progress.evidence, data.attempts, id, RULES.retentionMin)).slice(0, RULES.retentionMin).map((q) => q.id));
  // The kind is decided by the questions actually chosen, so finishing a set cannot relabel it.
  const retention = !!run && run.questionIds.length > 0 && run.questionIds.every((q) => content.question.get(q)!.pool === 'review');
  const done = useMemo(() => (run?.done ?? []).map((d) => data.attempts.find((a) => a.id === d.attemptId)).filter((a) => !!a), [run, data.attempts]);
  if (!lesson || !s) return <Empty action={<ButtonLink to="/review">{t('review')}</ButtonLink>}>{t('lessonMissing')}</Empty>;
  if (!run) return <p className="muted">{t('loading')}</p>;
  const head = <PageHead back={{ to: '/review', label: t('review') }} title={lesson.title} lead={retention ? t('reviewRetentionLead') : t('reviewRefreshLead')} />;
  if (!run.questionIds.length) return <>{head}<Notice tone="warn">{t('notCovered')}</Notice></>;
  if (run.finished) {
    const missed = done.some((a) => a.correctness === 'incorrect');
    return <>{head}<Section title={t('reviewDone')}><ResultCounts attempts={done}><p>{missed ? t('reviewSoon') : t('reviewKept')}{s.nextReview && ` ${t('nextReviewOn', { day: fmtDay(s.nextReview) })}`}</p></ResultCounts><AnswerReview attempts={done} /></Section>
      <div className="runner-actions"><ButtonLink variant="primary" to="/">{t('today')}</ButtonLink>{missed && <ButtonLink to={`/lesson/${id}/1`}>{t('explanation')}</ButtonLink>}</div></>;
  }
  return <>{head}<Runner run={run} save={save} context={retention ? 'review' : 'refresh'} mode="silent" label={t('review')} onFinish={(r, attempts) => { const c = tally(attempts); void store.event('review-completed', { lessonId: id, data: { contextId: r.id, passed: c.incorrect === 0, correct: c.correct, total: attempts.length } }); }} /></>;
}

export function MistakesPage() {
  const { content, store, data } = useStudent();
  const [filter, setFilter] = useState<'open' | 'all'>('open');
  const views = useMemo(() => mistakeViews(data).filter((m) => m.attempt.detail !== 'dont-know'), [data]);
  const solved = useMemo(() => { const last = new Map(data.attempts.map((a) => [a.questionId, a])); return (q: string) => last.get(q)?.correctness === 'correct'; }, [data.attempts]);
  const byQuestion = new Map<string, (typeof views)[number][]>();
  for (const m of views) byQuestion.set(m.attempt.questionId, [...(byQuestion.get(m.attempt.questionId) ?? []), m]);
  const groups = [...byQuestion.values()].filter((g) => filter === 'all' || !solved(g[0]!.attempt.questionId)), grades = new Map(data.grades.map((g) => [g.attemptId, g]));
  return <><PageHead title={t('mistakes')} lead={t('mistakesLead')} />
    <Choice legend={t('show')} hideLegend value={filter} onChange={setFilter} options={[{ value: 'open', label: t('mistakesOpen') }, { value: 'all', label: t('mistakesAll') }]} />
    {groups.length === 0 ? <Empty action={<ButtonLink to="/">{t('today')}</ButtonLink>}>{views.length ? t('mistakesNoneOpen') : t('mistakesNone')}</Empty> : <ul className="mistakes">{groups.map((g) => { const m = g[0]!, a = m.attempt, ok = solved(a.questionId); return <li key={a.id} className="card">
      <div className="card-top"><Link to={`/lesson/${a.lessonId}`}>{content.lesson.get(a.lessonId)?.title ?? a.lessonId}</Link><span className="muted">{fmtDateTime(a.at, data.settings.timeZone)}</span></div>
      <p className="question math-line"><MathText>{a.snapshot.question}</MathText></p>
      <p>{t('yourAnswer')}{t('colon')}<strong><MathText>{a.answer}</MathText></strong>{g.length > 1 && <span className="muted"> · {t('triesN', { n: g.length })}</span>}{ok && <span className="tag tag-good"><Icon name="check" size={14} />{t('fixed')}</span>}</p>
      {m.confidence !== 'low' && m.pattern !== 'no-known-pattern' && <p className="mistake-why"><Icon name="hint" size={16} />{tx(`pattern_${m.pattern}`)}</p>}
      {m.reviewed && m.note && <p className="mentor-note"><Icon name="users" size={16} />{m.note}</p>}{grades.get(a.id)?.comment && <p className="mentor-note"><Icon name="users" size={16} />{grades.get(a.id)!.comment}</p>}
      <details><summary>{t('solution')}</summary><p className="math-line"><MathText>{a.snapshot.solution}</MathText></p><p>{t('answer')}{t('colon')}<strong><Expected>{a.expected}</Expected></strong></p></details>
      <label className="inline-field">{t('whyMistake')} <select value={m.studentReason ?? ''} onChange={(e) => void store.event('mistake-tagged', { lessonId: a.lessonId, questionId: a.questionId, data: { attemptId: a.id, reason: e.target.value as StudentReason } })}><option value="" disabled>{t('choose')}</option>{STUDENT_REASONS.map((r) => <option key={r} value={r}>{t(`reason_${r}`)}</option>)}</select></label>
      <ButtonLink small variant="primary" to={`/mistakes/${a.id}`}>{t('fixMistake')}</ButtonLink></li>; })}</ul>}</>;
}
/** First the same question again, then a different one from the same topic, so that remembering the key is not enough. */
export function MistakeRetryPage() {
  const { id = '' } = useParams();
  const { content, data, progress } = useStudent(), a = data.attempts.find((x) => x.id === id);
  const { run, save } = useRun(`mistake:${id}`, () => {
    if (!a || !content.question.has(a.questionId)) return [];
    const pool = (content.questionsByLesson.get(a.lessonId) ?? []).filter((q) => q.pool === 'practice' && q.id !== a.questionId);
    const fresh = pool.find((q) => isUnseen(q, progress.evidence)) ?? pool[0];
    return [a.questionId, ...(fresh ? [fresh.id] : [])];
  });
  const back = { to: '/mistakes', label: t('mistakes') };
  if (!a) return <><PageHead back={back} title={t('mistakes')} /><Empty>{t('mistakesNone')}</Empty></>;
  if (!run) return <p className="muted">{t('loading')}</p>;
  if (!run.questionIds.length) return <><PageHead back={back} title={t('mistakes')} /><Notice>{t('notCovered')}</Notice></>;
  const done = run.done.map((d) => data.attempts.find((x) => x.id === d.attemptId)).filter((x) => !!x);
  return <><PageHead back={back} title={content.lesson.get(a.lessonId)!.title} lead={t('retryLead')} />
    {run.finished ? <Section title={t('practiceDone')}><ResultCounts attempts={done} /><AnswerReview attempts={done} /><div className="runner-actions"><ButtonLink variant="primary" to="/mistakes">{t('mistakes')}</ButtonLink><ButtonLink to={`/lesson/${a.lessonId}/3`}>{t('practiceAgain')}</ButtonLink></div></Section>
      : <Runner run={{ ...run, tries: run.index === 0 && run.tries === 1 ? 2 : run.tries }} save={save} context="practice" mode="guided" label={t('mistakes')} onFinish={() => {}} />}</>;
}
