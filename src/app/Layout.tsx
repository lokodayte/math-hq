import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { Mark } from '../art/Mark.tsx';
import { Icon, type IconName } from '../components/Icon.tsx';
import { Button, Notice } from '../components/ui.tsx';
import { useAccount } from '../cloud/account.tsx';
import { SyncLine } from '../features/auth/SyncLine.tsx';
import { t } from '../i18n/index.ts';
import { applyUpdate, useOnline, useUpdateReady } from './pwa.ts';

export interface NavItem { to: string; label: string; short?: string; icon: IconName; badge?: number; end?: boolean }
/** The learner has a light bar above an open page; the mentor workspace has a forest-green side rail for its many sections. */
export function Shell({ look, primary, secondary, bell, header, children }: { look: 'student' | 'mentor'; primary: NavItem[]; secondary: NavItem[]; bell?: { to: string; count: number }; header?: ReactNode; children: ReactNode }) {
  const { sync } = useAccount(), online = useOnline(), update = useUpdateReady(), { pathname } = useLocation(), [more, setMore] = useState(false), main = useRef<HTMLElement>(null), first = useRef(true), menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setMore(false);
    if (first.current) { first.current = false; return; }
    scrollTo(0, 0);
    // The new page's heading receives focus, as it would after a full page load.
    const id = setTimeout(() => main.current?.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true }), 30);
    return () => clearTimeout(id);
  }, [pathname]);
  useEffect(() => {
    if (!more) return;
    menu.current?.querySelector<HTMLElement>('a')?.focus();
    const away = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest('.more-menu, .more-toggle')) setMore(false); }, key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setMore(false); [...document.querySelectorAll<HTMLElement>('.more-toggle')].find((x) => x.offsetParent)?.focus(); } };
    document.addEventListener('pointerdown', away); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key); };
  }, [more]);
  const link = (i: NavItem) => <NavLink key={i.to} to={i.to} end={i.end} className={({ isActive }) => (isActive ? 'on' : '')}><Icon name={i.icon} /><span>{i.label}</span>{!!i.badge && <b className="badge" aria-label={t('unreadN', { n: i.badge })}>{i.badge}</b>}</NavLink>;
  const inMenu = secondary.some((i) => pathname.startsWith(i.to)), waiting = secondary.some((i) => i.badge);
  const toggle = <button type="button" className={`more-toggle ${more || inMenu ? 'on' : ''}`} aria-expanded={more} aria-controls="more-menu" onClick={() => setMore(!more)}><Icon name="more" /><span>{t('more')}</span>{waiting && <b className="badge dot" />}</button>;
  return <div className={`shell shell-${look}`}><a className="skip" href="#main" onClick={(e) => { e.preventDefault(); main.current?.focus(); }}>{t('skipToContent')}</a>
    <header className="topbar"><Link to={primary[0]!.to} className="brand"><Mark size={34} /><span>{t('appName')}</span></Link>
      {look === 'student' && <nav className="mainnav" aria-label={t('mainNav')}>{primary.map(link)}{toggle}</nav>}
      <div className="topbar-right">{header}{!online && !sync && <span className="sync sync-offline"><Icon name="offline" size={16} /><span>{t('offline')}</span></span>}<SyncLine />{bell && <Link to={bell.to} className="icon-btn" aria-label={`${t('notifications')}${bell.count ? ` (${bell.count})` : ''}`}><Icon name="bell" />{bell.count > 0 && <b className="badge">{bell.count}</b>}</Link>}</div></header>
    {look === 'mentor' && <nav className="sidebar" aria-label={t('mainNav')}>{primary.map(link)}<hr />{secondary.map(link)}</nav>}
    <main id="main" ref={main} tabIndex={-1}>{update && <Notice><p>{t('updateReady')}</p><Button small variant="primary" onClick={applyUpdate}>{t('updateNow')}</Button></Notice>}{children}</main>
    <nav className="bottombar" aria-label={t('mainNav')}>{primary.slice(0, 4).map((i) => link({ ...i, label: i.short ?? i.label }))}{toggle}</nav>
    {more && <div className="more-menu" id="more-menu" ref={menu}><nav aria-label={t('more')}>{primary.slice(4).map((i) => <span key={i.to} className="only-small">{link(i)}</span>)}{secondary.map(link)}</nav></div>}
  </div>;
}
