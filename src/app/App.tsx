import { Component, lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
import { HashRouter, Route, Routes, useLocation } from 'react-router';
import { AccountProvider, useAccount } from '../cloud/account.tsx';
import { Mark } from '../art/Mark.tsx';
import { Button, ButtonLink, Empty, Notice } from '../components/ui.tsx';
import { loadContent, type Content } from '../data/content.ts';
import AccountPage from '../features/auth/AccountPage.tsx';
import { MfaPage, NoProfilePage, RecoveryPage, SignInPage } from '../features/auth/SignIn.tsx';
import DiagnosticPage from '../features/diagnostic/DiagnosticPage.tsx';
import ExamsPage, { ExamPage } from '../features/exams/ExamPages.tsx';
import LabsPage, { LabPage } from '../features/labs/LabsPage.tsx';
import AssignmentPage from '../features/lesson/AssignmentPage.tsx';
import LessonPage from '../features/lesson/LessonPage.tsx';
import LibraryPage, { GlossaryPage } from '../features/library/LibraryPages.tsx';
import MapPage from '../features/map/MapPage.tsx';
import MessagesPage, { NotificationsPage } from '../features/messages/MessagesPage.tsx';
import OnboardingPage from '../features/onboarding.tsx';
import ProgressPage from '../features/progress.tsx';
import { MistakeRetryPage, MistakesPage, ReviewListPage, ReviewPage } from '../features/review/ReviewPages.tsx';
import SettingsPage, { AboutPage } from '../features/settings/SettingsPage.tsx';
import DayPage from '../features/today/DayPage.tsx';
import TodayPage, { PlanPrintPage } from '../features/today/TodayPage.tsx';
import { setLocale, t } from '../i18n/index.ts';
import { PRIVATE_PAGES } from '../domain/live.ts';
import { effectiveTheme } from '../domain/defaults.ts';
import type { AppStore } from '../storage/store.ts';
import { Shell } from './Layout.tsx';
import { StudentProvider, Theirs, useStudent } from './student.tsx';
import { useTheme } from './theme.ts';
import { Tracker } from './tracker.ts';

const MentorApp = lazy(() => import('../features/mentor/MentorApp.tsx')), ViewAs = lazy(() => import('../features/mentor/ViewAs.tsx'));

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  override componentDidCatch(e: unknown) { console.error(e); }
  override render() { return this.state.failed ? <main className="onboarding"><div className="onboard-card narrow"><h1>{t('somethingWrong')}</h1><p>{t('progressSafe')}</p><Button variant="primary" onClick={() => { location.hash = '#/'; location.reload(); }}>{t('reload')}</Button></div></main> : this.props.children; }
}
const Splash = () => <main className="splash" aria-busy="true"><Mark size={64} /><p>{t('loading')}</p></main>;

export default function App() {
  const [content, setContent] = useState<Content | null>(null), [failed, setFailed] = useState(false);
  useEffect(() => { loadContent().then(setContent, (e) => { console.error(e); setFailed(true); }); }, []);
  if (failed) return <main className="onboarding"><div className="onboard-card narrow"><h1>{t('contentFailed')}</h1><p>{t('contentFailedBody')}</p><Button variant="primary" onClick={() => location.reload()}>{t('reload')}</Button></div></main>;
  if (!content) return <Splash />;
  return <Boundary><HashRouter><AccountProvider content={content}><Gate content={content} /></AccountProvider></HashRouter></Boundary>;
}
function Gate({ content }: { content: Content }) {
  const a = useAccount(), mentor = a.status === 'ready' && a.me?.role === 'mentor';
  if (!mentor) setLocale('hy');
  if (a.status === 'loading') return <Splash />;
  if (a.status === 'signed-out') return <SignInPage />;
  if (a.status === 'mfa') return <MfaPage />;
  if (a.status === 'recovery') return <RecoveryPage />;
  if (a.status === 'no-profile') return <NoProfilePage />;
  if (a.me?.role === 'mentor') return a.status === 'expired' ? <SignInPage /> : <Suspense fallback={<Splash />}><Routes><Route path="/mentor/*" element={<MentorApp content={content} />} /><Route path="*" element={<ViewAs content={content}><StudentRoutes /></ViewAs>} /></Routes></Suspense>;
  return a.store ? <StudentApp key={a.store.account} content={content} store={a.store} /> : <Splash />;
}

function StudentApp({ content, store }: { content: Content; store: AppStore }) {
  const account = useAccount(), [tracker, setTracker] = useState<Tracker | null>(null);
  useEffect(() => { const x = new Tracker(store); x.start(); setTracker(x); return () => x.stop(); }, [store]);
  const mentors = useMemo(() => account.me?.relationships.filter((r) => r.status === 'active') ?? [], [account.me]);
  useEffect(() => store.sharePlace(mentors.length > 0), [store, mentors.length]);
  if (!tracker) return <Splash />;
  return <StudentProvider content={content} store={store} tracker={tracker} mentors={mentors} userId={account.userId}><StudentRoutes /></StudentProvider>;
}
const STUDY = /^\/(lesson|review|exams|diagnostic|assignment|mistakes)(\/|$)/;
function StudentRoutes() {
  const { store, data, tracker, progress, mentors, userId } = useStudent(), { pathname, search } = useLocation(), account = useAccount(), theme = effectiveTheme(data.settings);
  useTheme(theme);
  const lessonId = /^\/lesson\/([a-z0-9-]+)/.exec(pathname)?.[1] ?? null;
  useEffect(() => { if (!store.viewOnly) tracker.setPlace(STUDY.test(pathname), lessonId); }, [store, tracker, pathname, lessonId]);
  useEffect(() => { if (!PRIVATE_PAGES.test(pathname)) store.setLive({ path: (pathname + search).slice(0, 200) }); }, [store, pathname, search]);
  if (!data.settings.onboarded) return <Theirs><OnboardingPage /></Theirs>;
  const due = [...progress.states.values()].filter((s) => s.status === 'reviewDue').length, unread = data.messages.filter((m) => m.senderId !== userId && !m.readAt).length, cloud = account.mode === 'cloud', own = cloud && !store.viewOnly, hidden = <Empty>{t('viewHidden')}</Empty>;
  return <Shell look="student" bell={own ? { to: '/notifications', count: data.notifications.filter((n) => !n.readAt).length } : undefined}
    primary={[{ to: '/', label: t('today'), icon: 'today', end: true }, { to: '/map', label: t('mapWord'), icon: 'map' }, { to: '/library', label: t('lessonsWord'), icon: 'library' }, { to: '/review', label: t('review'), icon: 'review', badge: due }, { to: '/progress', label: t('progress'), icon: 'progress' }]}
    secondary={[{ to: '/mistakes', label: t('mistakes'), icon: 'mistakes' }, { to: '/exams', label: t('tests'), icon: 'exams' }, { to: '/labs', label: t('labs'), icon: 'lab' }, { to: '/glossary', label: t('glossary'), icon: 'glossary' }, ...(cloud ? [{ to: '/messages', label: t('messages'), icon: 'messages' as const, badge: mentors.length ? unread : 0 }, ...(own ? [{ to: '/account', label: t('account'), icon: 'account' as const }] : [])] : []), { to: '/settings', label: t('settings'), icon: 'settings' }, { to: '/about', label: t('about'), icon: 'about' }]}>
    {!store.durable && <Notice tone="warn">{t('notDurable')}</Notice>}
    <Routes>
      <Route path="/" element={<TodayPage />} /><Route path="/day" element={<DayPage />} /><Route path="/plan" element={<PlanPrintPage />} /><Route path="/map" element={<MapPage />} /><Route path="/lesson/:id/:step?" element={<LessonPage />} /><Route path="/library" element={<LibraryPage />} /><Route path="/labs" element={<LabsPage />} /><Route path="/labs/:id" element={<LabPage />} /><Route path="/glossary" element={<GlossaryPage />} />
      <Route path="/review" element={<ReviewListPage />} /><Route path="/review/:id" element={<ReviewPage />} /><Route path="/mistakes" element={<MistakesPage />} /><Route path="/mistakes/:id" element={<MistakeRetryPage />} /><Route path="/exams" element={<ExamsPage />} /><Route path="/exams/:id" element={<ExamPage />} />
      <Route path="/diagnostic" element={<DiagnosticPage />} /><Route path="/progress" element={<ProgressPage />} /><Route path="/assignment/:id" element={<AssignmentPage />} /><Route path="/messages" element={<MessagesPage />} /><Route path="/notifications" element={own || !cloud ? <NotificationsPage /> : hidden} />
      <Route path="/account" element={own || !cloud ? <AccountPage /> : hidden} /><Route path="/settings" element={<Theirs><SettingsPage /></Theirs>} /><Route path="/about" element={<AboutPage />} /><Route path="/mentor/*" element={<Empty action={<ButtonLink to={cloud ? '/' : '/account'}>{cloud ? t('today') : t('account')}</ButtonLink>}>{cloud ? t('mentorOnly') : t('mentorNeedsCloud')}</Empty>} />
      <Route path="*" element={<Empty action={<ButtonLink variant="primary" to="/">{t('today')}</ButtonLink>}>{t('pageMissing')}</Empty>} />
    </Routes></Shell>;
}
