import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { Theirs, useStudent } from '../../app/student.tsx';
import { RegionScene } from '../../art/scenes.tsx';
import { HelpButton } from '../../components/Help.tsx';
import { Icon } from '../../components/Icon.tsx';
import { MathText } from '../../components/MathText.tsx';
import { AnswerReview, Expected, ResultCounts, Runner, tally, useRun } from '../../components/Runner.tsx';
import { Button, ButtonLink, Empty, IconButton, Notice, PageHead, Section, StatusBadge } from '../../components/ui.tsx';
import { mistakeViews } from '../../domain/analytics.ts';
import { regionOf } from '../../domain/expedition.ts';
import { RULES, reached, satisfied, weakPrerequisites, type LessonState } from '../../domain/mastery.ts';
import { checkQueue, practiceQueue } from '../../domain/selection.ts';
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
  if (!step) return <Navigate to={`/lesson/${id}/${data.settings.startWith === 'examples' && !progress.states.get(id)!.explained ? 2 : 1}`} replace />;
  const s = progress.states.get(id)!, saved = data.bookmarks.includes(id);
  return <div className="lesson">
    <PageHead back={{ to: `/map?view=grades&lesson=${id}`, label: `${t('gradeN', { n: lesson.grade })} · ${content.manifest.branchLabels[lesson.branch]}` }} title={lesson.title}>
      <StatusBadge status={s.status} /><IconButton icon="bookmark" label={saved ? t('bookmarkRemove') : t('bookmarkAdd')} aria-pressed={saved} className={saved ? 'on' : ''} disabled={store.viewOnly} onClick={() => store.toggleBookmark(id)} />
    </PageHead>
    <nav className="steps" aria-label={t('lessonSteps')}><ol>{STEPS.map((k, i) => <li key={k}><Link to={`/lesson/${id}/${i + 1}`} aria-current={i + 1 === n ? 'step' : undefined} className={i + 1 === n ? 'on' : ''}><span>{i + 1}</span>{t(k)}</Link></li>)}</ol></nav>
    <div className="lesson-body" key={`${id}/${n}`}>
      {n === 1 && <Explanation lesson={lesson} />}{n === 2 && <Examples lesson={lesson} />}{n === 3 && <Practice lesson={lesson} />}{n === 4 && <Check lesson={lesson} s={s} />}{n === 5 && <Summary lesson={lesson} s={s} />}
    </div>
    {store.viewOnly ? <p className="muted small">{t('viewNotes')}</p> : <Notebook lessonId={id} />}
  </div>;
}

/** A sentence that states a relation between letters is a formula; everything else stays plain text. Wording is never changed. */
const isFormula = (s: string) => /[a-zA-Zα-ωΔπ]/.test(s) && /[=≤≥<>≠]/.test(s);
function Explanation({ lesson }: { lesson: Lesson }) {
  const { content, progress, data } = useStudent(), go = useNavigate();
  const weak = weakPrerequisites(content, progress.states, lesson.id), isOk = satisfied(content, progress.states), next = content.dependents.get(lesson.id)!, terms = content.glossary.filter((g) => g.lessonId === lesson.id);
  const slips = useMemo(() => [...new Set(mistakeViews(data).filter((m) => m.attempt.lessonId === lesson.id && m.confidence !== 'low' && m.pattern !== 'no-known-pattern').map((m) => m.pattern))].slice(0, 3), [data, lesson.id]);
  const examplesFirst = data.settings.startWith === 'examples', finish = useFinishLesson(lesson.id), topic = (id: string) => <li key={id}><Link to={`/lesson/${id}`}>{content.lesson.get(id)!.title}</Link></li>;
  return <>
    {weak.length > 0 && <Notice tone="warn"><p>{t('weakPrereqNotice')}</p><ul className="plain">{weak.map(topic)}</ul></Notice>}
    <div className="lesson-columns"><div>
      <Section title={t('keyIdea')} className="reading"><div className="prose">{lesson.explanation.split(/(?<=։)\s+/).map((p, i) => (isFormula(p) ? <div key={i} className="rule"><span>{t('formulaMark')}</span><p className="math-line"><MathText>{p}</MathText></p></div> : <p key={i} className="math-line"><MathText>{p}</MathText></p>))}</div></Section>
      {terms.length > 0 && <Section title={t('termsMark')}><dl className="terms">{terms.map((g) => <div key={g.term}><dt>{g.term}</dt><dd><MathText>{g.definition}</MathText></dd></div>)}</dl></Section>}
      <LessonLab lessonId={lesson.id} />
      {slips.length > 0 && <section className="slips"><h2>{t('yourSlips')}</h2><p>{t('yourSlipsLead')}</p><ul>{slips.map((p) => <li key={p}><Icon name="hint" size={18} />{tx(`pattern_${p}`)}</li>)}</ul><Link to="/mistakes">{t('mistakes')}</Link></section>}
    </div><aside className="big-picture" aria-labelledby="bp-h"><h2 id="bp-h">{t('bigPicture')}</h2><div className="bp-scene"><RegionScene region={regionOf(lesson)} /></div>
      <ol className="bp"><li><h3>{t('bpFrom')}</h3>{lesson.prerequisites.length ? <ul>{lesson.prerequisites.map((p) => <li key={p}><Icon name={isOk(p) ? 'check' : 'ring'} size={16} /><Link to={`/lesson/${p}`}>{content.lesson.get(p)!.title}</Link><span className="sr-only"> — {isOk(p) ? t('prereqReady') : t('prereqOpen')}</span></li>)}</ul> : <p>{t('bpNothing')}</p>}</li>
        <li className="now"><h3>{t('bpNow')}</h3><p><strong>{lesson.title}</strong></p></li><li><h3>{t('bpTo')}</h3>{next.length ? <><ul>{next.slice(0, 4).map(topic)}</ul>{next.length > 4 && <details><summary>{t('moreBelow')}</summary><ul>{next.slice(4).map(topic)}</ul></details>}</> : <p>{t('bpEnd')}</p>}</li></ol>
      <ButtonLink small icon="map" to={`/map?view=links&lesson=${lesson.id}`}>{t('openLinks')}</ButtonLink>
      {lesson.track === 'placement-unverified' && <Notice>{t('unverifiedTrack')}</Notice>}{lesson.track === 'advanced' && <Notice>{t('advancedNote')}</Notice>}
    </aside></div>
    <div className="step-next">{examplesFirst ? <Button variant="primary" className="btn-big" onClick={() => { finish(); void go(`/lesson/${lesson.id}/3`); }}>{t('toPractice')}<Icon name="right" size={18} /></Button> : <ButtonLink variant="primary" className="btn-big" to={`/lesson/${lesson.id}/2`}>{t('workedExamples')}<Icon name="right" size={18} /></ButtonLink>}</div>
  </>;
}
function useFinishLesson(id: string) {
  const { store, today } = useStudent();
  return () => { if (!store.getData().events.some((e) => e.type === 'lesson-completed' && e.lessonId === id && e.day === today)) void store.event('lesson-completed', { lessonId: id }); };
}

function Examples({ lesson }: { lesson: Lesson }) {
  const { data, progress } = useStudent(), go = useNavigate(), done = useFinishLesson(lesson.id), [open, setOpen] = useState(0);
  // Learners who like to begin with examples read the explanation next.
  const explainNext = data.settings.startWith === 'examples' && !progress.states.get(lesson.id)!.explained, finish = () => { if (!explainNext) done(); void go(`/lesson/${lesson.id}/${explainNext ? 1 : 3}`); };
  return <><p className="lead">{t('examplesLead')}</p>
    {lesson.workedExamples.map((x, i) => <Section key={x.id} title={t('exampleN', { n: i + 1 })} className="example"><p className="question math-line"><MathText>{x.question}</MathText></p>
      {open > i * 2 ? <p className="math-line reveal"><MathText>{x.solution}</MathText></p> : open === i * 2 && <Button onClick={() => setOpen(open + 1)}>{t('showSolutionStep')}</Button>}
      {open > i * 2 + 1 ? <p className="solution-answer reveal"><span>{t('answer')}</span> <strong><Expected>{x.answer}</Expected></strong></p> : open === i * 2 + 1 && <Button onClick={() => setOpen(open + 1)}>{t('showAnswer')}</Button>}
    </Section>)}
    <div className="step-next"><Button variant="primary" className="btn-big" onClick={finish}>{t(explainNext ? 'firstExplain' : 'toPractice')}<Icon name="right" size={18} /></Button></div></>;
}

function Practice({ lesson }: { lesson: Lesson }) {
  const { content, store, progress, data } = useStudent();
  const { run, save, restart } = useRun(`practice:${lesson.id}`, () => practiceQueue(content, progress.evidence, data.attempts, lesson.id, PRACTICE_COUNT).map((q) => q.id));
  const s = progress.states.get(lesson.id)!;
  if (!run) return <p className="muted">{t('loading')}</p>;
  if (run.finished) {
    const done = run.done.map((d) => data.attempts.find((a) => a.id === d.attemptId)).filter((a) => !!a);
    return <Section title={t('practiceDone')}><ResultCounts attempts={done}><p>{reached(s, 'practiced') ? t('practiceEnough') : t('practiceMore')}</p></ResultCounts><AnswerReview attempts={done} />
      <div className="runner-actions">{reached(s, 'practiced') && <ButtonLink variant="primary" to={`/lesson/${lesson.id}/4`}>{t('independent')}</ButtonLink>}<Button variant={reached(s, 'practiced') ? 'secondary' : 'primary'} disabled={store.viewOnly} onClick={restart}>{t('practiceAgain')}</Button><ButtonLink to={`/lesson/${lesson.id}/1`} variant="quiet">{t('explanation')}</ButtonLink></div></Section>;
  }
  return <Runner run={run} save={save} context="practice" mode="guided" label={t('practice')} onFinish={() => void store.setLocal('place', { lessonId: lesson.id, step: 3 })} />;
}

function Check({ lesson, s }: { lesson: Lesson; s: LessonState }) {
  const { content, store, progress, data } = useStudent();
  const { run, save, restart, live } = useRun(`check:${lesson.id}`, () => checkQueue(content, progress.evidence, s).map((q) => q.id));
  const [started, setStarted] = useState(false);
  if (!run) return <p className="muted">{t('loading')}</p>;
  if (run.finished) {
    const done = run.done.map((d) => data.attempts.find((a) => a.id === d.attemptId)).filter((a) => !!a), missed = done.filter((a) => a.correctness === 'incorrect').length;
    return <Section title={t('checkDone')}><ResultCounts attempts={done}><p>{s.proficientDay ? t('checkPassed') : missed ? t('checkNotYet') : t('checkPartial')}</p></ResultCounts><AnswerReview attempts={done} />
      <div className="runner-actions"><ButtonLink variant="primary" to={missed ? `/lesson/${lesson.id}/3` : `/lesson/${lesson.id}/5`}>{missed ? t('practiceAgain') : t('summary')}</ButtonLink>{!s.proficientDay && s.checkOpen && <Button disabled={store.viewOnly} onClick={restart}>{t('checkAgain')}</Button>}</div>{!s.proficientDay && <Shortage s={s} />}</Section>;
  }
  const begun = started || run.done.length > 0 || !!run.draft || live;
  if (begun && run.questionIds.length > 0) return <Runner run={run} save={save} context="check" mode="silent" label={t('independent')}
    onFinish={(r, attempts) => { const c = tally(attempts); void store.event('assessment-completed', { lessonId: lesson.id, data: { contextId: r.id, correct: c.correct, total: attempts.length } }); }} />;
  if (s.proficientDay) return <Section title={t('independent')}><Notice tone="good">{t('checkAlready', { day: fmtDay(s.proficientDay), n: s.independent.correct, of: s.independent.total })}</Notice><ButtonLink variant="primary" to={`/lesson/${lesson.id}/5`}>{t('summary')}</ButtonLink></Section>;
  if (s.insufficient || !s.checkOpen || run.questionIds.length === 0) return <Section title={t('independent')}><Shortage s={s} /><div className="runner-actions"><ButtonLink variant="primary" to={`/lesson/${lesson.id}/3`}>{t('practice')}</ButtonLink><ButtonLink to={`/lesson/${lesson.id}/5`}>{t('summary')}</ButtonLink></div></Section>;
  return <Section title={t('independent')}><p>{t('checkIntro', { n: run.questionIds.length })}</p><p className="muted">{t('checkRule', { min: RULES.independentMin, pct: RULES.independentAccuracy * 100 })}</p>
    {s.checkRound > 1 && <Notice>{t('checkRoundNew')}</Notice>}{!reached(s, 'practiced') && <Notice>{t('checkEarly')}</Notice>}
    <Theirs><Button variant="primary" onClick={() => { setStarted(true); void store.event('assessment-started', { lessonId: lesson.id, data: { contextId: run.id } }); }}>{t('startCheck')}</Button></Theirs></Section>;
}

/** Says plainly why a check is not open: the bank is short, or practice and a night's rest come first. */
function Shortage({ s }: { s: LessonState }) {
  const { today } = useStudent();
  if (s.shortage !== 'none') return <Notice><p>{t(`short_${s.shortage}`)}</p></Notice>;
  if (s.checkOpen) return null;
  return <Notice>{s.checkOpensOn && s.checkOpensOn > today ? t('checkOpens', { day: fmtDay(s.checkOpensOn) }) : t('checkPractiseFirst')}</Notice>;
}
export function Evidence({ s }: { s: LessonState }) {
  const rows: [string, string][] = [[t('evLevel'), t(`ev_${s.level}`)],
    [t('evPractice'), s.practice.attempted ? t('nOf', { n: s.practice.correct, of: s.practice.attempted }) : t('noneYet')], [t('evIndependent'), s.independent.total ? t('nOf', { n: s.independent.correct, of: s.independent.total }) : t('noneYet')],
    [t('evRetention'), s.retention.total ? t('nOf', { n: s.retention.correct, of: s.retention.total }) : t('noneYet')], [t('evDiagnostic'), s.diagnostic.total ? t('nOf', { n: s.diagnostic.correct, of: s.diagnostic.total }) : t('noneYet')],
    [t('nextReview'), s.nextReview ? fmtDay(s.nextReview) : t('notScheduled')],
  ];
  return <dl className="evidence">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
}
function Summary({ lesson, s }: { lesson: Lesson; s: LessonState }) {
  const { content, plan, mentors } = useStudent();
  const next = content.dependents.get(lesson.id)!.map((d) => content.lesson.get(d)!), task = plan.tasks.find((x) => !x.done && x.lessonId !== lesson.id);
  return <><Section title={t('summary')}><p className="summary-status"><StatusBadge status={s.status} /> {tx(`statusMeans_${s.base}`)}</p>{!s.proficientDay && <Shortage s={s} />}<Evidence s={s} /></Section>
    {next.length > 0 && <Section title={t('nowUnlocks')}><ul className="cards">{next.map((l) => <li key={l.id}><Link className="card-link" to={`/lesson/${l.id}`}><strong>{l.title}</strong><span className="muted">{t('gradeN', { n: l.grade })}</span></Link></li>)}</ul></Section>}
    <div className="step-next"><ButtonLink variant="primary" to={task ? taskPath(task) : '/'}>{task ? t('nextTask') : t('today')}</ButtonLink><ButtonLink to={`/map?view=links&lesson=${lesson.id}`} icon="map">{t('showOnMap')}</ButtonLink>{mentors.length > 0 && <HelpButton lessonId={lesson.id} />}</div></>;
}
export function taskPath(x: { kind: string; lessonId: string | null; assignmentId: string | null }): string {
  switch (x.kind) {
    case 'review': case 'refresh': return `/review/${x.lessonId}`;
    case 'assignment': return `/assignment/${x.assignmentId}`;
    case 'practice': return `/lesson/${x.lessonId}/3`;
    case 'check': return `/lesson/${x.lessonId}/4`;
    default: return `/lesson/${x.lessonId}`;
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
