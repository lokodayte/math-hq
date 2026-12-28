import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Theirs, useStudent } from '../app/student.tsx';
import type { Content } from '../data/content.ts';
import { assistSteps, partialSolution, relatedExample, type AssistStep } from '../domain/assist.ts';
import { checkAnswer } from '../domain/checker.ts';
import type { Drawing } from '../domain/drawing.ts';
import { answerFormat } from '../domain/format.ts';
import { liveRun } from '../domain/live.ts';
import { classify, questionParams } from '../domain/misconceptions.ts';
import { parseNumber, toDecimal } from '../domain/rational.ts';
import { freshEquivalent } from '../domain/selection.ts';
import type { AssessmentResult, Attempt, AttemptContext, ManualGrade, Question } from '../domain/types.ts';
import { t, tx } from '../i18n/index.ts';
import { AnswerInput } from './AnswerInput.tsx';
import { HelpButton } from './Help.tsx';
import { Icon } from './Icon.tsx';
import { MathText } from './MathText.tsx';
import { Scratchpad } from './Scratchpad.tsx';
import { Button, Meter } from './ui.tsx';

/** Everything needed to continue at the exact question, with the typed draft, after a refresh. */
export interface Run {
  id: string; questionIds: string[]; index: number; draft: string; reasoning: string; tries: number; hints: number; shown: boolean;
  outcome: null | { verdict: 'correct' | 'incorrect' | 'compare' | 'self'; detail: string | null }; message: string | null;
  done: { questionId: string; attemptId: string }[]; startedAt: string; finished: boolean;
}
const newRun = (ids: string[], id = crypto.randomUUID() as string): Run => ({ id, questionIds: ids, index: 0, draft: '', reasoning: '', tries: 1, hints: 0, shown: false, outcome: null, message: null, done: [], startedAt: new Date().toISOString(), finished: false });

/** A saved run is device-only state; the answers inside it are already stored as attempts. */
export function useRun(key: string, create: () => string[], fixedId?: string): { run: Run | null; save: (r: Run) => void; restart: () => void; live: boolean } {
  const { store, content } = useStudent();
  const [state, setState] = useState<{ key: string; run: Run } | null>(null);
  const make = useRef(create);
  make.current = create;
  useEffect(() => {
    let on = true;
    void store.getLocal<Run>(`run:${key}`).then((saved) => {
      if (!on) return;
      const ok = saved && saved.questionIds.length > 0 && saved.questionIds.every((id) => content.question.has(id) && (!content.quarantined.has(id) || saved.done.some((d) => d.questionId === id)));
      setState({ key, run: ok ? saved : newRun(make.current(), fixedId) });
    });
    return () => { on = false; };
  }, [key, store, content, fixedId]);
  const save = useCallback((run: Run) => { setState({ key, run }); void store.setLocal(`run:${key}`, run); }, [key, store]);
  const restart = useCallback(() => { void store.setLocal(`run:${key}`, undefined); setState({ key, run: newRun(make.current(), fixedId) }); }, [key, store, fixedId]);
  const run = state?.key === key ? state.run : null;
  // Linked mentors see the exercise that is on screen, without the text still being typed.
  useEffect(() => { if (run) store.setLive({ run: liveRun(key, run) }); }, [store, key, run]);
  useEffect(() => () => store.setLive({ run: null }), [store, key]);
  if (store.viewOnly) {
    const l = store.getLive()?.run, live = l?.key === key && l.questionIds.every((id) => content.question.has(id)) && (l.finished || !!l.questionIds[l.index]) ? l : null;
    return { run: live ? { ...live, draft: live.answer, reasoning: '', message: null } : run, save, restart, live: !!live };
  }
  return { run, save, restart, live: false };
}

/** The supplied key is shown unchanged; where it is a fraction with a finite decimal value, that value is added beside it. */
export function Expected({ children }: { children: string }) {
  const n = /^[−-]?\d+\/\d+$/.test(children.trim()) ? parseNumber(children) : null, dec = n ? toDecimal(n.value) : null;
  return <><MathText>{children}</MathText>{dec && <span className="muted"> = {dec}</span>}</>;
}
export function Solution({ question }: { question: Pick<Question, 'solution' | 'answer'> }) {
  return <div className="solution"><h4>{t('solution')}</h4><p className="math-line"><MathText>{question.solution}</MathText></p><p className="solution-answer"><span>{t('answer')}</span> <strong><Expected>{question.answer}</Expected></strong></p></div>;
}

export interface RunnerProps {
  run: Run; save: (r: Run) => void; context: AttemptContext;
  /** `guided` gives feedback after each answer; `silent` keeps results until the end, as an independent check requires. */
  mode: 'guided' | 'silent'; requireReasoning?: boolean; label: string; assignmentId?: string;
  onAnswered?: (a: Attempt, run: Run) => void; onFinish: (run: Run, attempts: Attempt[]) => void; next?: (run: Run) => string | null; planned?: number;
}
export function Runner({ run, save, context, mode, requireReasoning, label, assignmentId, onAnswered, onFinish, next, planned }: RunnerProps) {
  const { content, store, tracker, data, progress } = useStudent();
  const q = content.question.get(run.questionIds[run.index]!)!;
  const clock = useRef(0), box = useRef<HTMLDivElement>(null), feedback = useRef<HTMLDivElement>(null);
  const [showWork, setShowWork] = useState(!!requireReasoning || !!run.reasoning);
  const [pad, setPad] = useState(false), [drawing, setDrawing] = useState<Drawing | null>(null), steps = useMemo(() => assistSteps(content, q), [content, q]);
  useEffect(() => { void store.getLocal<boolean>('padOpen').then((v) => setPad(!!v)); }, [store]);
  const info = { lessonId: q.lessonId, questionId: q.id };

  useEffect(() => {
    clock.current = tracker.clock();
    if (run.outcome || run.draft || run.tries > 1) return;
    void store.event('exercise-presented', { lessonId: q.lessonId, questionId: q.id, data: { contextId: run.id } });
    // Presented once per question: later changes inside the same question must not repeat the record.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.id, run.id]);

  const record = (correctness: Attempt['correctness'], detail: string | null, selfVerdict: Attempt['selfVerdict'] = null, answer = run.draft.trim()): Attempt => {
    const base = { lessonId: q.lessonId, correctness, answer, expected: q.answer, detail, snapshot: { question: q.question, answer: q.answer, solution: q.solution, hint: q.hint, difficulty: q.difficulty, answerMode: q.answerMode } };
    const now = tracker.clock(), activeMs = Math.round(now - clock.current);
    clock.current = now;
    return store.attempt({
      ...base, questionId: q.id, pool: q.pool, context, contextId: run.id, selfVerdict, reasoning: run.reasoning.trim() || null, attemptNumber: run.tries, hintsUsed: run.hints, solutionShown: run.shown, activeMs,
      questionVersion: q.version ?? content.manifest.version, params: questionParams(q.lessonId, q.question), tags: detail === 'dont-know' ? [] : classify(base).filter((f) => f.pattern !== 'no-known-pattern').map((f) => `${f.category}:${f.pattern}`).slice(0, 5),
    });
  };
  const doneWith = (r: Run, a: Attempt): Run => ({ ...r, done: [...r.done.filter((d) => d.questionId !== q.id), { questionId: q.id, attemptId: a.id }] });
  const advance = (r: Run) => {
    const ids = r.index + 1 < r.questionIds.length || !next ? r.questionIds : [...r.questionIds, ...[next(r)].filter((x): x is string => !!x)];
    if (r.index + 1 >= ids.length) {
      const finished = { ...r, finished: true, outcome: null, message: null };
      save(finished);
      const by = new Map(store.getData().attempts.map((a) => [a.id, a]));
      onFinish(finished, finished.done.map((d) => by.get(d.attemptId)).filter((a): a is Attempt => !!a));
      return;
    }
    save({ ...r, questionIds: ids, index: r.index + 1, draft: '', reasoning: '', tries: 1, hints: 0, shown: false, outcome: null, message: null });
    box.current?.focus({ preventScroll: true });
    box.current?.scrollIntoView({ block: 'nearest' });
  };
  const submit = () => {
    if (run.outcome) return;
    const result = checkAnswer(q, run.draft);
    if (result.verdict === 'invalid') { save({ ...run, message: result.detail }); return; }
    if (requireReasoning && !run.reasoning.trim()) { save({ ...run, message: 'reasoning' }); return; }
    if (mode === 'silent') { const a = record(result.verdict, result.detail), r = doneWith({ ...run, message: null }, a); onAnswered?.(a, r); advance(r); return; }
    if (result.verdict === 'unverified') { save({ ...run, message: null, outcome: { verdict: 'compare', detail: result.detail } }); return; }
    const a = record(result.verdict, result.detail), r = doneWith({ ...run, message: null, outcome: { verdict: result.verdict, detail: result.detail } }, a);
    save(r); onAnswered?.(a, r);
  };
  const dontKnow = () => { const a = record('incorrect', 'dont-know', null, ''), r = doneWith(run, a); onAnswered?.(a, r); advance(r); };
  const selfReview = (v: 'understood' | 'not-yet') => { const a = record('self-reviewed', run.outcome?.detail ?? null, v), r = doneWith({ ...run, outcome: { verdict: 'self', detail: v } }, a); save(r); onAnswered?.(a, r); };
  const hint = () => { if (run.hints >= steps.length) return; void store.event('hint-requested', { ...info, data: { contextId: run.id, step: steps[run.hints] } }); save({ ...run, hints: run.hints + 1 }); };
  const show = () => { if (!run.shown) void store.event('solution-viewed', { ...info, data: { contextId: run.id } }); save({ ...run, shown: true }); };
  const retry = () => { void store.event('exercise-retried', info); save({ ...run, outcome: null, message: null, tries: run.tries + 1, draft: '' }); box.current?.querySelector('input')?.focus(); };
  const helped = !!data.attempts.find((a) => a.id === run.done.find((d) => d.questionId === q.id)?.attemptId)?.solutionShown;
  // After a full solution, the same topic with other numbers shows what was understood.
  const exclude = useMemo(() => new Set(run.questionIds), [run.questionIds]), similar = mode === 'guided' && context === 'practice' && run.shown && run.outcome && (run.outcome.verdict !== 'correct' || helped) ? freshEquivalent(content, progress.evidence, q, exclude) : null;
  const another = () => { if (similar) advance({ ...run, questionIds: [...run.questionIds.slice(0, run.index + 1), similar.id, ...run.questionIds.slice(run.index + 1)] }); };
  const skip = () => { void store.event('exercise-skipped', info); advance(run); };

  useEffect(() => { if (run.outcome) feedback.current?.focus({ preventScroll: true }); }, [run.outcome]);
  const total = planned ?? run.questionIds.length, o = run.outcome, last = run.index + 1 >= run.questionIds.length && !next;
  const attempt = o && data.attempts.find((a) => a.id === run.done.find((d) => d.questionId === q.id)?.attemptId);
  const guided = mode === 'guided', nextStep = steps[run.hints], mayShow = guided && !run.shown && (run.hints > 0 || run.tries > 1 || o?.verdict === 'incorrect' || !steps.length), example = steps.includes('example') ? relatedExample(content, q) : null;
  const opened = (k: AssistStep) => run.hints > steps.indexOf(k) && steps.includes(k);
  return <Theirs><div className={`workspace ${pad ? 'with-pad' : ''} ${guided ? 'with-help' : ''}`}><div className="runner" ref={box} tabIndex={-1} role="group" aria-label={label}>
    {store.viewOnly && store.getLive()?.run?.id !== run.id && <p className="muted small">{t('viewSample')}</p>}
    <div className="runner-top"><span>{t('questionOf', { n: run.index + 1, total })}</span><span className="muted">{t(`diff_${q.difficulty}`)}</span><button type="button" className="pad-toggle" aria-pressed={pad} onClick={() => { setPad(!pad); void store.setLocal('padOpen', !pad); }}><Icon name="pad-pen" size={18} />{t(pad ? 'padHide' : 'padOpen')}</button></div>
    <Meter value={run.index} max={total} label={t('questionOf', { n: run.index + 1, total })} />
    <p className="question math-line"><MathText>{q.question}</MathText></p>
    <AnswerInput value={run.draft} disabled={!!o} invalid={!!run.message} describedBy="answer-note" onChange={(draft) => save({ ...run, draft, message: null })} onSubmit={submit} />
    <p id="answer-note" className="answer-note" role="status">{run.message && (run.message === 'reasoning' ? t('reasoningNeeded') : tx(`check_${run.message}`))}</p>
    {!o && <details className="format-help"><summary>{t('formatHow')}</summary><p>{t(`format_${answerFormat(q)}`)}</p></details>}
    {showWork ? <div className="field"><label htmlFor="reasoning">{requireReasoning ? t('reasoningRequired') : t('reasoning')}</label><textarea id="reasoning" rows={3} maxLength={4000} value={run.reasoning} disabled={!!o} onChange={(e) => save({ ...run, reasoning: e.target.value, message: null })} /></div>
      : !o && <button type="button" className="link" onClick={() => setShowWork(true)}>{t('addReasoning')}</button>}
    {!o && <div className="runner-actions">
      <Button variant="primary" className="btn-big" onClick={submit}>{guided ? t('check') : t('saveAnswer')}</Button>
      {guided ? <Button variant="quiet" onClick={skip}>{t('skip')}</Button> : <Button onClick={dontKnow}>{t('dontKnow')}</Button>}
    </div>}
    {!guided && <p className="muted small">{t('silentNote')}</p>}
    {o && <div ref={feedback} tabIndex={-1} className={`feedback fb-${o.verdict === 'correct' || (o.verdict === 'self' && o.detail === 'understood') ? 'good' : o.verdict === 'compare' ? 'info' : 'again'}`} role="status">
      {o.verdict === 'correct' && <p className="fb-title"><Icon name="check" />{t('correct')}</p>}
      {o.verdict === 'incorrect' && <><p className="fb-title"><Icon name="review" />{t('incorrect')}</p>{o.detail && <p>{tx(`check_${o.detail}`)}</p>}<p>{t(run.shown || run.tries > 2 ? 'lookTogether' : run.tries > 1 ? 'thinkKnown' : 'tryOnce')}</p></>}
      {o.verdict === 'compare' && <><p>{t('unknownAnswer')}</p><Solution question={q} /><p>{t('compareQuestion')}</p><div className="runner-actions"><Button variant="primary" onClick={() => selfReview('understood')}>{t('selfYes')}</Button><Button onClick={() => selfReview('not-yet')}>{t('selfNo')}</Button></div></>}
      {o.verdict === 'self' && <p>{t(o.detail === 'understood' ? 'selfSavedYes' : 'selfSavedNo')}</p>}
      {o.verdict === 'correct' && attempt && (attempt.solutionShown ? <p className="small">{t('assistedNote')}</p> : attempt.hintsUsed > 0 && <p className="small">{t('helpedNote')}</p>)}
      {run.shown && (o.verdict === 'incorrect' || helped) && context === 'practice' && <p className="small">{t(similar ? 'freshWhy' : 'freshNone')}</p>}
      {o.verdict !== 'compare' && <div className="runner-actions">
        {similar && <Button variant="primary" onClick={another}>{t('freshOne')}</Button>}
        {o.verdict === 'incorrect' && <Button variant={similar ? 'secondary' : 'primary'} onClick={retry}>{t('tryAgain')}</Button>}
        <Button variant={o.verdict === 'incorrect' || similar ? 'secondary' : 'primary'} onClick={() => advance(run)}>{last ? t('finish') : t('nextQuestion')}</Button>
      </div>}
    </div>}
    <HelpButton lessonId={q.lessonId} questionId={q.id} attemptId={attempt?.id ?? null} assignmentId={assignmentId ?? null} drawing={drawing} />
  </div>
  {guided && o?.verdict !== 'compare' && <aside className="ladder" aria-label={t('helpSteps')}><h3>{t('helpSteps')}</h3><p className="muted small">{t('helpStepsLead')}</p><ol>
    <li className="done"><strong>{t('as_try')}</strong></li>
    {steps.map((k) => <li key={k} className={opened(k) ? 'done' : ''}>{opened(k) ? <div className="hint-box"><h4>{t(`as_${k}`)}</h4>{k === 'hint' ? <p className="math-line"><MathText>{q.hint}</MathText></p> : k === 'partial' ? <p className="math-line"><MathText>{partialSolution(q) ?? ''}</MathText> …</p> : example && <><p className="math-line"><strong><MathText>{example.question}</MathText></strong></p><p className="math-line"><MathText>{example.solution}</MathText></p><p className="solution-answer"><span>{t('answer')}</span> <strong><Expected>{example.answer}</Expected></strong></p></>}</div>
      : k === nextStep && !run.shown && o?.verdict !== 'correct' ? <Button small icon="hint" onClick={hint}>{t(`as_${k}`)}</Button> : <span className="muted">{t(`as_${k}`)}</span>}</li>)}
    <li className={run.shown ? 'done' : ''}>{run.shown ? <Solution question={q} /> : mayShow || o?.verdict === 'correct' ? <Button small icon="eye" onClick={o?.verdict === 'correct' ? () => save({ ...run, shown: true }) : show}>{t('as_solution')}</Button> : <span className="muted">{t('as_solution')}</span>}</li></ol></aside>}
  {pad && <Scratchpad questionId={q.id} onChange={setDrawing} />}</div></Theirs>;
}

/** Counts are stated with their denominators; items without a certain verdict stay separate. */
export const tally = (attempts: Attempt[]) => ({
  correct: attempts.filter((a) => a.correctness === 'correct').length, incorrect: attempts.filter((a) => a.correctness === 'incorrect').length,
  pending: attempts.filter((a) => a.correctness === 'unverified' || a.correctness === 'self-reviewed').length,
});
export const toResult = (kind: AssessmentResult['kind'], run: Run, attempts: Attempt[], day: string): AssessmentResult => ({ id: crypto.randomUUID(), kind, contextId: run.id, at: new Date().toISOString(), day, attemptIds: attempts.map((a) => a.id), ...tally(attempts), lessonIds: [...new Set(attempts.map((a) => a.lessonId))] });

export function AnswerReview(p: { attempts: Attempt[]; showLesson?: boolean }) { const { content, data } = useStudent(); return <AnswerList {...p} content={content} grades={data.grades} answerLabel={t('yourAnswer')} />; }
/** Shared by the learner's own review and the mentor's view of the same answers. */
export function AnswerList({ attempts, showLesson, content, grades: list, answerLabel }: { attempts: Attempt[]; showLesson?: boolean; content: Content; grades: ManualGrade[]; answerLabel: string }) {
  const grades = new Map(list.map((g) => [g.attemptId, g]));
  return <ol className="answer-review">{attempts.map((a) => {
    const g = grades.get(a.id), good = a.correctness === 'correct' || g?.verdict === 'correct' || a.selfVerdict === 'understood', open = a.correctness === 'unverified' && !g;
    return <li key={a.id} className={open ? 'open' : good ? 'good' : 'again'}><details><summary>
      <Icon name={open ? 'clock' : good ? 'check' : 'review'} size={18} /><span className="math-line"><MathText>{a.snapshot.question}</MathText></span>
      <span className="tag">{open ? t('awaitingReview') : a.detail === 'dont-know' ? t('didNotKnow') : good ? t('wasCorrect') : t('wasIncorrect')}</span></summary>
      {showLesson && <p className="muted small">{content.lesson.get(a.lessonId)?.title}</p>}
      <p>{answerLabel}{t('colon')}<strong>{a.answer ? <MathText>{a.answer}</MathText> : '—'}</strong></p>
      {a.detail && a.detail !== 'dont-know' && <p className="small">{tx(`check_${a.detail}`)}</p>}
      {g && <p className="mentor-note"><Icon name="users" size={16} />{t(`grade_${g.verdict}`)}{g.comment && `${t('colon')}${g.comment}`}</p>}
      <Solution question={a.snapshot} /></details></li>;
  })}</ol>;
}
export function ResultCounts({ attempts, children }: { attempts: Attempt[]; children?: ReactNode }) {
  const c = tally(attempts);
  return <div className="result-counts"><p className="big-count"><strong>{c.correct}</strong><span>{t('correctOf', { total: attempts.length })}</span></p>{c.pending > 0 && <p>{t('pendingCount', { n: c.pending })}</p>}{children}</div>;
}
