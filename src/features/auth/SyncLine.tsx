import { useSyncExternalStore } from 'react';
import { useAccount } from '../../cloud/account.tsx';
import type { SyncStatus } from '../../cloud/sync.ts';
import { Icon } from '../../components/Icon.tsx';
import { Button } from '../../components/ui.tsx';
import { fmtDateTime, t } from '../../i18n/index.ts';

const NONE: SyncStatus = { state: 'idle', pending: 0, rejected: 0, lastSyncAt: null, live: false };
export function useSyncStatus(): SyncStatus { const { sync } = useAccount(); return useSyncExternalStore(sync?.subscribe ?? (() => () => {}), () => sync?.getStatus() ?? NONE); }
export function SyncLine({ full }: { full?: boolean }) {
  const { sync, status } = useAccount(), s = useSyncStatus();
  if (!sync) return null;
  const expired = status === 'expired' || s.state === 'signed-out';
  const text = expired ? t('sync_signedOut') : s.state === 'offline' ? (s.pending ? t('sync_offlinePending', { n: s.pending }) : t('offline')) : s.state === 'error' ? t('sync_error') : s.state === 'syncing' || s.pending ? t('sync_syncing') : t('sync_done');
  return <div className={`sync sync-${expired ? 'error' : s.state}`} role="status"><Icon name={s.state === 'offline' ? 'offline' : s.state === 'error' || expired ? 'warn' : s.state === 'syncing' ? 'sync' : 'check'} size={16} /><span>{text}</span>
    {full && <><p className="muted small">{s.lastSyncAt ? t('lastSync', { at: fmtDateTime(s.lastSyncAt) }) : t('neverSynced')}{s.pending > 0 && ` · ${t('pendingN', { n: s.pending })}`}{s.rejected > 0 && ` · ${t('rejectedN', { n: s.rejected })}`}</p><Button small icon="sync" onClick={() => void sync.sync()}>{t('syncNow')}</Button></>}</div>;
}
