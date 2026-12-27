import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useStudent } from '../app/student.tsx';
import { Button, Choice, Field, Notice } from '../components/ui.tsx';
import { GRADES, type Settings } from '../domain/types.ts';
import { t } from '../i18n/index.ts';

export default function OnboardingPage() {
  const { content, store, data } = useStudent(), go = useNavigate(), s = data.settings;
  const [step, setStep] = useState(0), [form, setForm] = useState<Pick<Settings, 'nickname' | 'grade' | 'dailyMinutes' | 'goal' | 'schoolTopic'>>({ nickname: s.nickname, grade: s.grade, dailyMinutes: s.dailyMinutes, goal: s.goal, schoolTopic: s.schoolTopic }), [pick, setPick] = useState('');
  const set = (p: Partial<typeof form>) => setForm({ ...form, ...p });
  const finish = (to: string, startLesson: string | null = null) => { store.updateSettings({ ...form, nickname: form.nickname.trim(), onboarded: true, startLesson }); void go(to, { replace: true }); };
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return <main className="onboarding" id="main"><div className="onboard-card">
    <p className="brand"><img src="./icon.svg" alt="" width={36} height={36} />{t('appName')}</p>
    {step === 0 && <><h1>{t('welcome')}</h1><p className="lead">{t('tagline')}</p><ul className="facts"><li>{t('welcome1')}</li><li>{t('welcome2')}</li><li>{t('welcome3')}</li></ul><Field label={t('nickname')} hint={t('nicknameHint')}>{(p) => <input {...p} maxLength={40} autoComplete="off" value={form.nickname} onChange={(e) => set({ nickname: e.target.value })} />}</Field><Button variant="primary" className="btn-big" onClick={() => setStep(1)}>{t('next2')}</Button></>}
    {step === 1 && <><h1>{t('aboutStudy')}</h1>
      <Choice legend={t('whichGrade')} value={form.grade ?? 0} onChange={(v) => set({ grade: v || null })} options={[...GRADES.map((g) => ({ value: g as number, label: String(g) })), { value: 0, label: t('dontKnowGrade') }]} />
      <Choice legend={t('howLong')} value={form.dailyMinutes} onChange={(v) => set({ dailyMinutes: v })} options={[15, 30, 45, 60].map((v) => ({ value: v, label: t('minutesN', { n: v }) }))} />
      <Choice legend={t('whichGoal')} value={form.goal} onChange={(v) => set({ goal: v })} options={[{ value: 'foundation', label: t('goalFoundation'), note: t('goalFoundationNote') }, { value: 'school', label: t('goalSchool'), note: t('goalSchoolNote') }]} />
      <Field label={t('schoolTopic')} hint={t('schoolTopicHint')}>{(p) => <LessonSelect {...p} value={form.schoolTopic ?? ''} onChange={(v) => set({ schoolTopic: v || null })} empty={t('noSchoolTopic')} />}</Field>
      <div className="runner-actions"><Button variant="primary" onClick={() => setStep(2)}>{t('next2')}</Button><Button variant="quiet" onClick={() => setStep(0)}>{t('back')}</Button></div></>}
    {step === 2 && <><h1>{t('howStart')}</h1><p>{t('howStartBody')}</p>{zone !== s.timeZone && <Notice>{t('zoneNote', { zone: t('zoneYerevan') })}</Notice>}
      <div className="stack"><Button variant="primary" className="btn-big" onClick={() => finish('/diagnostic')}>{t('startDiagnostic')}</Button><Button className="btn-big" onClick={() => finish(`/lesson/${content.lessons[0]!.id}/1`, content.lessons[0]!.id)}>{t('startGrade4')}</Button></div>
      <Field label={t('orPick')}>{(p) => <LessonSelect {...p} value={pick} onChange={setPick} empty={t('choose')} />}</Field>
      <div className="runner-actions"><Button disabled={!pick} onClick={() => finish(`/lesson/${pick}/1`, pick)}>{t('startPicked')}</Button><Button variant="quiet" onClick={() => finish('/')}>{t('skipForNow')}</Button><Button variant="quiet" onClick={() => setStep(1)}>{t('back')}</Button></div></>}
    <p className="muted small">{t('curriculumNotice')}</p></div></main>;
}
export function LessonSelect({ value, onChange, empty, ...rest }: { value: string; onChange: (id: string) => void; empty: string; id?: string }) {
  const { content } = useStudent();
  return <select {...rest} value={value} onChange={(e) => onChange(e.target.value)}><option value="">{empty}</option>{GRADES.map((g) => <optgroup key={g} label={t('gradeN', { n: g })}>{content.lessons.filter((l) => l.grade === g).map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}</optgroup>)}</select>;
}
