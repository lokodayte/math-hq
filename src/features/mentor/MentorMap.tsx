import { useState } from 'react';
import { Button, Dialog, PageHead, StatusBadge, type NodeStatus } from '../../components/ui.tsx';
import { groupWeaknesses, isAssisted, isGraded, ratio } from '../../domain/analytics.ts';
import { weakPrerequisites } from '../../domain/mastery.ts';
import type { Attempt } from '../../domain/types.ts';
import { fmtDay, fmtDateTime, fmtDuration, t, tx } from '../../i18n/index.ts';
import { KnowledgeMap } from '../map/KnowledgeMap.tsx';
import { useMentor } from './context.tsx';
import { AttemptDetail, RatioText, useAssign } from './shared.tsx';

const STATUSES: NodeStatus[] = ['notAssessed', 'notStarted', 'learning', 'needsPractice', 'practiced', 'proficient', 'mastered', 'reviewDue', 'weakPrerequisite', 'assigned', 'insufficientContent'];
export function MentorMapPage() {
  const { content, data, progress, focus, status } = useMentor(), assign = useAssign(), [open, setOpen] = useState<Attempt | null>(null);
  return <><PageHead title={t('m.map')} lead={t('m.mapLead')} />
    <KnowledgeMap content={content} statusOf={status} statuses={STATUSES} current={focus} locateLabel={t('m.locate')} storageKey="math-hq-mentor-map" panel={(l, select) => {
      const s = progress.states.get(l.id)!, list = progress.attempts.filter((a) => a.lessonId === l.id), graded = list.filter(isGraded), solo = graded.filter((a) => !isAssisted(a)), helped = graded.filter(isAssisted), right = (x: Attempt[]) => ratio(x.filter((a) => a.correctness === 'correct').length, x.length);
      const weak = weakPrerequisites(content, progress.states, l.id), problems = groupWeaknesses(content, data, progress).filter((w) => w.lessonId === l.id), given = data.assignments.filter((a) => a.status === 'active' && a.lessonIds.includes(l.id));
      const link = (id: string) => <li key={id}><button type="button" className="link" onClick={() => select(id)}>{content.lesson.get(id)!.title}</button><StatusBadge status={status(id)} /></li>, row = (k: string, v: React.ReactNode) => <div><dt>{k}</dt><dd>{v}</dd></div>;
      return <><p className="muted">{t('gradeN', { n: l.grade })} · {tx(`branch_${l.branch}`)}</p><h2>{l.title}</h2><StatusBadge status={status(l.id)} />{l.id === focus && <p>{t('m.currentTopic')}</p>}
        <div className="panel-actions"><Button small variant="primary" onClick={() => assign({ type: s.opened ? 'practice' : 'learn', lessonIds: [l.id] })}>{t('m.assignSkill')}</Button>{l.prerequisites.length > 0 && <Button small onClick={() => assign({ type: 'review', lessonIds: weak.length ? weak : l.prerequisites })}>{t('m.revisePrereq')}</Button>}<Button small onClick={() => assign({ type: 'assessment', lessonIds: [l.id] })}>{t('m.makeTest')}</Button></div>
        <dl className="evidence">{row(t('m.solo'), <RatioText r={right(solo)} />)}{row(t('m.helped'), <RatioText r={right(helped)} />)}{row(t('evIndependent'), t('nOf', { n: s.independent.correct, of: s.independent.total }))}{row(t('evRetention'), t('nOf', { n: s.retention.correct, of: s.retention.total }))}{row(t('m.hintsUsed'), t('nOf', { n: list.filter((a) => a.hintsUsed || a.solutionShown).length, of: list.length }))}{row(t('m.timeOnTopic'), fmtDuration(list.reduce((n, a) => n + a.activeMs, 0)))}{row(t('m.lastPractice'), s.lastPracticed ? fmtDay(s.lastPracticed) : '—')}{row(t('nextReview'), s.nextReview ? fmtDay(s.nextReview) : t('notScheduled'))}{row(t('m.unseenLeft'), t('m.unseenCounts', { practice: s.unseen.practice, mastery: s.unseen.mastery, review: s.unseen.review }))}</dl>
        {s.insufficient && <p className="small muted">{t('m.insufficientNote')}</p>}
        {problems.length > 0 && <><h3>{t('m.mistakes')}</h3><ul className="plain">{problems.map((w) => <li key={w.category}>{tx(`cat_${w.category}`)} · {w.mistakes.length} <span className="conf">({tx(`conf_${w.confidence}`)})</span></li>)}</ul></>}
        {given.length > 0 && <><h3>{t('m.openAssignments')}</h3><ul className="plain">{given.map((a) => <li key={a.id}>{tx(`atype_${a.type}`)}{a.dueOn && ` · ${t('dueOn', { day: fmtDay(a.dueOn) })}`}</li>)}</ul></>}
        <h3>{t('prerequisites')}</h3>{l.prerequisites.length ? <ul className="panel-list">{l.prerequisites.map(link)}</ul> : <p className="muted">{t('noPrereq')}</p>}<h3>{t('unlocksShort')}</h3>{content.dependents.get(l.id)!.length ? <ul className="panel-list">{content.dependents.get(l.id)!.map(link)}</ul> : <p className="muted">{t('unlocksNothing')}</p>}
        {list.length > 0 && <><h3>{t('m.recentAnswers')}</h3><ul className="plain">{list.slice(-6).reverse().map((a) => <li key={a.id}><button type="button" className="link" onClick={() => setOpen(a)}>{t(`corr_${a.correctness}`)} · {fmtDateTime(a.at)}</button></li>)}</ul></>}</>;
    }} /><Dialog open={!!open} title={t('m.answerDetails')} onClose={() => setOpen(null)}>{open && <AttemptDetail a={open} />}</Dialog></>;
}
