import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router';
import { StudentProvider } from '../../app/student.tsx';
import { Tracker } from '../../app/tracker.ts';
import { AccountAs, useAccount } from '../../cloud/account.tsx';
import type { Me, Relationship } from '../../cloud/client.ts';
import { MentorStore } from '../../cloud/mentorStore.ts';
import { Icon } from '../../components/Icon.tsx';
import { Button, Empty, Toggle, useNow } from '../../components/ui.tsx';
import type { Content } from '../../data/content.ts';
import { presence } from '../../domain/analytics.ts';
import { fmtDateTime, inLocale, setLocale, t } from '../../i18n/index.ts';
import { AppStore } from '../../storage/store.ts';

/** Which learner's pages this tab shows. The learner's addresses hold no name, so the tab remembers it. */
const KEY = 'math-hq-viewing';
export function OpenView() {
  const { studentId = '' } = useParams();
  sessionStorage.setItem(KEY, studentId);
  return <Navigate to="/" replace />;
}
/** The learner's own pages with the learner's records, live and read-only. `children` are the pages. */
export default function ViewAs({ content, children }: { content: Content; children: ReactNode }) {
  const [{ id, back }, set] = useState(() => ({ id: sessionStorage.getItem(KEY), back: '/mentor' }));
  setLocale('hy');
  if (!id) return <Navigate to={back} replace />;
  const leave = () => { sessionStorage.removeItem(KEY); set({ id: null, back: `/mentor/${id}/overview` }); };
  return <Viewing id={id} content={content} leave={leave}>{children}</Viewing>;
}
function Viewing({ id, content, leave, children }: { id: string; content: Content; leave: () => void; children: ReactNode }) {
  const me = useAccount().me!, [remote] = useState(() => new MentorStore(id)), view = useSyncExternalStore(remote.subscribe, remote.getView);
  // The copy refuses every change, so nothing done here can reach the learner's records.
  const [store] = useState(() => AppStore.forViewing(content)), [tracker] = useState(() => new Tracker(store)), [shown, setShown] = useState(false);
  useEffect(() => { remote.start(); return () => remote.stop(); }, [remote]);
  useEffect(() => { if (view.fetchedAt && view.state !== 'denied') { store.show(view.data, view.place); setShown(true); } else setShown(false); }, [store, view]);
  const name = view.displayName || view.data.settings.nickname || inLocale(me.locale, () => t('m.student'));
  const link = useMemo<Relationship>(() => ({ id: '', mentorId: me.userId, studentId: id, status: 'active', name: me.displayName }), [me.userId, me.displayName, id]);
  const their = useMemo<Me>(() => ({ ...me, userId: id, role: 'student', displayName: name, relationships: [link], notifications: [] }), [me, id, name, link]), mentors = useMemo(() => [link], [link]);
  return <div className="viewing"><Bar name={name} remote={remote} leave={leave} />
    {view.state === 'denied' ? <main className="view-note"><Empty>{inLocale(me.locale, () => t('m.accessEnded'))}</Empty></main> : !shown ? <main className="view-note"><p className="muted" aria-busy="true">{t('loading')}</p></main>
      : <AccountAs me={their}><StudentProvider content={content} store={store} tracker={tracker} mentors={mentors} userId={id}>{children}</StudentProvider></AccountAs>}</div>;
}
/** Follows the learner from page to page until the mentor opens another page. */
function Bar({ name, remote, leave }: { name: string; remote: MentorStore; leave: () => void }) {
  const { locale } = useAccount().me!, view = useSyncExternalStore(remote.subscribe, remote.getView), now = useNow(15_000), go = useNavigate(), { pathname, search } = useLocation();
  const p = presence(view.data, now), path = view.place?.path ?? null, here = pathname + search, [follow, setFollow] = useState(true), seen = useRef(here), target = useRef(path);
  // `go` is a new function on every page. Only a move of the learner, or switching this on, may move the mentor.
  const move = useRef(go); useEffect(() => { move.current = go; });
  useEffect(() => { target.current = path; if (follow && path) void move.current(path, { replace: true }); }, [path, follow]);
  useEffect(() => {
    if (seen.current === here) return;
    seen.current = here;
    if (target.current && here !== target.current) setFollow(false);
  }, [here]);
  return inLocale(locale, () => <aside className="view-bar" lang={locale} aria-label={t('m.view')}>
    <p><Icon name="eye" size={18} /><strong>{t('m.viewing', { name })}</strong> <span>{t('m.viewReadOnly')}</span></p>
    <p className={`presence presence-${p.state}`} role="status">{t(`presence_${p.state}`)}{p.at && p.state !== 'studying' && ` · ${fmtDateTime(p.at)}`}{view.state === 'offline' && ` · ${t('m.viewOffline')}`}</p>
    <div className="view-actions">{path ? <Toggle label={t('m.follow')} checked={follow} onChange={setFollow} /> : <span className="small">{t('m.viewNoPlace')}</span>}<Button small icon="left" onClick={leave}>{t('m.viewExit')}</Button></div></aside>);
}
