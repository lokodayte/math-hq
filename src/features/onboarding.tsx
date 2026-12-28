import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useStudent } from '../app/student.tsx';
import { Mark } from '../art/Mark.tsx';
import { Band, Panorama, SpotArt } from '../art/scenes.tsx';
import { Button, Choice, Field, Notice } from '../components/ui.tsx';
import { GRADES, type Settings } from '../domain/types.ts';
import { t } from '../i18n/index.ts';

export const MINUTES = [15, 30, 45, 60, 90] as const;
type Form = Pick<Settings, 'nickname' | 'grade' | 'dailyMinutes' | 'goal' | 'schoolTopic' | 'startWith'>;
export default function OnboardingPage() {
  const { content, store, data } = useStudent(), go = useNavigate(), s = data.settings, head = useRef<HTMLHeadingElement>(null);
  const [step, setStep] = useState(0), [form, setForm] = useState<Form>({ nickname: s.nickname, grade: s.grade, dailyMinutes: s.dailyMinutes, goal: s.goal, schoolTopic: s.schoolTopic, startWith: s.startWith }), [pick, setPick] = useState('');
  useEffect(() => { if (step) { head.current?.focus({ preventScroll: true }); scrollTo(0, 0); } }, [step]);
  const set = (p: Partial<Form>) => setForm({ ...form, ...p });
  const finish = (to: string, startLesson: string | null = null) => { store.updateSettings({ ...form, nickname: form.nickname.trim(), onboarded: true, startLesson }); void go(to, { replace: true }); };
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone, title = (x: string) => <h1 ref={head} tabIndex={-1}>{x}</h1>;
  const move = (to: number) => <div className="runner-actions"><Button variant="primary" className="btn-big" onClick={() => setStep(to)}>{t('next2')}</Button><Button variant="quiet" onClick={() => setStep(to - 2)}>{t('back')}</Button></div>;
  return <main className="onboarding" id="main"><div className="onboard-card">
    <div className="onboard-art"><Panorama stages={[0, 1, 2, 3].map((i) => (i < step ? 'done' : i === step ? 'next' : 'open'))} /></div>
    <div className="onboard-body"><p className="brand"><Mark size={36} />{t('appName')}</p>{step > 0 && <p className="eyebrow">{t('onbStep', { n: step, total: 3 })}</p>}
      {step === 0 && <>{title(t('onbWelcome'))}<p className="lead">{t('onbLead')}</p><ul className="onboard-facts"><li><SpotArt name="flag" size={48} />{t('onb1')}</li><li><SpotArt name="practice" size={48} />{t('onb2')}</li><li><SpotArt name="explain" size={48} />{t('onb3')}</li></ul><Field label={t('nickname')} hint={t('nicknameHint')}>{(p) => <input {...p} maxLength={40} autoComplete="off" value={form.nickname} onChange={(e) => set({ nickname: e.target.value })} />}</Field><Button variant="primary" className="btn-big" onClick={() => setStep(1)}>{t('next2')}</Button></>}
      {step === 1 && <>{title(t('onbAbout'))}
        <Choice legend={t('whichGrade')} value={form.grade ?? 0} onChange={(v) => set({ grade: v || null })} options={[...GRADES.map((g) => ({ value: g as number, label: String(g) })), { value: 0, label: t('dontKnowGrade') }]} />
        <Choice legend={t('whichGoal')} value={form.goal} onChange={(v) => set({ goal: v })} options={[{ value: 'foundation', label: t('goalFoundation'), note: t('goalFoundationNote') }, { value: 'school', label: t('goalSchool'), note: t('goalSchoolNote') }]} />
        <Field label={t('schoolTopic')} hint={t('schoolTopicHint')}>{(p) => <LessonSelect {...p} value={form.schoolTopic ?? ''} onChange={(v) => set({ schoolTopic: v || null })} empty={t('noSchoolTopic')} />}</Field>{move(2)}</>}
      {step === 2 && <>{title(t('onbHow'))}
        <Choice legend={t('howLong')} value={form.dailyMinutes} onChange={(v) => set({ dailyMinutes: v })} options={MINUTES.map((v) => ({ value: v as number, label: t('minutesN', { n: v }) }))} />
        <Choice legend={t('startWith')} value={form.startWith} onChange={(v) => set({ startWith: v })} options={[{ value: 'explanation', label: t('startExplanation'), note: t('startExplanationNote') }, { value: 'examples', label: t('startExamples'), note: t('startExamplesNote') }]} />
        <p className="muted">{t('onbChange')}</p>{move(3)}</>}
      {step === 3 && <>{title(t('howStart'))}<p>{t('diagWhy')}</p>{zone !== s.timeZone && <Notice>{t('zoneNote', { zone: t('zoneYerevan') })}</Notice>}
        <div className="stack"><Button variant="primary" className="btn-big" onClick={() => finish('/diagnostic')}>{t('startDiagnostic')}</Button><Button className="btn-big" onClick={() => finish(`/lesson/${content.lessons[0]!.id}/1`, content.lessons[0]!.id)}>{t('startGrade4')}</Button></div>
        <Field label={t('orPick')}>{(p) => <LessonSelect {...p} value={pick} onChange={setPick} empty={t('choose')} />}</Field>
        <div className="runner-actions"><Button disabled={!pick} onClick={() => finish(`/lesson/${pick}/1`, pick)}>{t('startPicked')}</Button><Button variant="quiet" onClick={() => finish('/')}>{t('skipForNow')}</Button><Button variant="quiet" onClick={() => setStep(2)}>{t('back')}</Button></div></>}
      <Band /><p className="muted small">{t('curriculumNotice')}</p></div></div></main>;
}
export function LessonSelect({ value, onChange, empty, ...rest }: { value: string; onChange: (id: string) => void; empty: string; id?: string }) {
  const { content } = useStudent();
  return <select {...rest} value={value} onChange={(e) => onChange(e.target.value)}><option value="">{empty}</option>{GRADES.map((g) => <optgroup key={g} label={t('gradeN', { n: g })}>{content.lessons.filter((l) => l.grade === g).map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}</optgroup>)}</select>;
}
