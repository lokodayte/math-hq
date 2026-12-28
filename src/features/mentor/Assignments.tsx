import { useState } from 'react';
import { useLocation } from 'react-router';
import { Button, Confirm, Dialog, Empty, Field, Meter, PageHead, Tabs } from '../../components/ui.tsx';
import type { Assignment } from '../../domain/types.ts';
import { fmtDateTime, fmtDay, fmtMinutes, t, tx } from '../../i18n/index.ts';
import { AnswerList } from '../../components/Runner.tsx';
import { Builder } from './Builder.tsx';
import { useMentor } from './context.tsx';
import type { BuilderPreset } from './shared.tsx';

export const usePreset = () => (useLocation().state as { preset?: BuilderPreset } | null)?.preset;
export function AssignmentList({ items }: { items: Assignment[] }) {
  const { content, data, today, me, saveAssignment } = useMentor(), [edit, setEdit] = useState<Assignment | null>(null), [cancel, setCancel] = useState<Assignment | null>(null), [answers, setAnswers] = useState<Assignment | null>(null), [feedback, setFeedback] = useState<Assignment | null>(null), [text, setText] = useState(''), [error, setError] = useState('');
  const save = (a: Assignment) => saveAssignment(a).then(() => setError(''), () => setError(t('m.failed')));
  return <>{error && <p role="alert" className="field-error">{error}</p>}<ul>{items.map((a) => { const p = data.assignmentProgress.find((x) => x.assignmentId === a.id), done = !!p?.completedAt, late = !done && a.status === 'active' && !!a.dueOn && a.dueOn < today, given = data.attempts.filter((x) => x.contextId === a.id);
    return <li key={a.id} className="card"><div className="card-top"><strong>{tx(`atype_${a.type}`)}</strong><span className="muted">{a.status === 'cancelled' ? t('m.cancelled') : done ? t('m.completedAt', { at: fmtDateTime(p.completedAt!) }) : late ? t('m.late') : p ? t('m.inProgress') : t('m.notOpened')}</span></div>{a.mentorId !== me.userId && <p className="muted small">{t('m.otherMentor')}</p>}
      <p>{a.lessonIds.map((id) => content.lesson.get(id)?.title ?? id).join(', ')}</p><p className="muted small">{t(`priority_${a.priority}`)} · {fmtMinutes(a.estimatedMinutes)}{a.dueOn && ` · ${t('dueOn', { day: fmtDay(a.dueOn) })}`} · {t('m.createdOn', { at: fmtDateTime(a.createdAt) })}</p>{a.instructions && <p className="small">{a.instructions}</p>}
      {p && <Meter value={p.completed} max={p.total} label={t('nOf', { n: p.completed, of: p.total })} tone={done ? 'good' : 'accent'} />}{given.length > 0 && <p>{t('m.scoreSoFar', { n: given.filter((x) => x.correctness === 'correct').length, of: given.length })}</p>}{a.feedback && <p className="mentor-note">{a.feedback}</p>}
      <div className="runner-actions">{given.length > 0 && <Button small onClick={() => setAnswers(a)}>{t('m.seeAnswers')}</Button>}{a.status === 'active' && a.mentorId === me.userId && <Button small onClick={() => { setText(a.feedback); setFeedback(a); }}>{t('m.giveFeedback')}</Button>}{a.status === 'active' && !done && a.mentorId === me.userId && <><Button small variant="quiet" onClick={() => setEdit(a)}>{t('m.edit')}</Button><Button small variant="quiet" onClick={() => setCancel(a)}>{t('m.cancelAssignment')}</Button></>}</div></li>; })}</ul>
    {edit && <Builder key={edit.id} open edit={edit} assessment={edit.type === 'assessment'} onClose={() => setEdit(null)} />}
    <Confirm open={!!cancel} title={t('m.cancelAssignment')} body={t('m.cancelBody')} confirm={t('m.cancelAssignment')} onClose={() => setCancel(null)} onConfirm={() => { void save({ ...cancel!, status: 'cancelled' }); setCancel(null); }} />
    <Dialog open={!!feedback} title={t('m.giveFeedback')} onClose={() => setFeedback(null)} actions={<Button variant="primary" onClick={() => { void save({ ...feedback!, feedback: text.trim() }); setFeedback(null); }}>{t('m.saveChanges')}</Button>}><Field label={t('mentorFeedback')}>{(p) => <textarea {...p} rows={4} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} />}</Field></Dialog>
    <Dialog open={!!answers} wide title={t('answersReview')} onClose={() => setAnswers(null)}>{answers && <AnswerList content={content} answerLabel={t('m.studentAnswer')} attempts={data.attempts.filter((x) => x.contextId === answers.id)} grades={data.grades} showLesson />}</Dialog></>;
}
export function AssignmentsPage() {
  const { data } = useMentor(), preset = usePreset(), [open, setOpen] = useState(!!preset), [tab, setTab] = useState<'active' | 'done' | 'cancelled'>('active'), done = new Set(data.assignmentProgress.filter((p) => p.completedAt).map((p) => p.assignmentId));
  const all = [...data.assignments].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)), list = all.filter((a) => (tab === 'cancelled' ? a.status === 'cancelled' : a.status === 'active' && done.has(a.id) === (tab === 'done')));
  return <><PageHead title={t('m.assignments')} lead={t('m.assignmentsLead')}><Button variant="primary" icon="plus" onClick={() => setOpen(true)}>{t('m.newAssignment')}</Button></PageHead>
    <Tabs label={t('show')} value={tab} onChange={setTab} tabs={[{ id: 'active', label: t('m.tabActive') }, { id: 'done', label: t('m.tabDone') }, { id: 'cancelled', label: t('m.tabCancelled') }]} /><div style={{ marginTop: '1rem' }}>{list.length ? <AssignmentList items={list} /> : <Empty>{t('m.noAssignments')}</Empty>}</div>{open && <Builder open preset={preset} onClose={() => setOpen(false)} />}</>;
}
