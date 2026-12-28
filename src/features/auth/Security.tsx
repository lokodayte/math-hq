import { useCallback, useEffect, useState } from 'react';
import { useAccount } from '../../cloud/account.tsx';
import { CloudError, rpc, supabase } from '../../cloud/client.ts';
import { useOnline } from '../../app/pwa.ts';
import { Button, Confirm, Dialog, Field, Notice, Section, useToast } from '../../components/ui.tsx';
import { download } from '../../storage/transfer.ts';
import { t } from '../../i18n/index.ts';
import { authError, PasswordForm } from './SignIn.tsx';

/** Password, second factor, sign-out and account deletion are identical for both roles. */
export function Security({ requireMfa }: { requireMfa?: boolean }) {
  const account = useAccount(), online = useOnline(), [toast, say] = useToast();
  const [factors, setFactors] = useState<{ id: string }[] | null>(null), [enroll, setEnroll] = useState<{ id: string; qr: string; secret: string } | null>(null), [code, setCode] = useState(''), [error, setError] = useState<string | null>(null), [ask, setAsk] = useState<'out' | 'all' | 'delete' | null>(null), [pending, setPending] = useState(0), [typed, setTyped] = useState('');
  const load = useCallback(async () => { const { data } = await supabase!.auth.mfa.listFactors(); setFactors(data?.totp ?? []); }, []);
  useEffect(() => { if (online) void load(); }, [load, online]);
  const begin = async () => {
    setError(null);
    // An abandoned setup leaves an unverified factor behind, which would block a new one with the same name.
    const { data: old } = await supabase!.auth.mfa.listFactors();
    for (const f of old?.all ?? []) if (f.status !== 'verified') await supabase!.auth.mfa.unenroll({ factorId: f.id });
    const { data, error: e } = await supabase!.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'math-hq' });
    if (e) setError(authError(e.code ?? 'unknown')); else setEnroll({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
  };
  const verify = async () => { const { error: e } = await supabase!.auth.mfa.challengeAndVerify({ factorId: enroll!.id, code: code.trim() }); if (e) { setError(authError(e.code ?? 'unknown')); return; } setEnroll(null); setCode(''); setError(null); await load(); await account.refreshMe(); say(t('mfaOn')); };
  const leave = async (kind: 'out' | 'all') => { if (account.sync) { await account.sync.sync().catch(() => {}); setPending((await account.store!.outboxCounts()).pending); } setAsk(kind); };
  const remove = async () => { try { await rpc('delete_my_account', { p_email: typed.trim() }); setAsk(null); await account.signOut(); } catch (e) { setError(e instanceof CloudError && /recent/.test(e.message) ? t('deleteNeedsLogin') : e instanceof CloudError && e.offline ? t('auth_network') : t('deleteFailed')); } };
  return <><Section title={t('securityTitle')}><p>{t('signedInAs')} <strong>{account.email || account.me?.displayName}</strong></p>
      <h3>{t('mfaTitle')}</h3>{requireMfa && factors?.length === 0 && <Notice tone="warn">{t('mfaRequired')}</Notice>}{factors === null ? <p className="muted">{t('loading')}</p> : factors.length ? <><p>{t('mfaIsOn')}</p>{!requireMfa && <Button small onClick={() => void supabase!.auth.mfa.unenroll({ factorId: factors[0]!.id }).then(load)}>{t('mfaRemove')}</Button>}</> : <><p>{t('mfaWhy')}</p><Button onClick={() => void begin()}>{t('mfaSetup')}</Button></>}
      {error && !enroll && ask !== 'delete' && <Notice tone="warn" role="alert">{error}</Notice>}
      <details><summary>{t('changePassword')}</summary><PasswordForm onDone={() => say(t('passwordChanged'))} /></details>
      <div className="runner-actions"><Button icon="logout" onClick={() => void leave('out')}>{t('signOut')}</Button><Button variant="quiet" onClick={() => void leave('all')}>{t('signOutAll')}</Button></div></Section>
    <Section title={t('accountData')}><p>{t('accountDataBody')}</p><div className="runner-actions"><Button icon="download" disabled={!online} onClick={() => void Promise.all([rpc<object>('export_my_data'), rpc<unknown[]>('export_my_drawings')]).then(([d, sharedDrawings]) => download(`math-hq-export-account-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ ...d, sharedDrawings }, null, 1), 'application/json')).catch(() => say(t('auth_network')))}>{t('exportAccount')}</Button><Button variant="danger" disabled={!online} onClick={() => { setTyped(''); setError(null); setAsk('delete'); }}>{t('deleteAccount')}</Button></div></Section>
    <Dialog open={!!enroll} title={t('mfaSetup')} onClose={() => setEnroll(null)} actions={<Button variant="primary" onClick={() => void verify()}>{t('confirm')}</Button>}>{enroll && <><p>{t('mfaScan')}</p><img className="qr" src={enroll.qr} alt={t('mfaQr')} width={180} height={180} /><p>{t('mfaSecret')} <code className="secret">{enroll.secret}</code></p><Field label={t('mfaCode')} error={error}>{(p) => <input {...p} inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} />}</Field></>}</Dialog>
    <Confirm open={ask === 'out' || ask === 'all'} danger={pending > 0} title={ask === 'all' ? t('signOutAll') : t('signOut')} body={<>{pending > 0 && <Notice tone="warn">{t('signOutPending', { n: pending })}</Notice>}<p>{t('signOutBody')}</p></>} confirm={pending > 0 ? t('signOutAnyway') : t('signOut')} onClose={() => setAsk(null)} onConfirm={() => void account.signOut(ask === 'all' ? 'global' : 'local')} />
    <Dialog open={ask === 'delete'} title={t('deleteAccount')} onClose={() => setAsk(null)} actions={<><Button variant="quiet" onClick={() => setAsk(null)}>{t('cancel')}</Button><Button variant="danger" disabled={!typed.trim()} onClick={() => void remove()}>{t('deleteForever')}</Button></>}><Notice tone="warn">{t('deleteBody')}</Notice><Field label={t('typeEmail')} error={error}>{(p) => <input {...p} type="email" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />}</Field></Dialog>{toast}</>;
}
