import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { useStudent } from '../../app/student.tsx';
import { HelpButton } from '../../components/Help.tsx';
import { Icon } from '../../components/Icon.tsx';
import { MathText } from '../../components/MathText.tsx';
import { AnswerReview, Expected, ResultCounts, Runner, tally, useRun } from '../../components/Runner.tsx';
import { Button, ButtonLink, Empty, IconButton, Notice, PageHead, Section, StatusBadge } from '../../components/ui.tsx';
import { RULES, reached, satisfied, unseenQuestions, weakPrerequisites, type LessonState } from '../../domain/mastery.ts';
import { practiceQueue, seededOrder } from '../../domain/selection.ts';
import type { Lesson } from '../../domain/types.ts';
import { fmtDay, t, tx } from '../../i18n/index.ts';
import { LessonLab } from '../../visuals/labs.tsx';

export const STEPS = ['explanation', 'workedExamples', 'practice', 'independent', 'summary'] as const;
export const PRACTICE_COUNT = 6;

export default function LessonPage() {
  const { id = '', step } = useParams();
  const { content, store, data, progress } = useStudent();
  const lesson = content.lesson.get(id), n = Math.min(5, Math.max(1, Number(step) || 1));
  useEffect(() => {
    if (!lesson) return;
    void store.setLocal('place', { lessonId: id, step: n });
    if (!store.getData().events.some((e) => e.type === 'lesson-opened' && e.lessonId === id && e.sessionId === store.sessionId)) void store.event('lesson-opened', { lessonId: id });
  }, [store, lesson, id, n]);
  if (!lesson) return <Empty action={<ButtonLink to="/library">{t('library')}</ButtonLink>}>{t('lessonMissing')}</Empty>;
  if (!step) return <Navigate to={`/lesson/${id}/1`} replace />;
  const s = progress.states.get(id)!, saved = data.bookmarks.includes(id);
  return <div className="lesson">
    <PageHead back={{ to: `/map?lesson=${id}`, label: `${t('gradeN', { n: lesson.grade })} · ${content.manifest.branchLabels[lesson.branch]}` }} title={lesson.title}>
      <StatusBadge status={s.status} /><IconButton icon="bookmark" label={saved ? t('bookmarkRemove') : t('bookmarkAdd')} aria-pressed={saved} className={saved ? 'on' : ''} onClick={() => store.toggleBookmark(id)} />
    </PageHead>
    <nav className="steps" aria-label={t('lessonSteps')}><ol>{STEPS.map((k, i) => <li key={k}><Link to={`/lesson/${id}/${i + 1}`} aria-current={i + 1 === n ? 'step' : undefined} className={i + 1 === n ? 'on' : ''}><span>{i + 1}</span>{t(k)}</Link></li>)}</ol></nav>
    <div className="lesson-body" key={`${id}/${n}`}>
      {n === 1 && <Explanation lesson={lesson} />}{n === 2 && <Examples lesson={lesson} />}{n === 3 && <Practice lesson={lesson} />}{n === 4 && <Check lesson={lesson} s={s} />}{n === 5 && <Summary lesson={lesson} s={s} />}
    </div>
    <Notebook lessonId={id} />
  </div>;
}

function Explanation({ lesson }: { lesson: Lesson }) {
  const { content, progress } = useStudent();
  const weak = weakPrerequisites(content, progress.states, lesson.id), isOk = satisfied(content, progress.states);
  const next = content.dependents.get(lesson.id)!, terms = content.glossary.filter((g) => g.lessonId === lesson.id);
  return <>
    {weak.length > 0 && <Notice tone="warn"><p>{t('weakPrereqNotice')}</p><ul className="plain">{weak.map((p) => <li key={p}><Link to={`/lesson/${p}`}>{content.lesson.get(p)!.title}</Link></li>)}</ul></Notice>}
    <div className="lesson-columns"><div>
      <Section title={t('explanation')}><div className="prose">{lesson.explanation.split(/(?<=։)\s+/).map((p, i) => <p key={i} className="math-line"><MathText>{p}</MathText></p>)}</div></Section>
      <LessonLab lessonId={lesson.id} />
    </div><aside>
      <Section title={t('whyHere')}><p>{next.length ? t('unlocks') : t('unlocksNothing')}</p>{next.length > 0 && <ul className="plain">{next.map((d) => <li key={d}><Link to={`/lesson/${d}`}>{content.lesson.get(d)!.title}</Link> <span className="muted">{t('gradeShort', { n: content.lesson.get(d)!.grade })}</span></li>)}</ul>}</Section>
      {lesson.prerequisites.length > 0 && <Section title={t('prerequisites')}><ul className="plain">{lesson.prerequisites.map((p) => <li key={p}><Icon name={isOk(p) ? 'check' : 'ring'} size={16} /> <Link to={`/lesson/${p}`}>{content.lesson.get(p)!.title}</Link><span className="sr-only"> — {isOk(p) ? t('prereqReady') : t('prereqOpen')}</span></li>)}</ul></Section>}
      {terms.length > 0 && <Section title={t('terms')}><dl className="terms">{terms.map((g) => <div key={g.term}><dt>{g.term}</dt><dd><MathText>{g.definition}</MathText></dd></div>)}</dl></Section>}
      {lesson.track === 'placement-unverified' && <Notice>{t('unverifiedTrack')}</Notice>}{lesson.track === 'advanced' && <Notice>{t('advancedNote')}</Notice>}
    </aside></div>
    <div className="step-next"><ButtonLink variant="primary" to={`/lesson/${lesson.id}/2`}>{t('workedExamples')}<Icon name="right" size={18} /></ButtonLink></div>
  </>;
}

function Examples({ lesson }: { lesson: Lesson }) {
  const { store, today } = useStudent(), go = useNavigate();
  const [open, setOpen] = useState(0);
  const finish = () => {
    if (!store.getData().events.some((e) => e.type === 'lesson-completed' && e.lessonId === lesson.id && e.day === today)) void store.event('lesson-completed', { lessonId: lesson.id });
    void go(`/lesson/${lesson.id}/3`);
  };
  return <><p className="lead">{t('examplesLead')}</p>
    {lesson.workedExamples.map((x, i) => <Section key={x.id} title={t('exampleN', { n: i + 1 })} className="example"><p className="question math-line"><MathText>{x.question}</MathText></p>
      {open > i * 2 ? <p className="math-line reveal"><MathText>{x.solution}</MathText></p> : open === i * 2 && <Button onClick={() => setOpen(open + 1)}>{t('showSolutionStep')}</Button>}
      {open > i * 2 + 1 ? <p className="solution-answer reveal"><span>{t('answer')}</span> <strong><Expected>{x.answer}</Expected></strong></p> : open === i * 2 + 1 && <Button onClick={() => setOpen(open + 1)}>{t('showAnswer')}</Button>}
    </Section>)}
    <div className="step-next"><Button variant="primary" onClick={finish}>{t('toPractice')}<Icon name="right" size={18} /></Button></div></>;
}

function Practice({ lesson }: { lesson: Lesson }) {
  const { content, store, progress, data } = useStudent();
  const { run, save, restart } = useRun(`practice:${lesson.id}`, () => practiceQueue(content, progress.evidence, data.attempts, lesson.id, PRACTICE_COUNT).map((q) => q.id));
  const s = progress.states.get(lesson.id)!;
  if (!run) return <p className="muted">{t('loading')}</p>;
  if (run.finished) {
    const done = run.done.map((d) => data.attempts.find((a) => a.id === d.attemptId)).filter((a) => !!a);
    return <Section title={t('practiceDone')}><ResultCounts attempts={done}><p>{reached(s, 'practiced') ? t('practiceEnough') : t('practiceMore')}</p></ResultCounts><AnswerReview attempts={done} />
      <div className="runner-actions">{reached(s, 'practiced') && <ButtonLink variant="primary" to={`/lesson/${lesson.id}/4`}>{t('independent')}</ButtonLink>}<Button variant={reached(s, 'practiced') ? 'secondary' : 'primary'} onClick={restart}>{t('practiceAgain')}</Button><ButtonLink to={`/lesson/${lesson.id}/1`} variant="quiet">{t('explanation')}</ButtonLink></div></Section>;
  }
  return <Runner run={run} save={save} context="practice" mode="guided" label={t('practice')} onFinish={() => void store.setLocal('place', { lessonId: lesson.id, step: 3 })} />;
}

/** Enough unseen questions to reach the evidence minimum; after a miss, the remaining ones. */
export function checkQuestions(unseen: string[], s: LessonState): string[] { return unseen.slice(0, Math.max(1, RULES.independentMin - s.independent.total, s.independent.total >= RULES.independentMin ? 3 : 0)); }
function Check({ lesson, s }: { lesson: Lesson; s: LessonState }) {
  const { content, store, progress, data } = useStudent();
  const { run, save, restart } = useRun(`check:${lesson.id}`, () => checkQuestions(seededOrder(unseenQuestions(content, progress.evidence, lesson.id, 'mastery'), lesson.id).map((q) => q.id), s));
  const [started, setStarted] = useState(false);
  if (!run) return <p className="muted">{t('loading')}</p>;
  if (run.finished) {
    const done = run.done.map((d) => data.attempts.find((a) => a.id === d.attemptId)).filter((a) => !!a), missed = done.filter((a) => a.correctness === 'incorrect').length;
    return <Section title={t('checkDone')}><ResultCounts attempts={done}><p>{s.proficientDay ? t('checkPassed') : missed ? t('checkNotYet') : t('checkPartial')}</p></ResultCounts><AnswerReview attempts={done} />
      <div className="runner-actions"><ButtonLink variant="primary" to={missed ? `/lesson/${lesson.id}/3` : `/lesson/${lesson.id}/5`}>{missed ? t('practiceAgain') : t('summary')}</ButtonLink>{!s.proficientDay && s.unseen.mastery > 0 && !s.insufficient && <Button onClick={restart}>{t('checkAgain')}</Button>}</div></Section>;
  }
  const begun = started || run.done.length > 0 || !!run.draft;
  if (begun && run.questionIds.length > 0) return <Runner run={run} save={save} context="check" mode="silent" label={t('independent')}
    onFinish={(r, attempts) => { const c = tally(attempts); void store.event('assessment-completed', { lessonId: lesson.id, data: { contextId: r.id, correct: c.correct, total: attempts.length } }); }} />;
  if (s.proficientDay) return <Section title={t('independent')}><Notice tone="good">{t('checkAlready', { day: fmtDay(s.proficientDay), n: s.independent.correct, of: s.independent.total })}</Notice><ButtonLink variant="primary" to={`/lesson/${lesson.id}/5`}>{t('summary')}</ButtonLink></Section>;
  if (s.insufficient || run.questionIds.length === 0) return <Section title={t('independent')}><Notice tone="warn"><p>{t('insufficient')}</p><p>{t('insufficientWhy')}</p></Notice><div className="runner-actions"><ButtonLink variant="primary" to={`/lesson/${lesson.id}/3`}>{t('practice')}</ButtonLink><ButtonLink to={`/lesson/${lesson.id}/5`}>{t('summary')}</ButtonLink></div></Section>;
  return <Section title={t('independent')}><p>{t('checkIntro', { n: run.questionIds.length })}</p><p className="muted">{t('checkRule', { min: RULES.independentMin, pct: RULES.independentAccuracy * 100 })}</p>
    {!reached(s, 'practiced') && <Notice>{t('checkEarly')}</Notice>}
    <Button variant="primary" onClick={() => { setStarted(true); void store.event('assessment-started', { lessonId: lesson.id, data: { contextId: run.id } }); }}>{t('startCheck')}</Button></Section>;
}

export function Evidence({ s }: { s: LessonState }) {
  const rows: [string, string][] = [
    [t('evPractice'), s.practice.attempted ? t('nOf', { n: s.practice.correct, of: s.practice.attempted }) : t('noneYet')], [t('evIndependent'), s.independent.total ? t('nOf', { n: s.independent.correct, of: s.independent.total }) : t('noneYet')],
    [t('evRetention'), s.retention.total ? t('nOf', { n: s.retention.correct, of: s.retention.total }) : t('noneYet')], [t('evDiagnostic'), s.diagnostic.total ? t('nOf', { n: s.diagnostic.correct, of: s.diagnostic.total }) : t('noneYet')],
    [t('nextReview'), s.nextReview ? fmtDay(s.nextReview) : t('notScheduled')],
  ];
  return <dl className="evidence">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
}
function Summary({ lesson, s }: { lesson: Lesson; s: LessonState }) {
  const { content, plan, mentor } = useStudent();
  const next = content.dependents.get(lesson.id)!.map((d) => content.lesson.get(d)!), task = plan.tasks.find((x) => !x.done && x.lessonId !== lesson.id);
  return <><Section title={t('summary')}><p className="summary-status"><StatusBadge status={s.status} /> {tx(`statusMeans_${s.base}`)}</p>{s.insufficient && !s.proficientDay && <Notice>{t('insufficient')}</Notice>}<Evidence s={s} /></Section>
    {next.length > 0 && <Section title={t('nowUnlocks')}><ul className="cards">{next.map((l) => <li key={l.id}><Link className="card-link" to={`/lesson/${l.id}`}><strong>{l.title}</strong><span className="muted">{t('gradeN', { n: l.grade })}</span></Link></li>)}</ul></Section>}
    <div className="step-next"><ButtonLink variant="primary" to={task ? taskPath(task) : '/'}>{task ? t('nextTask') : t('today')}</ButtonLink><ButtonLink to={`/map?lesson=${lesson.id}`} icon="map">{t('showOnMap')}</ButtonLink>{mentor && <HelpButton lessonId={lesson.id} />}</div></>;
}
export function taskPath(x: { kind: string; lessonId: string | null; assignmentId: string | null }): string {
  switch (x.kind) {
    case 'review': case 'refresh': return `/review/${x.lessonId}`;
    case 'assignment': return `/assignment/${x.assignmentId}`;
    case 'practice': return `/lesson/${x.lessonId}/3`;
    case 'check': return `/lesson/${x.lessonId}/4`;
    default: return `/lesson/${x.lessonId}/1`;
  }
}

function Notebook({ lessonId }: { lessonId: string }) {
  const { store, data } = useStudent(), saved = data.notes[lessonId] ?? '';
  const [text, setText] = useState(saved), dirty = text !== saved;
  useEffect(() => setText(saved), [saved]);
  // Saved shortly after typing stops; leaving the page saves immediately.
  const commit = useMemo(() => (v: string) => { if (v !== (store.getData().notes[lessonId] ?? '')) store.setNote(lessonId, v); }, [store, lessonId]);
  useEffect(() => { if (!dirty) return; const id = setTimeout(() => commit(text), 1200); return () => clearTimeout(id); }, [dirty, text, commit]);
  return <details className="notebook" open={!!saved || undefined}><summary><Icon name="note" size={18} />{t('notebook')}</summary><label className="sr-only" htmlFor="note">{t('notebook')}</label>
    <textarea id="note" rows={5} maxLength={4000} value={text} placeholder={t('notebookHint')} onChange={(e) => setText(e.target.value)} onBlur={() => commit(text)} /><p className="muted small" role="status">{dirty ? t('saving') : text ? t('saved') : t('notebookPrivate')}</p></details>;
}
