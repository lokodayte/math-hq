import { useEffect, useState } from 'react';
import { useAccount } from '../../cloud/account.tsx';
import { cloudConfigured, rpc } from '../../cloud/client.ts';
import { useOnline } from '../../app/pwa.ts';
import { useStudent } from '../../app/student.tsx';
import { Button, Confirm, DaySelect, Field, Notice, PageHead, Section, useToast } from '../../components/ui.tsx';
import { mentorName } from '../../components/Help.tsx';
import { addDays } from '../../domain/dates.ts';
import { AppStore, LOCAL_ACCOUNT } from '../../storage/store.ts';
import { t } from '../../i18n/index.ts';
import { Security } from './Security.tsx';
import { SyncLine } from './SyncLine.tsx';

export default function AccountPage() {
  const account = useAccount();
  if (account.mode === 'local') return <><PageHead title={t('account')} /><Section><p>{cloudConfigured ? t('localModeCloud') : t('localModeOnly')}</p>{cloudConfigured && <Button variant="primary" onClick={account.openSignIn}>{t('signIn')}</Button>}</Section></>;
  return <CloudAccount />;
}
function CloudAccount() {
  const account = useAccount(), { data } = useStudent();
  return <><PageHead title={t('account')} />{account.status === 'expired' && <Notice tone="warn"><p>{t('sessionExpired')}</p><Button small onClick={account.openSignIn}>{t('signIn')}</Button></Notice>}
    <Section title={t('syncTitle')}><SyncLine full /></Section><MoveLocal /><Linking /><Privacy /><Section title={t('whatShared')}><ul className="facts"><li>{t('shared1')}</li><li>{t('shared2')}</li><li>{t('sharedView')}</li><li>{t('shared3')}</li><li>{t('shared4')}</li></ul><p className="muted small">{t('sharedCount', { n: data.attempts.length })}</p></Section><Security /></>;
}
/** Progress made before signing in stays separate until the learner chooses to add it. */
function MoveLocal() {
  const { content, store } = useStudent(), [n, setN] = useState(0), [toast, say] = useToast();
  useEffect(() => { let on = true; void AppStore.open(LOCAL_ACCOUNT, content).then(async (s) => { const mine = new Set(store.getData().attempts.map((a) => a.id)); if (on) setN(s.getData().attempts.filter((a) => !mine.has(a.id)).length); s.close(); }); return () => { on = false; }; }, [content, store]);
  const move = async () => { const s = await AppStore.open(LOCAL_ACCOUNT, content), d = s.getData(); await store.merge({ attempts: d.attempts, events: d.events, sessions: d.sessions, results: d.results, settings: s.settingRows().filter((r) => r.key !== 'settings'), cloud: null }, { enqueue: true }); s.close(); setN(0); say(t('moved')); };
  return <>{n > 0 && <Section title={t('moveTitle')}><p>{t('moveBody', { n })}</p><Button onClick={() => void move()}>{t('moveDo')}</Button></Section>}{toast}</>;
}
/** Links are made by the project owner in the database; the learner always sees who has access and can end it. */
function Linking() {
  const account = useAccount(), online = useOnline(), links = account.me?.relationships.filter((r) => r.status === 'active') ?? [], [toast, say] = useToast(), [ending, setEnding] = useState<string | null>(null);
  return <Section title={t('yourMentors')}>{!links.length && <p className="muted">{t('noMentor')}</p>}
    {links.length > 0 && <ul className="rows">{links.map((r) => <li key={r.id}><div><strong>{mentorName(links, r.mentorId)}</strong><span className="muted">{t('rel_active')}</span></div><Button small variant="quiet" disabled={!online} onClick={() => setEnding(r.id)}>{t('endLink')}</Button></li>)}</ul>}
    <Confirm open={!!ending} danger title={t('endLink')} body={t('endLinkBody')} confirm={t('endLink')} onClose={() => setEnding(null)} onConfirm={() => void rpc('revoke_relationship', { p_id: ending }).then(() => { void account.refreshMe(); say(t('linkEnded')); }, () => say(t('auth_network')))} />{toast}</Section>;
}
function Privacy() {
  const account = useAccount(), { store, today } = useStudent(), online = useOnline(), me = account.me, [toast, say] = useToast(), [days, setDays] = useState<string | null>(null), [before, setBefore] = useState(''), [ask, setAsk] = useState(false);
  return <Section title={t('retention')}><p>{t('retentionBody')}</p>
    <Field label={t('retentionLabel')}>{(p) => <select {...p} disabled={!online} value={String(me?.retentionDays ?? '')} onChange={(e) => setDays(e.target.value)}><option value="">{t('retentionForever')}</option>{[90, 180, 365, 730].map((d) => <option key={d} value={d}>{t('daysN', { n: d })}</option>)}</select>}</Field>
    <div className="inline-form"><Field label={t('deleteBefore')}>{(p) => <DaySelect id={p.id} days={[0, 7, 14, 30, 60, 90, 180, 365].map((n) => addDays(today, -n))} value={before} onChange={setBefore} />}</Field><Button variant="danger" disabled={!before || !online} onClick={() => setAsk(true)}>{t('deleteRecords')}</Button></div>
    <Confirm open={days !== null} danger={!!days} title={t('retention')} body={days ? t('retentionConfirm', { n: days }) : t('retentionOff')} confirm={t('confirm')} onClose={() => setDays(null)} onConfirm={() => void rpc('set_retention', { p_days: days ? Number(days) : null }).then(async () => { await account.refreshMe(); await account.sync?.sync(); say(t('savedWord')); }, () => say(t('auth_network')))} />
    <Confirm open={ask} danger title={t('deleteRecords')} body={t('deleteRecordsBody', { day: before })} confirm={t('deleteForever')} onClose={() => setAsk(false)} onConfirm={() => void rpc('delete_my_records', { p_before: before }).then(async () => { await store.prune(before); setBefore(''); say(t('recordsDeleted')); }, () => say(t('auth_network')))} />{toast}</Section>;
}
