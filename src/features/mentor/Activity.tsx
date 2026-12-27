import { useMemo, useState } from 'react';
import type { Content } from '../../data/content.ts';
import { Button, Dialog, Empty, PageHead, Section, Toggle } from '../../components/ui.tsx';
import type { ActivityEvent, StudentData } from '../../domain/types.ts';
import { fmtDateTime, fmtDayLong, fmtDuration, fmtTime, t, tx } from '../../i18n/index.ts';
import { useMentor } from './context.tsx';
import { AttemptDetail } from './shared.tsx';
import { PresenceLine } from './Overview.tsx';

/** "Submitted" and "checked" describe one action; the feed shows the checked result once. */
const HIDDEN = new Set(['answer-submitted', 'exercise-presented']);
export const feedEvents = (d: StudentData) => d.events.filter((e) => !HIDDEN.has(e.type)).sort((a, b) => (a.at < b.at ? 1 : -1));
export function describe(e: ActivityEvent, content: Content): string {
  const lesson = e.lessonId ? content.lesson.get(e.lessonId)?.title : null, extra = e.type === 'answer-checked' ? tx(`corr_${String(e.data.result)}`) : e.type === 'mastery-changed' ? tx(String(e.data.to)) : e.type === 'mistake-tagged' ? tx(`reason_${String(e.data.reason)}`) : e.type === 'help-requested' ? tx(`msg_${String(e.data.kind)}`) : e.type === 'assessment-completed' && e.data.correct !== undefined ? t('nOf', { n: Number(e.data.correct), of: Number(e.data.total) }) : null;
  return [tx(`ev_${e.type}`), extra, lesson].filter(Boolean).join(' · ');
}
const GROUPS = { answers: ['answer-checked', 'exercise-retried', 'exercise-skipped', 'hint-requested', 'solution-viewed', 'mistake-tagged'], lessons: ['lesson-opened', 'lesson-completed', 'review-completed', 'assessment-started', 'assessment-completed', 'assignment-completed', 'mastery-changed'], sessions: ['session-started', 'session-paused', 'session-resumed', 'session-ended', 'rest-day'], help: ['help-requested'] } as const;
export function ActivityPage() {
  const { content, data, today } = useMentor(), [group, setGroup] = useState<'' | keyof typeof GROUPS>(''), [lesson, setLesson] = useState(''), [both, setBoth] = useState(false), [limit, setLimit] = useState(60), [open, setOpen] = useState<string | null>(null), zone = data.settings.timeZone;
  const list = useMemo(() => feedEvents(data).filter((e) => (!group || (GROUPS[group] as readonly string[]).includes(e.type)) && (!lesson || e.lessonId === lesson)), [data, group, lesson]);
  const lessons = [...new Set(data.events.map((e) => e.lessonId).filter((x): x is string => !!x && content.lesson.has(x)))], shown = list.slice(0, limit), days = [...new Set(shown.map((e) => e.day))], attempt = data.attempts.find((a) => a.id === open);
  return <><PageHead title={t('m.activity')} lead={<PresenceLine />} />
    <div className="filters"><label className="filter"><span>{t('m.kind')}</span><select value={group} onChange={(e) => setGroup(e.target.value as typeof group)}><option value="">{t('all')}</option>{Object.keys(GROUPS).map((g) => <option key={g} value={g}>{tx(`m.group_${g}`)}</option>)}</select></label><label className="filter"><span>{t('topic')}</span><select value={lesson} onChange={(e) => setLesson(e.target.value)}><option value="">{t('all')}</option>{lessons.map((l) => <option key={l} value={l}>{content.lesson.get(l)!.title}</option>)}</select></label><Toggle label={t('m.studentClock')} checked={both} onChange={setBoth} /></div>
    <p className="muted small">{t('m.activityPrivacy')}</p>{!list.length && <Empty>{t('m.noActivity')}</Empty>}
    {days.map((d) => <Section key={d} title={d === today ? t('today') : fmtDayLong(d)} actions={<span className="muted">{fmtDuration(data.sessions.filter((s) => s.day === d).reduce((n, s) => n + s.activeMs, 0))}</span>}><ol className="feed">{shown.filter((e) => e.day === d).map((e) => <li key={e.id}><time dateTime={e.at}>{fmtDateTime(e.at)}{both && <span className="muted"><br />{t('m.theirTime', { at: fmtTime(e.at, zone) })}</span>}</time><span>{describe(e, content)} {e.data.attemptId ? <button type="button" className="link" onClick={() => setOpen(String(e.data.attemptId))}>{t('m.details')}</button> : null}</span></li>)}</ol></Section>)}
    {list.length > limit && <Button onClick={() => setLimit(limit + 100)}>{t('m.showMore')}</Button>}
    <Dialog open={!!attempt} title={attempt ? content.lesson.get(attempt.lessonId)?.title ?? '' : ''} onClose={() => setOpen(null)}>{attempt && <AttemptDetail a={attempt} />}</Dialog></>;
}
