import { useCallback, useEffect, useState } from 'react';
import { useAccount } from '../../cloud/account.tsx';
import { CloudError, cloudConfigured, rpc, type Outcome } from '../../cloud/client.ts';
import { useOnline } from '../../app/pwa.ts';
import { useStudent } from '../../app/student.tsx';
import { Button, Confirm, DaySelect, Field, Notice, PageHead, Section, Toggle, useToast } from '../../components/ui.tsx';
import { addDays } from '../../domain/dates.ts';
import { AppStore, LOCAL_ACCOUNT } from '../../storage/store.ts';
import { fmtDateTime, t, tx } from '../../i18n/index.ts';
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
    <Section title={t('syncTitle')}><SyncLine full /></Section><MoveLocal /><Linking /><Privacy /><Section title={t('whatShared')}><ul className="facts"><li>{t('shared1')}</li><li>{t('shared2')}</li><li>{t('shared3')}</li><li>{t('shared4')}</li></ul><p className="muted small">{t('sharedCount', { n: data.attempts.length })}</p></Section><Security /></>;
}
/** Progress made before signing in stays separate until the learner chooses to add it. */
function MoveLocal() {
  const { content, store } = useStudent(), [n, setN] = useState(0), [toast, say] = useToast();
  useEffect(() => { let on = true; void AppStore.open(LOCAL_ACCOUNT, content).then(async (s) => { const mine = new Set(store.getData().attempts.map((a) => a.id)); if (on) setN(s.getData().attempts.filter((a) => !mine.has(a.id)).length); s.close(); }); return () => { on = false; }; }, [content, store]);
  const move = async () => { const s = await AppStore.open(LOCAL_ACCOUNT, content), d = s.getData(); await store.merge({ attempts: d.attempts, events: d.events, sessions: d.sessions, results: d.results, settings: s.settingRows().filter((r) => r.key !== 'settings'), cloud: null }, { enqueue: true }); s.close(); setN(0); say(t('moved')); };
  return <>{n > 0 && <Section title={t('moveTitle')}><p>{t('moveBody', { n })}</p><Button onClick={() => void move()}>{t('moveDo')}</Button></Section>}{toast}</>;
}
function Linking() {
  const account = useAccount(), online = useOnline(), me = account.me, links = me?.relationships.filter((r) => r.status !== 'revoked') ?? [], [toast, say] = useToast();
  const [code, setCode] = useState(''), [found, setFound] = useState<{ name: string } | null>(null), [consent, setConsent] = useState(false), [error, setError] = useState<string | null>(null), [guardian, setGuardian] = useState<{ pinSet: boolean; guardianName: string | null } | null>(null), [pin, setPin] = useState(''), [name, setName] = useState(''), [newPin, setNewPin] = useState(''), [ending, setEnding] = useState<string | null>(null);
  const status = useCallback(() => rpc<{ pinSet: boolean; guardianName: string | null }>('guardian_status').then(setGuardian, () => {}), []);
  useEffect(() => { if (online) void status(); }, [status, online]);
  const run = async (f: () => Promise<Outcome>, done?: (o: Outcome & { ok: true }) => void) => { setError(null); try { const r = await f(); if (!r.ok) setError(tx(`link_${r.reason}`)); else done?.(r); } catch (e) { setError(e instanceof CloudError && e.offline ? t('auth_network') : t('auth_unknown')); } };
  const invite = <><p>{t('linkLead')}</p>
      {!found ? <form className="inline-form" onSubmit={(e) => { e.preventDefault(); void run(() => rpc<Outcome>('preview_invitation', { p_code: code }), (o) => setFound({ name: o.mentorName ?? '' })); }}><Field label={t('inviteCode')} hint={t('inviteHint')}>{(p) => <input {...p} className="code" maxLength={20} autoComplete="off" autoCapitalize="characters" required value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />}</Field><Button type="submit" disabled={!online}>{t('checkCode')}</Button></form>
        : <div className="card"><p>{t('inviteFrom', { name: found.name || t('mentor') })}</p><ul className="facts"><li>{t('shared1')}</li><li>{t('shared2')}</li><li>{t('shared3')}</li></ul><Toggle label={t('consentText')} checked={consent} onChange={setConsent} />{me?.isMinor && <p className="muted">{t('minorNote')}</p>}<div className="runner-actions"><Button variant="primary" disabled={!consent || !online} onClick={() => void run(() => rpc<Outcome>('redeem_invitation', { p_code: code, p_consent: consent }), () => { setFound(null); setCode(''); setConsent(false); void account.refreshMe(); })}>{t('agreeLink')}</Button><Button variant="quiet" onClick={() => setFound(null)}>{t('cancel')}</Button></div></div>}</>;
  return <Section title={t('mentorLink')}>{!online && <Notice>{t('needsInternet')}</Notice>}
    {links.map((r) => <div key={r.id} className="card"><p><strong>{r.name || t('mentor')}</strong> — {t(`rel_${r.status}`)}</p><p className="muted small">{t('consentedAt', { at: fmtDateTime(r.consentedAt) })}{r.guardianApprovedAt && ` · ${t('approvedBy', { name: r.guardianName ?? '', at: fmtDateTime(r.guardianApprovedAt) })}`}</p>
      {r.status === 'pending_guardian' && guardian?.pinSet && <form className="inline-form" onSubmit={(e) => { e.preventDefault(); void run(() => rpc<Outcome>('approve_relationship', { p_id: r.id, p_pin: pin }), () => { setPin(''); void account.refreshMe(); say(t('linkActive')); }); }}><Field label={t('guardianPin')} hint={t('guardianPinHint', { name: guardian.guardianName ?? '' })}>{(p) => <input {...p} type="password" inputMode="numeric" autoComplete="off" required value={pin} onChange={(e) => setPin(e.target.value)} />}</Field><Button type="submit" variant="primary" disabled={!online}>{t('approve')}</Button></form>}
      <Button small variant="quiet" disabled={!online} onClick={() => setEnding(r.id)}>{t('endLink')}</Button></div>)}
    {links.length ? <details open={!!found}><summary>{t('addMentor')}</summary>{invite}</details> : invite}
    {error && <Notice tone="warn" role="alert">{error}</Notice>}
    {me?.isMinor && guardian && <details open={!guardian.pinSet && links.some((l) => l.status === 'pending_guardian')}><summary>{t('guardianTitle')}</summary><p>{t('guardianBody')}</p><form className="narrow-form" onSubmit={(e) => { e.preventDefault(); void run(() => rpc<Outcome>('set_guardian_pin', { p_guardian_name: name, p_pin: newPin, p_current_pin: guardian.pinSet ? pin : null }), () => { setNewPin(''); setPin(''); void status(); say(t('guardianSaved')); }); }}>
      <Field label={t('guardianName')}>{(p) => <input {...p} maxLength={80} autoComplete="off" required value={name} onChange={(e) => setName(e.target.value)} />}</Field>{guardian.pinSet && <Field label={t('currentPin')}>{(p) => <input {...p} type="password" inputMode="numeric" autoComplete="off" required value={pin} onChange={(e) => setPin(e.target.value)} />}</Field>}<Field label={t('newPin')} hint={t('newPinHint')}>{(p) => <input {...p} type="password" inputMode="numeric" autoComplete="off" pattern="[0-9]{6,12}" required value={newPin} onChange={(e) => setNewPin(e.target.value)} />}</Field><Button type="submit" disabled={!online}>{t('saveGuardian')}</Button></form></details>}
    <Confirm open={!!ending} danger title={t('endLink')} body={t('endLinkBody')} confirm={t('endLink')} onClose={() => setEnding(null)} onConfirm={() => void rpc('revoke_relationship', { p_id: ending }).then(() => { void account.refreshMe(); say(t('linkEnded')); }, () => setError(t('auth_network')))} />{toast}</Section>;
}
function Privacy() {
  const account = useAccount(), { store, today } = useStudent(), online = useOnline(), me = account.me, [toast, say] = useToast(), [days, setDays] = useState<string | null>(null), [before, setBefore] = useState(''), [ask, setAsk] = useState(false);
  return <Section title={t('retention')}><p>{t('retentionBody')}</p>
    <Field label={t('retentionLabel')}>{(p) => <select {...p} disabled={!online} value={String(me?.retentionDays ?? '')} onChange={(e) => setDays(e.target.value)}><option value="">{t('retentionForever')}</option>{[90, 180, 365, 730].map((d) => <option key={d} value={d}>{t('daysN', { n: d })}</option>)}</select>}</Field>
    <div className="inline-form"><Field label={t('deleteBefore')}>{(p) => <DaySelect id={p.id} days={[0, 7, 14, 30, 60, 90, 180, 365].map((n) => addDays(today, -n))} value={before} onChange={setBefore} />}</Field><Button variant="danger" disabled={!before || !online} onClick={() => setAsk(true)}>{t('deleteRecords')}</Button></div>
    <Confirm open={days !== null} danger={!!days} title={t('retention')} body={days ? t('retentionConfirm', { n: days }) : t('retentionOff')} confirm={t('confirm')} onClose={() => setDays(null)} onConfirm={() => void rpc('set_retention', { p_days: days ? Number(days) : null }).then(async () => { await account.refreshMe(); await account.sync?.sync(); say(t('savedWord')); }, () => say(t('auth_network')))} />
    <Confirm open={ask} danger title={t('deleteRecords')} body={t('deleteRecordsBody', { day: before })} confirm={t('deleteForever')} onClose={() => setAsk(false)} onConfirm={() => void rpc('delete_my_records', { p_before: before }).then(async () => { await store.prune(before); setBefore(''); say(t('recordsDeleted')); }, () => say(t('auth_network')))} />{toast}</Section>;
}
