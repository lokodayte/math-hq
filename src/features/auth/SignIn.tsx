import { useState, type FormEvent, type ReactNode } from 'react';
import { useAccount } from '../../cloud/account.tsx';
import { Button, Field, Notice } from '../../components/ui.tsx';
import { t, tx, hasText } from '../../i18n/index.ts';

export const authError = (code: string) => tx(hasText(`auth_${code}`) ? `auth_${code}` : 'auth_unknown');
export const MIN_PASSWORD = 10;
function Frame({ title, children }: { title: string; children: ReactNode }) { return <main className="onboarding" id="main"><div className="onboard-card narrow"><p className="brand"><img src="./icon.svg" alt="" width={36} height={36} />{t('appName')}</p><h1>{title}</h1>{children}</div></main>; }
export function SignInPage() {
  const account = useAccount(), [mode, setMode] = useState<'in' | 'reset' | 'sent'>('in'), [email, setEmail] = useState(''), [password, setPassword] = useState(''), [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => { e.preventDefault(); setBusy(true); setError(null); const r = mode === 'in' ? await account.signIn(email, password) : await account.requestReset(email); setBusy(false); if (r) setError(authError(r)); else if (mode === 'reset') setMode('sent'); };
  if (mode === 'sent') return <Frame title={t('resetSent')}><p>{t('resetSentBody')}</p><Button onClick={() => setMode('in')}>{t('backToSignIn')}</Button></Frame>;
  return <Frame title={mode === 'in' ? t('signIn') : t('resetPassword')}><p>{mode === 'in' ? t('signInLead') : t('resetLead')}</p>
    <form onSubmit={(e) => void submit(e)}><Field label={t('email')}>{(p) => <input {...p} type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
      {mode === 'in' && <Field label={t('password')}>{(p) => <input {...p} type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>}
      {error && <Notice tone="warn" role="alert">{error}</Notice>}<Button type="submit" variant="primary" className="btn-big" disabled={busy}>{busy ? t('wait') : mode === 'in' ? t('signInDo') : t('sendReset')}</Button></form>
    <p><button type="button" className="link" onClick={() => { setMode(mode === 'in' ? 'reset' : 'in'); setError(null); }}>{mode === 'in' ? t('forgot') : t('backToSignIn')}</button></p>
    <hr /><p className="muted">{t('noRegistration')}</p><Button onClick={account.useWithoutAccount}>{t('withoutAccount')}</Button><p className="muted small">{t('withoutAccountNote')}</p></Frame>;
}
export function MfaPage() {
  const account = useAccount(), [code, setCode] = useState(''), [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  return <Frame title={t('mfaTitle')}><p>{t('mfaLead')}</p><form onSubmit={(e) => { e.preventDefault(); setBusy(true); void account.verifyMfa(code).then((r) => { setBusy(false); setError(r ? authError(r) : null); }); }}>
    <Field label={t('mfaCode')} error={error}>{(p) => <input {...p} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" required value={code} onChange={(e) => setCode(e.target.value)} />}</Field><Button type="submit" variant="primary" disabled={busy}>{t('confirm')}</Button></form><p><button type="button" className="link" onClick={() => void account.signOut()}>{t('signOut')}</button></p></Frame>;
}
export function PasswordForm({ onDone }: { onDone?: () => void }) {
  const account = useAccount(), [a, setA] = useState(''), [b, setB] = useState(''), [error, setError] = useState<string | null>(null);
  return <form className="narrow-form" onSubmit={(e) => { e.preventDefault(); if (a.length < MIN_PASSWORD) { setError(t('auth_weak_password')); return; } if (a !== b) { setError(t('passwordMismatch')); return; } void account.setPassword(a).then((r) => { setError(r ? authError(r) : null); if (!r) { setA(''); setB(''); onDone?.(); } }); }}>
    <Field label={t('newPassword')} hint={t('passwordHint', { n: MIN_PASSWORD })}>{(p) => <input {...p} type="password" autoComplete="new-password" required value={a} onChange={(e) => setA(e.target.value)} />}</Field><Field label={t('repeatPassword')} error={error}>{(p) => <input {...p} type="password" autoComplete="new-password" required value={b} onChange={(e) => setB(e.target.value)} />}</Field><Button type="submit" variant="primary">{t('savePassword')}</Button></form>;
}
export function RecoveryPage() { return <Frame title={t('newPassword')}><PasswordForm /></Frame>; }
export function NoProfilePage() { const account = useAccount(); return <Frame title={t('noProfile')}><p>{t('noProfileBody')}</p><Button onClick={() => void account.signOut()}>{t('signOut')}</Button></Frame>; }
