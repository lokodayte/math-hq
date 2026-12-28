import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { rpc } from '../../cloud/client.ts';
import { MathText } from '../../components/MathText.tsx';
import { Icon } from '../../components/Icon.tsx';
import { Button, Notice } from '../../components/ui.tsx';
import { MIN_SAMPLE, type Intervention, type MistakeView, type Ratio } from '../../domain/analytics.ts';
import type { Achievement } from '../../domain/achievements.ts';
import { BadgeArt } from '../../art/scenes.tsx';
import type { Attempt, AssignmentType } from '../../domain/types.ts';
import { fmtDateTime, fmtDay, fmtDuration, fmtPercent, t, tx } from '../../i18n/index.ts';
import { useMentor } from './context.tsx';

/** A share is always shown with its counts, and never as a percentage when it rests on a handful of answers. */
export function RatioText({ r }: { r: Ratio }) { return r.of === 0 ? <>—</> : r.of < MIN_SAMPLE ? <>{t('nOf', { n: r.n, of: r.of })} <small className="muted">{t('m.fewData')}</small></> : <>{fmtPercent(r.value!)} <small className="muted">{t('nOf', { n: r.n, of: r.of })}</small></>; }
export const ratioText = (r: Ratio) => (r.of === 0 ? '—' : r.of < MIN_SAMPLE ? t('nOf', { n: r.n, of: r.of }) : `${fmtPercent(r.value!)} (${t('nOf', { n: r.n, of: r.of })})`);
export function LessonLink({ id }: { id: string }) { const { content, base } = useMentor(); return <Link to={`${base}/map?lesson=${id}`}>{content.lesson.get(id)?.title ?? id}</Link>; }

export interface BuilderPreset { type: AssignmentType; lessonIds: string[]; previousMistakes?: boolean }
/** Opens the assignment form already filled in; the mentor still reviews and sends it. */
export function useAssign() { const go = useNavigate(), { base } = useMentor(); return (preset: BuilderPreset) => void go(`${base}/${preset.type === 'assessment' ? 'assessments' : 'assignments'}`, { state: { preset } }); }
export function InterventionCard({ i }: { i: Intervention }) {
  const { content, base } = useMentor(), assign = useAssign(), go = useNavigate(), ids = i.lessonId ? [i.lessonId] : [];
  const act = { 'assign-review': () => assign({ type: i.kind === 'repeated-failures' || i.kind === 'hint-dependence' ? 'practice' : 'review', lessonIds: ids }), 'assign-prerequisite': () => assign({ type: 'learn', lessonIds: i.prerequisites.length ? i.prerequisites : ids }), assess: () => assign({ type: 'assessment', lessonIds: ids }), encourage: () => void go(`${base}/messages`, { state: { kind: 'encouragement', lessonId: i.lessonId } }), 'adjust-plan': () => void go(`${base}/planner`), reply: () => void go(`${base}/messages`) };
  return <li><p><strong>{tx(`iv_${i.kind}`)}</strong>{i.lessonId && <> — <LessonLink id={i.lessonId} /></>}</p><p className="small">{tx(`ivWhy_${i.kind}`, i.evidence)}</p>{i.prerequisites.length > 0 && <p className="small">{t('m.weakBase')} {i.prerequisites.map((p) => content.lesson.get(p)!.title).join(', ')}</p>}
    <div className="runner-actions">{i.actions.map((a, k) => <Button key={a} small variant={k ? 'quiet' : 'secondary'} onClick={act[a]}>{t(`act_${a}`)}</Button>)}</div></li>;
}
/** What to do about a kind of mistake, and why; these are fixed teaching suggestions, not statements about the learner. */
export const WhyHelps = ({ category }: { category: string }) => <p className="why-helps"><strong>{t('m.whyHelps')}</strong> {tx(`m.help_${category}`)}</p>;
export function AchievementRows({ items, praise = true }: { items: Achievement[]; praise?: boolean }) {
  const { content, base } = useMentor(), go = useNavigate();
  return <ul className="won">{items.map((a) => <li key={a.id}><BadgeArt name={a.kind} size={54} /><div><strong>{t(`ach_${a.kind}`)}</strong><span className="muted">{a.lessonId ? content.lesson.get(a.lessonId)?.title : t(`ach_${a.kind}_how`)} · {fmtDay(a.day)}</span>{praise && <button type="button" className="link small no-print" onClick={() => void go(`${base}/messages`, { state: { kind: 'encouragement', lessonId: a.lessonId ?? undefined } })}>{t('m.praise')}</button>}</div></li>)}</ul>;
}
export function AttemptDetail({ a, view }: { a: Attempt; view?: MistakeView }) {
  const { data } = useMentor(), g = data.grades.filter((x) => x.attemptId === a.id).at(-1), earlier = data.attempts.find((x) => x.questionId === a.questionId && x.at < a.at && x.solutionShown);
  return <div className="attempt"><p className="question math-line"><MathText>{a.snapshot.question}</MathText></p>
    <dl className="evidence"><div><dt>{t('m.studentAnswer')}</dt><dd>{a.answer ? <MathText>{a.answer}</MathText> : a.detail === 'dont-know' ? t('didNotKnow') : '—'}</dd></div><div><dt>{t('m.expected')}</dt><dd><MathText>{a.expected}</MathText></dd></div><div><dt>{t('result')}</dt><dd>{t(`corr_${a.correctness}`)}</dd></div><div><dt>{t('m.conditions')}</dt><dd>{t('m.attemptN', { n: a.attemptNumber })}{a.hintsUsed > 0 && ` · ${t('m.withHint')}`}{a.solutionShown && ` · ${t('m.withSolution')}`}</dd></div><div><dt>{t('m.hintsN')}</dt><dd>{a.hintsUsed}</dd></div><div><dt>{t('m.seenBefore')}</dt><dd>{earlier ? t('m.seenYes', { day: fmtDay(earlier.day) }) : t('m.no')}</dd></div><div><dt>{t('m.timeSpent')}</dt><dd>{fmtDuration(a.activeMs)}</dd></div><div><dt>{t('m.when')}</dt><dd>{fmtDateTime(a.at)}</dd></div><div><dt>{t('m.version')}</dt><dd>{a.questionId} · {a.questionVersion}</dd></div></dl>
    {a.reasoning && <Notice><strong>{t('m.reasoning')}</strong><p>{a.reasoning}</p></Notice>}{a.detail && a.detail !== 'dont-know' && <p className="small">{tx(`check_${a.detail}`)}</p>}
    {view && <p className="mistake-why"><Icon name="hint" size={16} />{tx(`pattern_${view.pattern}`)}</p>}{view && <WhyHelps category={view.category} />}
    <details><summary>{t('solution')}</summary><p className="math-line"><MathText>{a.snapshot.solution}</MathText></p></details>{g && <p className="mentor-note">{t(`grade_${g.verdict}`)}{g.comment && `${t('colon')}${g.comment}`}</p>}</div>;
}
/** Records a decision beside an open-ended answer. The learner's stored answer itself never changes. */
export function GradeForm({ a }: { a: Attempt }) {
  const { store, data } = useMentor(), g = data.grades.filter((x) => x.attemptId === a.id).at(-1), [verdict, setVerdict] = useState(g?.verdict ?? 'correct'), [comment, setComment] = useState(g?.comment ?? ''), [note, setNote] = useState('');
  return <div className="inline-form"><div className="field"><label htmlFor={`g-${a.id}`}>{t('m.verdict')}</label><select id={`g-${a.id}`} value={verdict} onChange={(e) => setVerdict(e.target.value as typeof verdict)}>{(['correct', 'partial', 'incorrect'] as const).map((v) => <option key={v} value={v}>{t(`verdict_${v}`)}</option>)}</select></div><div className="field"><label htmlFor={`c-${a.id}`}>{t('m.comment')}</label><input id={`c-${a.id}`} maxLength={2000} value={comment} onChange={(e) => setComment(e.target.value)} /></div><Button variant="primary" onClick={() => void rpcGrade(store.studentId, a.id, verdict, comment).then(() => { setNote(t('saved')); return store.refresh(); }, () => setNote(t('m.failed')))}>{t('m.saveGrade')}</Button><p role="status" className="small">{note}</p></div>;
}
const rpcGrade = (student: string, attempt: string, verdict: string, comment: string) => rpc('grade_attempt', { p_student: student, p_attempt: attempt, p_verdict: verdict, p_comment: comment });
