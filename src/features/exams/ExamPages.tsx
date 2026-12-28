import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useStudent } from '../../app/student.tsx';
import { AnswerReview, ResultCounts, Runner, toResult, useRun } from '../../components/Runner.tsx';
import { Button, ButtonLink, Choice, Empty, Field, Notice, PageHead, Section } from '../../components/ui.tsx';
import { reached } from '../../domain/mastery.ts';
import { planExam } from '../../domain/selection.ts';
import { GRADES, type Attempt } from '../../domain/types.ts';
import { fmtDateTime, t } from '../../i18n/index.ts';

type Scope = 'practiced' | 'grade' | 'chosen';
export default function ExamsPage() {
  const { content, store, data, progress } = useStudent(), go = useNavigate();
  const [scope, setScope] = useState<Scope>('practiced'), [grade, setGrade] = useState<number>(data.settings.grade ?? 5), [count, setCount] = useState(5), [chosen, setChosen] = useState<string[]>([]), [seed] = useState(() => crypto.randomUUID());
  const lessons = useMemo(() => (scope === 'practiced' ? content.lessons.filter((l) => reached(progress.states.get(l.id), 'practiced')) : scope === 'grade' ? content.lessons.filter((l) => l.grade === grade) : content.lessons.filter((l) => chosen.includes(l.id))).map((l) => l.id), [scope, grade, chosen, content, progress]);
  const plan = useMemo(() => planExam(content, progress.evidence, lessons, count, seed), [content, progress, lessons, count, seed]);
  const begin = async () => { const id = crypto.randomUUID(); await store.setLocal(`exam:${id}`, plan.questions.map((q) => q.id)); void store.event('assessment-started', { data: { contextId: id, kind: 'exam', total: plan.questions.length } }); void go(`/exams/${id}`); };
  const past = data.results.filter((r) => r.kind === 'exam').sort((a, b) => (a.at < b.at ? 1 : -1));
  return <><PageHead title={t('tests')} lead={t('testsLead')} />
    <Section title={t('newTest')}>
      <Choice legend={t('testScope')} value={scope} onChange={setScope} options={[{ value: 'practiced', label: t('scopePracticed') }, { value: 'grade', label: t('scopeGrade') }, { value: 'chosen', label: t('scopeChosen') }]} />
      {scope === 'grade' && <Field label={t('grade')}>{(p) => <select {...p} value={grade} onChange={(e) => setGrade(Number(e.target.value))}>{GRADES.map((g) => <option key={g} value={g}>{t('gradeN', { n: g })}</option>)}</select>}</Field>}
      {scope === 'chosen' && <div className="picker" role="group" aria-label={t('scopeChosen')}>{GRADES.map((g) => <details key={g}><summary>{t('gradeN', { n: g })}</summary>{content.lessons.filter((l) => l.grade === g && l.masteryEvidenceAvailable).map((l) => <label key={l.id} className="toggle"><input type="checkbox" checked={chosen.includes(l.id)} onChange={(e) => setChosen(e.target.checked ? [...chosen, l.id] : chosen.filter((x) => x !== l.id))} /><span>{l.title}</span></label>)}</details>)}</div>}
      <Choice legend={t('questionCount')} value={count} onChange={setCount} options={[5, 10, 15].map((n) => ({ value: n, label: String(n) }))} />
      {lessons.length === 0 ? <Notice>{t(scope === 'practiced' ? 'testNoPracticed' : 'testChooseTopics')}</Notice> : plan.questions.length < count ? <Notice tone="warn">{t('testShortage', { n: plan.questions.length, of: count })}</Notice> : null}
      {lessons.length > 0 && plan.uncovered.length > 0 && <details className="muted small"><summary>{t('testUncovered', { n: plan.uncovered.length })}</summary><ul>{plan.uncovered.map((id) => <li key={id}>{content.lesson.get(id)!.title}</li>)}</ul></details>}
      <p className="muted small">{t('testRule')}</p>
      <Button variant="primary" disabled={!plan.questions.length || store.viewOnly} onClick={() => void begin()}>{t('beginTest', { n: plan.questions.length })}</Button>
    </Section>
    {past.length > 0 && <Section title={t('pastTests')}><ul className="rows">{past.map((r) => <li key={r.id}><div><strong>{t('nOf', { n: r.correct, of: r.attemptIds.length })}</strong><span className="muted">{fmtDateTime(r.at, data.settings.timeZone)}</span></div><Link to={`/exams/${r.contextId}`}>{t('open')}</Link></li>)}</ul></Section>}</>;
}
export function TopicBreakdown({ attempts }: { attempts: Attempt[] }) {
  const { content } = useStudent(), ids = [...new Set(attempts.map((a) => a.lessonId))];
  return <table className="table"><caption className="sr-only">{t('byTopic')}</caption><thead><tr><th>{t('topic')}</th><th>{t('result')}</th><th /></tr></thead><tbody>{ids.map((id) => { const l = attempts.filter((a) => a.lessonId === id), c = l.filter((a) => a.correctness === 'correct').length; return <tr key={id}><td>{content.lesson.get(id)?.title}</td><td>{t('nOf', { n: c, of: l.length })}</td><td>{c < l.length && <Link to={`/lesson/${id}`}>{t('revisit')}</Link>}</td></tr>; })}</tbody></table>;
}
export function ExamPage() {
  const { id = '' } = useParams();
  const { store, data } = useStudent();
  const [ids, setIds] = useState<string[] | null>(null);
  useEffect(() => { let on = true; void store.getLocal<string[]>(`exam:${id}`).then((x) => { if (on) setIds(x ?? []); }); return () => { on = false; }; }, [store, id]);
  const past = data.results.find((r) => r.contextId === id);
  if (past) { const list = past.attemptIds.map((x) => data.attempts.find((a) => a.id === x)).filter((a) => !!a); return <><PageHead back={{ to: '/exams', label: t('tests') }} title={t('testResult')} lead={fmtDateTime(past.at, data.settings.timeZone)} /><ResultCounts attempts={list} /><Section title={t('byTopic')}><TopicBreakdown attempts={list} /></Section><Section title={t('answersReview')}><AnswerReview attempts={list} showLesson /></Section><Notice>{t('testNotFullGrade')}</Notice></>; }
  // In a mentor's view the questions of an open test come from the learner's screen.
  const open = store.viewOnly && store.getLive()?.run?.key === `examrun:${id}` ? store.getLive()!.run!.questionIds : ids;
  if (!open) return <p className="muted">{t('loading')}</p>;
  if (!open.length) return <Empty action={<ButtonLink to="/exams">{t('tests')}</ButtonLink>}>{t('testMissing')}</Empty>;
  return <ExamRun id={id} ids={open} />;
}
function ExamRun({ id, ids }: { id: string; ids: string[] }) {
  const { store, today } = useStudent(), { run, save } = useRun(`examrun:${id}`, () => ids, id);
  if (!run || run.finished) return <p className="muted">{t('loading')}</p>;
  return <><PageHead title={t('testTitle')} /><Runner run={run} save={save} context="exam" mode="silent" label={t('testTitle')} onFinish={(r, attempts) => { store.addResult(toResult('exam', r, attempts, today)); void store.event('assessment-completed', { data: { contextId: id, kind: 'exam', total: attempts.length } }); }} /></>;
}
