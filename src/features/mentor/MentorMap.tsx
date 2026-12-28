import { useMemo, useState } from 'react';
import { MathText } from '../../components/MathText.tsx';
import { Button, Dialog, PageHead, StatusBadge } from '../../components/ui.tsx';
import { interventions, groupWeaknesses, isAssisted, isGraded, ratio } from '../../domain/analytics.ts';
import { addDays } from '../../domain/dates.ts';
import { journey, milestone, NODE_STATUSES, openAssignments } from '../../domain/expedition.ts';
import { weakPrerequisites } from '../../domain/mastery.ts';
import type { Attempt } from '../../domain/types.ts';
import { fmtDay, fmtDateTime, fmtDuration, t, tx } from '../../i18n/index.ts';
import { KnowledgeMap } from '../map/KnowledgeMap.tsx';
import { useMentor } from './context.tsx';
import { AttemptDetail, RatioText, useAssign } from './shared.tsx';

export function MentorMapPage() {
  const { content, data, progress, focus, status, today, rules } = useMentor(), assign = useAssign(), [open, setOpen] = useState<Attempt | null>(null);
  const plan = useMemo(() => ({ focus }), [focus]), stations = useMemo(() => journey(content, data, progress, plan, today), [content, data, progress, plan, today]), stone = useMemo(() => milestone(content, progress, focus), [content, progress, focus]);
  const layers = useMemo(() => {
    const weak = groupWeaknesses(content, data, progress), given = openAssignments(data), recent = new Set(progress.attempts.filter((a) => a.day >= addDays(today, -6)).map((a) => a.lessonId)), s = progress.states;
    const act = new Set(interventions(content, data, progress, today, rules).flatMap((x) => (x.lessonId ? [x.lessonId] : [])));
    return [{ id: 'act', label: t('m.layer_act'), match: (id: string) => act.has(id) }, { id: 'foundation', label: t('m.layer_foundation'), match: (id: string) => s.get(id)!.base !== 'notStarted' && weakPrerequisites(content, s, id).length > 0 }, { id: 'repeated', label: t('m.layer_repeated'), match: (id: string) => weak.some((w) => w.lessonId === id && w.mistakes.length > 1) }, { id: 'review', label: t('m.layer_review'), match: (id: string) => s.get(id)!.status === 'reviewDue' }, { id: 'solo', label: t('m.layer_solo'), match: (id: string) => s.get(id)!.independent.total > 0 }, { id: 'given', label: t('m.layer_given'), match: (id: string) => given.has(id) }, { id: 'recent', label: t('m.layer_recent'), match: (id: string) => recent.has(id) }];
  }, [content, data, progress, today, rules]);
  return <><PageHead title={t('m.map')} lead={t('m.mapLead')} />
    <KnowledgeMap content={content} statusOf={status} statuses={NODE_STATUSES} progress={progress} stations={stations} stone={stone} layers={layers} current={focus} locateLabel={t('m.locate')} storageKey="math-hq-mentor-map" panel={(l, select, inLinks) => {
      const s = progress.states.get(l.id)!, list = progress.attempts.filter((a) => a.lessonId === l.id), graded = list.filter(isGraded), solo = graded.filter((a) => !isAssisted(a)), helped = graded.filter(isAssisted), right = (x: Attempt[]) => ratio(x.filter((a) => a.correctness === 'correct').length, x.length);
      const weak = weakPrerequisites(content, progress.states, l.id), problems = groupWeaknesses(content, data, progress).filter((w) => w.lessonId === l.id), given = data.assignments.filter((a) => a.status === 'active' && a.lessonIds.includes(l.id));
      const events = data.events.filter((e) => e.lessonId === l.id), changes = events.filter((e) => e.type === 'mastery-changed').slice(-6).reverse(), reviews = events.filter((e) => e.type === 'review-completed').slice(-6).reverse();
      const link = (id: string) => <li key={id}><button type="button" className="link" onClick={() => select(id)}>{content.lesson.get(id)!.title}</button><StatusBadge status={status(id)} /></li>, row = (k: string, v: React.ReactNode) => <div><dt>{k}</dt><dd>{v}</dd></div>;
      return <><p className="muted">{t('gradeN', { n: l.grade })} · {tx(`branch_${l.branch}`)}</p><h2>{l.title}</h2><StatusBadge status={status(l.id)} />{l.id === focus && <p>{t('m.currentTopic')}</p>}
        <div className="panel-actions"><Button small variant="primary" onClick={() => assign({ type: s.opened ? 'practice' : 'learn', lessonIds: [l.id] })}>{t('m.assignSkill')}</Button>{l.prerequisites.length > 0 && <Button small onClick={() => assign({ type: 'review', lessonIds: weak.length ? weak : l.prerequisites })}>{t('m.revisePrereq')}</Button>}<Button small onClick={() => assign({ type: 'assessment', lessonIds: [l.id] })}>{t('m.makeTest')}</Button></div>
        <dl className="evidence">{row(t('evLevel'), t(`ev_${s.level}`))}{row(t('m.solo'), <RatioText r={right(solo)} />)}{row(t('m.helped'), <RatioText r={right(helped)} />)}{row(t('evIndependent'), t('nOf', { n: s.independent.correct, of: s.independent.total }))}{row(t('evRetention'), t('nOf', { n: s.retention.correct, of: s.retention.total }))}{row(t('m.hintsUsed'), t('nOf', { n: list.filter((a) => a.hintsUsed || a.solutionShown).length, of: list.length }))}{row(t('m.timeOnTopic'), fmtDuration(list.reduce((n, a) => n + a.activeMs, 0)))}{row(t('m.lastPractice'), s.lastPracticed ? fmtDateTime(s.lastPracticed) : '—')}{row(t('nextReview'), s.nextReview ? fmtDay(s.nextReview) : t('notScheduled'))}{row(t('m.unseenLeft'), t('m.unseenCounts', { practice: s.unseen.practice, mastery: s.unseen.mastery, review: s.unseen.review }))}</dl>
        {s.insufficient && <p className="small muted">{t('m.insufficientNote')}</p>}
        {problems.length > 0 && <><h3>{t('m.mistakes')}</h3><ul className="plain">{problems.map((w) => <li key={w.category}>{tx(`cat_${w.category}`)} · {w.mistakes.length} <span className="conf">({tx(`conf_${w.confidence}`)})</span></li>)}</ul></>}
        {given.length > 0 && <><h3>{t('m.openAssignments')}</h3><ul className="plain">{given.map((a) => <li key={a.id}>{tx(`atype_${a.type}`)}{a.dueOn && ` · ${t('dueOn', { day: fmtDay(a.dueOn) })}`}</li>)}</ul></>}
        {!inLinks && <><h3>{t('prerequisites')}</h3>{l.prerequisites.length ? <ul className="panel-list">{l.prerequisites.map(link)}</ul> : <p className="muted">{t('noPrereq')}</p>}<h3>{t('unlocksShort')}</h3>{content.dependents.get(l.id)!.length ? <ul className="panel-list">{content.dependents.get(l.id)!.map(link)}</ul> : <p className="muted">{t('unlocksNothing')}</p>}</>}
        {changes.length > 0 && <><h3>{t('m.masteryHistory')}</h3><ol className="history">{changes.map((e) => <li key={e.id}><time dateTime={e.at}>{fmtDay(e.day)}</time><span>{tx(String(e.data.to))}</span></li>)}</ol></>}{reviews.length > 0 && <><h3>{t('m.reviewHistory')}</h3><ol className="history">{reviews.map((e) => <li key={e.id}><time dateTime={e.at}>{fmtDay(e.day)}</time><span>{t(e.data.passed ? 'm.reviewPassed' : 'm.reviewFailed')}{typeof e.data.total === 'number' && ` (${t('nOf', { n: Number(e.data.correct), of: e.data.total })})`}</span></li>)}</ol></>}
        <details><summary>{t('m.lessonText')}</summary><div className="prose"><MathText>{l.explanation}</MathText></div></details><details><summary>{t('m.examples')}</summary>{l.workedExamples.map((x, i) => <div key={i}><p className="math-line"><strong><MathText>{x.question}</MathText></strong></p><p className="math-line"><MathText>{x.solution}</MathText> <MathText>{x.answer}</MathText></p></div>)}</details>
        {list.length > 0 && <><h3>{t('m.recentAnswers')}</h3><ul className="plain">{list.slice(-6).reverse().map((a) => <li key={a.id}><button type="button" className="link" onClick={() => setOpen(a)}>{t(`corr_${a.correctness}`)} · {fmtDateTime(a.at)}</button></li>)}</ul></>}</>;
    }} /><Dialog open={!!open} title={t('m.answerDetails')} onClose={() => setOpen(null)}>{open && <AttemptDetail a={open} />}</Dialog></>;
}
