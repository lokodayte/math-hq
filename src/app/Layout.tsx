import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { Icon, type IconName } from '../components/Icon.tsx';
import { Button, Notice } from '../components/ui.tsx';
import { useAccount } from '../cloud/account.tsx';
import { SyncLine } from '../features/auth/SyncLine.tsx';
import { t } from '../i18n/index.ts';
import { applyUpdate, useOnline, useUpdateReady } from './pwa.ts';

export interface NavItem { to: string; label: string; icon: IconName; badge?: number; end?: boolean }
export function Shell({ primary, secondary, bell, header, children }: { primary: NavItem[]; secondary: NavItem[]; bell?: { to: string; count: number }; header?: ReactNode; children: ReactNode }) {
  const { sync } = useAccount(), online = useOnline(), update = useUpdateReady(), { pathname } = useLocation(), [more, setMore] = useState(false), main = useRef<HTMLElement>(null), first = useRef(true);
  useEffect(() => {
    setMore(false);
    if (first.current) { first.current = false; return; }
    scrollTo(0, 0);
    // The new page's heading receives focus, as it would after a full page load.
    const id = setTimeout(() => main.current?.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true }), 30);
    return () => clearTimeout(id);
  }, [pathname]);
  const link = (i: NavItem) => <NavLink key={i.to} to={i.to} end={i.end} className={({ isActive }) => (isActive ? 'on' : '')}><Icon name={i.icon} /><span>{i.label}</span>{!!i.badge && <b className="badge" aria-label={t('unreadN', { n: i.badge })}>{i.badge}</b>}</NavLink>;
  return <div className="shell"><a className="skip" href="#main" onClick={(e) => { e.preventDefault(); main.current?.focus(); }}>{t('skipToContent')}</a>
    <header className="topbar"><Link to={primary[0]!.to} className="brand"><img src="./icon.svg" alt="" width={30} height={30} /><span>{t('appName')}</span></Link><div className="topbar-right">{header}{!online && !sync && <span className="sync sync-offline"><Icon name="offline" size={16} />{t('offline')}</span>}<SyncLine />{bell && <Link to={bell.to} className="icon-btn" aria-label={`${t('notifications')}${bell.count ? ` (${bell.count})` : ''}`}><Icon name="bell" />{bell.count > 0 && <b className="badge">{bell.count}</b>}</Link>}</div></header>
    <nav className="sidebar" aria-label={t('mainNav')}>{primary.map(link)}<hr />{secondary.map(link)}</nav>
    <main id="main" ref={main} tabIndex={-1}>{update && <Notice><p>{t('updateReady')}</p><Button small variant="primary" onClick={applyUpdate}>{t('updateNow')}</Button></Notice>}{children}</main>
    <nav className="bottombar" aria-label={t('mainNav')}>{primary.slice(0, 4).map(link)}<button type="button" aria-expanded={more} aria-controls="more-menu" onClick={() => setMore(!more)} className={more ? 'on' : ''}><Icon name="more" /><span>{t('more')}</span>{secondary.concat(primary.slice(4)).some((i) => i.badge) && <b className="badge dot" />}</button></nav>
    {more && <div className="more-sheet" id="more-menu" onClick={(e) => { if (e.target === e.currentTarget) setMore(false); }} onKeyDown={(e) => { if (e.key === 'Escape') setMore(false); }}><nav aria-label={t('more')}>{primary.slice(4).concat(secondary).map(link)}</nav></div>}
  </div>;
}
