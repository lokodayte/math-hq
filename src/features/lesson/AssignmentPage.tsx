import { useEffect, useMemo } from 'react';
import { Link, useParams } from 'react-router';
import { useStudent } from '../../app/student.tsx';
import { HelpButton, mentorName } from '../../components/Help.tsx';
import { AnswerReview, ResultCounts, Runner, toResult, useRun, type Run } from '../../components/Runner.tsx';
import { Button, ButtonLink, Empty, Meter, Notice, PageHead, Section } from '../../components/ui.tsx';
import { reached } from '../../domain/mastery.ts';
import { hash } from '../../domain/selection.ts';
import type { Assignment, Attempt } from '../../domain/types.ts';
import { fmtDay, fmtMinutes, t, tx } from '../../i18n/index.ts';

/** The last answer to each question of an assignment, from any device. */
export function assignmentAttempts(a: Assignment, attempts: Attempt[]): Attempt[] { const last = new Map(attempts.filter((x) => x.contextId === a.id).map((x) => [x.questionId, x])); return a.questionIds.map((q) => last.get(q)).filter((x) => !!x); }

export default function AssignmentPage() {
  const { id = '' } = useParams(), { data } = useStudent(), a = data.assignments.find((x) => x.id === id);
  if (!a) return <Empty action={<ButtonLink to="/">{t('today')}</ButtonLink>}>{t('assignmentMissing')}</Empty>;
  return <AssignmentView key={a.id + hash(a.questionIds.join())} a={a} />;
}
function AssignmentView({ a }: { a: Assignment }) {
  const { content, store, data, progress, today, mentors } = useStudent(), saved = data.assignmentProgress.find((p) => p.assignmentId === a.id), learn = a.type === 'learn', silent = a.type === 'assessment' || (a.type === 'review' && a.questionIds.some((q) => content.question.get(q)?.pool === 'review'));
  const known = useMemo(() => { const have = new Set(assignmentAttempts(a, data.attempts).map((x) => x.questionId)); return a.questionIds.filter((q) => content.question.has(q) && (!content.quarantined.has(q) || have.has(q))); }, [a, content, data.attempts]), done = useMemo(() => assignmentAttempts(a, data.attempts), [a, data.attempts]);
  // A topic counts as learnt here once its explanation was read and its practice is complete.
  const learnt = learn ? a.lessonIds.filter((l) => reached(progress.states.get(l), 'practiced')).length : 0, completed = learn ? learnt : done.length, total = learn ? a.lessonIds.length : known.length;
  const { run, save, restart, live } = useRun(`assignment:${a.id}:${hash(a.questionIds.join())}`, () => { const have = new Set(assignmentAttempts(a, store.getData().attempts).map((x) => x.questionId)); return known.filter((q) => !have.has(q)); }, a.id);
  useEffect(() => {
    if (a.status !== 'active' || saved?.completedAt || (saved && saved.completed === completed && saved.total === total) || (!saved && completed === 0)) return;
    const now = new Date().toISOString(), all = completed >= total && total > 0;
    store.setAssignmentProgress({ assignmentId: a.id, completed, total, startedAt: saved?.startedAt ?? now, completedAt: all ? now : null, updatedAt: now });
    if (!all) return;
    void store.event('assignment-completed', { data: { assignmentId: a.id } });
    if (!learn) store.addResult(toResult('assignment', { id: a.id } as Run, assignmentAttempts(a, store.getData().attempts), today));
    if (a.type === 'review') for (const l of new Set(done.map((x) => x.lessonId))) void store.event('review-completed', { lessonId: l, data: { contextId: a.id, passed: !done.some((x) => x.lessonId === l && x.correctness === 'incorrect') } });
  }, [a, saved, completed, total, store, learn, today, done]);
  const over = !!saved?.completedAt, started = !!run && (live || run.done.length > 0 || !!run.draft || data.events.some((e) => e.type === 'assessment-started' && e.data.contextId === a.id));
  const head = <PageHead back={{ to: '/', label: t('today') }} title={tx(`atype_${a.type}`)} lead={a.lessonIds.map((l) => content.lesson.get(l)?.title).join(' · ')} />;
  const info = <><ul className="chips"><li>{t('from', { name: mentorName(mentors, a.mentorId) })}</li>{a.dueOn && <li>{t('dueOn', { day: fmtDay(a.dueOn) })}</li>}<li>{fmtMinutes(a.estimatedMinutes)}</li><li>{tx(`priority_${a.priority}`)}</li></ul>{a.instructions && <Notice><strong>{t('instructions')}</strong><p>{a.instructions}</p></Notice>}{a.feedback && <Notice tone="good"><strong>{t('mentorFeedback')}</strong><p>{a.feedback}</p></Notice>}
    <Meter value={completed} max={total} label={t('nOf', { n: completed, of: total })} /><p className="muted">{t(learn ? 'topicsDone' : 'questionsDone', { n: completed, of: total })}</p></>;
  if (a.status === 'cancelled') return <>{head}<Notice>{t('assignmentCancelled')}</Notice></>;
  if (learn) return <>{head}{info}{over && <Notice tone="good">{t('assignmentDone')}</Notice>}<ul className="cards">{a.lessonIds.map((l) => <li key={l}><Link className="card-link" to={`/lesson/${l}`}><strong>{content.lesson.get(l)?.title}</strong><span className="muted">{tx(progress.states.get(l)?.status ?? 'notStarted')}</span></Link></li>)}</ul><HelpButton assignmentId={a.id} lessonId={a.lessonIds[0]} /></>;
  if (over) return <>{head}{info}<Notice tone="good">{t('assignmentDone')}</Notice><Section title={t('answersReview')}><ResultCounts attempts={done} /><AnswerReview attempts={done} showLesson={a.lessonIds.length > 1} /></Section><ButtonLink variant="primary" to="/">{t('today')}</ButtonLink></>;
  if (!run) return <p className="muted">{t('loading')}</p>;
  if (!run.questionIds.length || run.finished) return <>{head}{info}<Notice>{t('assignmentLeft', { n: total - completed })}</Notice><Button variant="primary" disabled={store.viewOnly} onClick={restart}>{t('continueWord')}</Button></>;
  if (!started) return <>{head}{info}<p>{t(silent ? 'assessmentRules' : 'assignmentRules')}</p>{a.requireReasoning && <p>{t('reasoningWillBeAsked')}</p>}<Button variant="primary" disabled={store.viewOnly} onClick={() => void store.event('assessment-started', { data: { contextId: a.id, kind: 'assignment', total } })}>{t('beginWork')}</Button></>;
  return <>{head}<Runner run={run} save={save} context={a.type === 'assessment' ? 'assessment' : 'assignment'} mode={silent ? 'silent' : 'guided'} requireReasoning={a.requireReasoning} assignmentId={a.id} label={tx(`atype_${a.type}`)} onFinish={() => {}} /></>;
}
