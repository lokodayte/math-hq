import { useStudent } from '../../app/student.tsx';
import { Button, ButtonLink, Notice, PageHead, StatusBadge } from '../../components/ui.tsx';
import { satisfied } from '../../domain/mastery.ts';
import { firstStepTowards } from '../../domain/planner.ts';
import { t } from '../../i18n/index.ts';
import { Evidence } from '../lesson/LessonPage.tsx';
import { KnowledgeMap } from './KnowledgeMap.tsx';

const STATUSES = ['notStarted', 'learning', 'needsPractice', 'practiced', 'proficient', 'mastered', 'reviewDue'] as const;
export default function MapPage() {
  const { content, store, data, progress, plan } = useStudent(), isOk = satisfied(content, progress.states);
  return <><PageHead title={t('map')} />
    <KnowledgeMap content={content} statusOf={(id) => progress.states.get(id)!.status} statuses={STATUSES} current={plan.focus} locateLabel={t('whereAmI')} storageKey="math-hq-map" include={(l) => data.settings.trackView === 'all' || l.track !== 'advanced'}
      hint={!data.settings.mapHintSeen && <Notice><p>{t('mapHint')}</p><Button small onClick={() => store.updateSettings({ mapHintSeen: true })}>{t('gotIt')}</Button></Notice>}
      panel={(l, select) => {
        const s = progress.states.get(l.id)!, step = firstStepTowards(content, progress.states, l.id), first = step && step !== l.id ? content.lesson.get(step)! : null, chosen = data.settings.startLesson === l.id;
        const link = (id: string) => <li key={id}><button type="button" className="link" onClick={() => select(id)}>{content.lesson.get(id)!.title}</button><StatusBadge status={progress.states.get(id)!.status} /></li>;
        return <><p className="muted">{t('gradeN', { n: l.grade })} · {content.manifest.branchLabels[l.branch]}</p><h2>{l.title}</h2><StatusBadge status={s.status} />
          {l.id === plan.focus && <Notice>{t('currentHere')}</Notice>}
          <div className="panel-actions"><ButtonLink variant="primary" to={`/lesson/${l.id}`}>{s.opened ? t('continueLesson') : t('openLesson')}</ButtonLink>{!s.opened && (chosen ? <p className="muted small">{t('chosenFirst')}</p> : <Button onClick={() => store.updateSettings({ startLesson: l.id })}>{t('learnFirst')}</Button>)}</div>
          {first && <Notice><p>{t('betterFirst')}</p><button type="button" className="link" onClick={() => select(first.id)}>{first.title}</button></Notice>}
          {s.insufficient && !s.proficientDay && <p className="muted small">{t('insufficient')}</p>}
          <h3>{t('prerequisites')}</h3>{l.prerequisites.length ? <ul className="panel-list">{l.prerequisites.map(link)}</ul> : <p className="muted">{t('noPrereq')}</p>}{l.prerequisites.length > 0 && l.prerequisites.every(isOk) && <p className="muted small">{t('ready')}</p>}
          <h3>{t('unlocksShort')}</h3>{content.dependents.get(l.id)!.length ? <ul className="panel-list">{content.dependents.get(l.id)!.map(link)}</ul> : <p className="muted">{t('unlocksNothing')}</p>}
          <h3>{t('evidence')}</h3><Evidence s={s} /></>;
      }} /></>;
}
