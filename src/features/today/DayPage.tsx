import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useStudent } from '../../app/student.tsx';
import { BadgeArt, Panorama, RegionScene } from '../../art/scenes.tsx';
import { Icon } from '../../components/Icon.tsx';
import { ButtonLink, Empty, Meter, PageHead, Section } from '../../components/ui.tsx';
import { daySummary } from '../../domain/achievements.ts';
import { milestone } from '../../domain/expedition.ts';
import { previewDays } from '../../domain/planner.ts';
import { fmtDayLong, fmtDuration, t } from '../../i18n/index.ts';
import { stagesOf } from './TodayPage.tsx';

/** The closing screen of a study day. It lists only what the stored answers of today show. */
export default function DayPage() {
  const { content, data, progress, today, plan, store } = useStudent(), s = useMemo(() => daySummary(content, data, progress, today), [content, data, progress, today]);
  const stone = milestone(content, progress, plan.focus), next = useMemo(() => previewDays(content, data, today, 7).find((d) => !d.rest), [content, data, today]);
  const [seen, setSeen] = useState(true);
  // A small celebration once per day and only for something new; it can be switched off in the settings.
  useEffect(() => { void store.getLocal<string>('celebrated').then((d) => { setSeen(d === today); if (d !== today && s.achievements.length) void store.setLocal('celebrated', today); }); }, [store, today, s.achievements.length]);
  const title = (id: string) => content.lesson.get(id)!.title, list = (ids: string[], icon: 'check' | 'progress' | 'note') => <ul className="day-list">{ids.map((id) => <li key={id}><Icon name={icon} size={20} /><Link to={`/lesson/${id}`}>{title(id)}</Link></li>)}</ul>;
  const stages = stagesOf(plan.tasks), nowAt = stages.findIndex((x) => !x.done);
  if (!s.answered && !s.learned.length) return <><PageHead back={{ to: '/', label: t('today') }} title={t('dayTitle')} /><Empty action={<ButtonLink variant="primary" to="/">{t('backToday')}</ButtonLink>}>{t('dayNothing')}</Empty></>;
  return <div className="day">
    <section className="hero hero-done"><Panorama stages={stages.map((x, i) => (x.done ? 'done' : i === nowAt ? 'next' : 'open'))} /><div className="hero-text"><PageHead title={t(plan.done ? 'dayGood' : 'dayPart')} lead={fmtDayLong(today)} />
      <p>{t('daySolved', { n: s.answered, time: fmtDuration(s.activeMs) })}</p>{s.solo.of > 0 && <p>{t('daySolo', { n: s.solo.n, of: s.solo.of })}</p>}</div></section>
    {s.achievements.length > 0 && <Section title={t('dayNewAch')}><ul className={`won won-new ${data.settings.celebrations && !seen ? 'celebrate' : ''}`}>{s.achievements.map((a) => <li key={a.id}><BadgeArt name={a.kind} size={92} /><div><strong>{t(`ach_${a.kind}`)}</strong><span className="muted">{a.lessonId ? title(a.lessonId) : a.region && t(`region_${a.region}`)}</span></div></li>)}</ul></Section>}
    <div className="two day-two">
      <Section title={t('dayLearned')}>{s.learned.length ? list(s.learned, 'check') : <p className="muted">{t('dayNoneLearned')}</p>}{s.reviewed.length > 0 && <p>{t('dayReviewed', { list: s.reviewed.map(title).join(', ') })}</p>}</Section>
      {(s.improved.length > 0 || s.fixed > 0) && <Section title={t('dayImproved')}>{list(s.improved, 'progress')}{s.fixed > 0 && <p>{t('dayFixed', { n: s.fixed })}</p>}</Section>}
      <Section title={t('dayPractise')}>{s.practise.length ? list(s.practise, 'note') : <p className="muted">{t('dayNonePractise')}</p>}</Section>
      <Section title={t('dayNext')}><p>{next?.focus ? t('dayTomorrow', { day: fmtDayLong(next.day), lesson: title(next.focus) }) : t('dayNextFree')}</p></Section>
    </div>
    {stone && <section className="where where-wide"><div className="where-scene"><RegionScene region={stone.region} /></div><div className="where-text"><h2>{t('dayJourney')}</h2><p className="where-region">{t(`region_${stone.region}`)}</p><p>{t('milestoneText', { grade: stone.grade, n: stone.done, of: stone.total })}</p><Meter value={stone.done} max={stone.total} label={t('dayJourney')} /><p>{stone.left.length ? t('milestoneLeft', { list: stone.left.slice(0, 3).map(title).join(', ') }) : t('milestoneDone')}</p><ButtonLink to="/map" icon="map">{t('mapFull')}</ButtonLink></div></section>}
    <p className="lead">{t('dayRestNow')}</p><ButtonLink variant="primary" to="/">{t('backToday')}</ButtonLink>
  </div>;
}
