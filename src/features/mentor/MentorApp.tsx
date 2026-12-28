import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router';
import { Shell, type NavItem } from '../../app/Layout.tsx';
import { useAccount } from '../../cloud/account.tsx';
import { rpc, watch, type StudentSummary } from '../../cloud/client.ts';
import { MentorStore } from '../../cloud/mentorStore.ts';
import { Button, ButtonLink, Empty, Notice, PageHead } from '../../components/ui.tsx';
import type { Content } from '../../data/content.ts';
import { fmtDuration, fmtDateTime, getLocale, setLocale, t } from '../../i18n/index.ts';
import { NotificationList, notificationPath } from '../messages/MessagesPage.tsx';
import { ActivityPage } from './Activity.tsx';
import { AssessmentsPage } from './Assessments.tsx';
import { AssignmentsPage } from './Assignments.tsx';
import { MentorProvider, useMentor } from './context.tsx';
import { MentorMapPage } from './MentorMap.tsx';
import { MentorMessagesPage } from './MentorMessages.tsx';
import { MistakesPage } from './Mistakes.tsx';
import { OverviewPage } from './Overview.tsx';
import { PlannerPage } from './Planner.tsx';
import { ReportsPage } from './Reports.tsx';
import { MentorSettingsPage } from './Settings.tsx';
import { useMentorTheme, useTheme } from '../../app/theme.ts';

export default function MentorApp({ content }: { content: Content }) {
  const account = useAccount(), me = account.me!, [students, setStudents] = useState<StudentSummary[] | null>(null), [failed, setFailed] = useState(false);
  if (getLocale() !== me.locale) setLocale(me.locale);
  const [theme] = useMentorTheme();
  useTheme(theme);
  const load = useCallback(() => rpc<StudentSummary[]>('mentor_students').then((s) => { setStudents(s); setFailed(false); }, () => setFailed(true)), []);
  const { refreshMe } = account;
  useEffect(() => {
    void load();
    const again = () => { void load(); void refreshMe().catch(() => {}); };
    const stop = watch(`mentor-self-${me.userId}`, [{ table: 'mentor_student_relationships', filter: `mentor_id=eq.${me.userId}` }, { table: 'notifications', filter: `user_id=eq.${me.userId}` }], again, () => {});
    const id = setInterval(again, 60_000);
    addEventListener('online', again);
    return () => { stop(); clearInterval(id); removeEventListener('online', again); };
  }, [load, me.userId, refreshMe]);
  // Re-mounting on a language change re-renders every text, including memoised ones.
  return <div key={me.locale}><Routes>
    <Route index element={<Home students={students} failed={failed} retry={() => void load()} />} />
    <Route path="settings" element={<Frame students={students}><MentorSettingsPage onChange={() => void load()} students={students ?? []} /></Frame>} />
    <Route path="notifications" element={<Frame students={students}><Notifications students={students ?? []} /></Frame>} />
    <Route path=":studentId/*" element={<KnownStudent><Student content={content} students={students} /></KnownStudent>} /></Routes></div>;
}
const LAST = 'math-hq-last-student';
function Home({ students, failed, retry }: { students: StudentSummary[] | null; failed: boolean; retry: () => void }) {
  if (!students) return <Frame students={null}>{failed ? <Empty action={<Button onClick={retry}>{t('m.retry')}</Button>}>{t('auth_network')}</Empty> : <p className="muted">{t('loading')}</p>}</Frame>;
  const active = students.filter((s) => s.status === 'active');
  if (active.length === 1) return <Navigate to={`/mentor/${active[0]!.studentId}/overview`} replace />;
  return <Frame students={students}><PageHead title={t('m.students')} />{!students.length && <Empty action={<ButtonLink variant="primary" to="/mentor/settings">{t('m.inviteStudent')}</ButtonLink>}>{t('m.noStudents')}</Empty>}
    <ul className="cards">{students.map((s) => <li key={s.studentId}>{s.status === 'active' ? <ButtonLink to={`/mentor/${s.studentId}/overview`} className="card-link"><strong>{s.displayName || t('m.student')}</strong><span className="muted">{t('m.weekTime', { time: fmtDuration(s.weekActiveMs) })}</span><span className="muted">{s.lastActiveAt ? t('m.lastActive', { at: fmtDateTime(s.lastActiveAt) }) : t('m.noActivity')}</span></ButtonLink> : <div className="card-link"><strong>{s.displayName || t('m.student')}</strong><span className="muted">{t('rel_pending_guardian')}</span></div>}</li>)}</ul></Frame>;
}
function Frame({ students, studentId, children }: { students: StudentSummary[] | null; studentId?: string; children: React.ReactNode }) {
  const account = useAccount(), me = account.me!, go = useNavigate(), { pathname } = useLocation(), active = (students ?? []).filter((s) => s.status === 'active');
  const id = studentId ?? active.find((s) => s.studentId === sessionStorage.getItem(LAST))?.studentId ?? active[0]?.studentId, b = `/mentor/${id}`;
  const nav: NavItem[] = id ? [{ to: `${b}/overview`, label: t('m.overview'), short: t('m.tab_overview'), icon: 'today' }, { to: `${b}/map`, label: t('m.map'), short: t('m.tab_map'), icon: 'map' }, { to: `${b}/assignments`, label: t('m.assignments'), short: t('m.tab_assignments'), icon: 'assignment' }, { to: `${b}/messages`, label: t('m.messages'), short: t('m.tab_messages'), icon: 'messages' }, { to: `${b}/activity`, label: t('m.activity'), icon: 'clock' }, { to: `${b}/mistakes`, label: t('m.mistakes'), icon: 'mistakes' }, { to: `${b}/assessments`, label: t('m.assessments'), icon: 'exams' }, { to: `${b}/planner`, label: t('m.planner'), icon: 'plan' }, { to: `${b}/reports`, label: t('m.reports'), icon: 'report' }] : [{ to: '/mentor', label: t('m.students'), icon: 'users', end: true }];
  return <Shell look="mentor" primary={nav} secondary={[...(active.length > 1 ? [{ to: '/mentor', label: t('m.students'), icon: 'users' as const, end: true }] : []), { to: '/mentor/settings', label: t('m.settings'), icon: 'settings' }]} bell={{ to: '/mentor/notifications', count: me.notifications.filter((n) => !n.readAt).length }}
    header={active.length > 1 && id ? <label className="student-switch"><span className="sr-only">{t('m.student')}</span><select value={id} onChange={(e) => void go(studentId ? pathname.replace(studentId, e.target.value) : `/mentor/${e.target.value}/overview`)}>{active.map((s) => <option key={s.studentId} value={s.studentId}>{s.displayName || t('m.student')}</option>)}</select></label> : undefined}>{children}</Shell>;
}
function Notifications({ students }: { students: StudentSummary[] }) {
  const account = useAccount(), me = account.me!, name = new Map(students.map((s) => [s.studentId, s.displayName]));
  return <><PageHead title={t('notifications')} /><NotificationList items={me.notifications} names={(n) => name.get((n as (typeof me.notifications)[number]).studentId ?? '') || t('m.student')} path={(n) => notificationPath(n, `/mentor/${(n as (typeof me.notifications)[number]).studentId}`)} onRead={(ids) => void rpc('mark_read', { p_messages: [], p_notifications: ids }).then(() => account.refreshMe(), () => {})} /></>;
}
/** An address without a student leads home; an unlinked student is answered by the database as "no access". */
function KnownStudent({ children }: { children: ReactNode }) {
  const { studentId = '' } = useParams();
  return !/^[0-9a-f-]{36}$/i.test(studentId) ? <Navigate to="/mentor" replace /> : <>{children}</>;
}
function Student({ content, students }: { content: Content; students: StudentSummary[] | null }) {
  const { studentId = '' } = useParams(), account = useAccount(), [store, setStore] = useState<MentorStore | null>(null);
  useEffect(() => { const s = new MentorStore(studentId); s.start(); setStore(s); sessionStorage.setItem(LAST, studentId); return () => { s.stop(); setStore(null); }; }, [studentId]);
  if (!store || store.studentId !== studentId) return <Frame students={students} studentId={studentId}><p className="muted">{t('loading')}</p></Frame>;
  return <Frame students={students} studentId={studentId}><MentorProvider content={content} store={store} me={account.me!} studentId={studentId}><Sections /></MentorProvider></Frame>;
}
function Sections() {
  const { view, base, store } = useMentor();
  if (view.state === 'denied') return <Empty action={<ButtonLink to="/mentor">{t('m.students')}</ButtonLink>}>{t('m.accessEnded')}</Empty>;
  if (view.state === 'loading') return <p className="muted" aria-busy="true">{t('loading')}</p>;
  return <>{view.state === 'offline' && <Notice tone="warn"><p>{t('m.offlineView', { at: view.fetchedAt ? fmtDateTime(view.fetchedAt) : '' })}</p><Button small onClick={() => void store.refresh()}>{t('m.retry')}</Button></Notice>}
    <Routes><Route path="overview" element={<OverviewPage />} /><Route path="activity" element={<ActivityPage />} /><Route path="map" element={<MentorMapPage />} /><Route path="mistakes" element={<MistakesPage />} /><Route path="assignments" element={<AssignmentsPage />} /><Route path="assessments" element={<AssessmentsPage />} /><Route path="planner" element={<PlannerPage />} /><Route path="reports" element={<ReportsPage />} /><Route path="messages" element={<MentorMessagesPage />} /><Route path="*" element={<Navigate to={`${base}/overview`} replace />} /></Routes></>;
}
