import { useCallback, useEffect, useState } from 'react';
import { useMentorTheme } from '../../app/theme.ts';
import { useAccount } from '../../cloud/account.tsx';
import { rpc, type Invitation, type StudentSummary } from '../../cloud/client.ts';
import { Button, Choice, Confirm, Field, Notice, PageHead, Section } from '../../components/ui.tsx';
import type { InterventionRules } from '../../domain/analytics.ts';
import { DEFAULT_INTERVENTION_RULES } from '../../domain/analytics.ts';
import { isValidTimeZone } from '../../domain/dates.ts';
import { fmtDateTime, t } from '../../i18n/index.ts';
import { Security } from '../auth/Security.tsx';
import { loadRules, saveRules } from './context.tsx';

export function MentorSettingsPage({ students, onChange }: { students: StudentSummary[]; onChange: () => void }) {
  const [theme, setTheme] = useMentorTheme(), account = useAccount(), me = account.me!, [name, setName] = useState(me.displayName), [zone, setZone] = useState(me.timeZone), [note, setNote] = useState(''), [invites, setInvites] = useState<Invitation[]>([]), [label, setLabel] = useState(''), [code, setCode] = useState<{ code: string; expiresAt: string } | null>(null), [end, setEnd] = useState<StudentSummary | null>(null), [rules, setRules] = useState(() => loadRules(me.userId));
  const load = useCallback(() => rpc<Invitation[]>('list_invitations').then(setInvites, () => {}), []);
  useEffect(() => { void load(); }, [load]);
  const run = (p: Promise<unknown>) => void p.then(() => setNote(t('savedWord')), () => setNote(t('m.failed'))), profile = (locale: 'hy' | 'en') => run(rpc('update_profile', { p_display_name: name.trim(), p_locale: locale, p_time_zone: zone }).then(() => account.refreshMe()));
  const rule = (k: keyof InterventionRules, min: number, max: number, share = false) => <Field key={k} label={t(`m.rule_${k}`)}>{(p) => <input {...p} type="number" min={min} max={max} value={share ? Math.round(rules[k] * 100) : rules[k]} onChange={(e) => { const v = Math.min(max, Math.max(min, Number(e.target.value) || min)), next = { ...rules, [k]: share ? v / 100 : v }; setRules(next); saveRules(me.userId, next); }} />}</Field>;
  const state = (i: Invitation) => (i.revokedAt ? t('m.inviteRevoked') : i.usedAt ? t('m.inviteUsed') : i.expiresAt < new Date().toISOString() ? t('m.inviteExpired') : t('m.inviteOpen', { at: fmtDateTime(i.expiresAt) }));
  return <><PageHead title={t('m.settings')} /><p role="status">{note}</p>
    <Section title={t('m.profile')}><Choice legend={t('m.language')} value={me.locale} onChange={profile} options={[{ value: 'hy', label: t('m.lang_hy') }, { value: 'en', label: t('m.lang_en') }]} /><Choice legend={t('theme')} value={theme} onChange={setTheme} options={[{ value: 'light', label: t('themeLight') }, { value: 'dark', label: t('themeDark') }, { value: 'system', label: t('themeSystem') }]} /><div className="form-grid"><Field label={t('m.yourName')} hint={t('m.yourNameHint')}>{(p) => <input {...p} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />}</Field><Field label={t('timeZone')} hint={t('m.zoneHint')} error={isValidTimeZone(zone) ? undefined : t('m.badZone')}>{(p) => <input {...p} value={zone} onChange={(e) => setZone(e.target.value)} />}</Field></div><Button disabled={!isValidTimeZone(zone) || !name.trim()} onClick={() => profile(me.locale)}>{t('m.saveChanges')}</Button></Section>
    <Section title={t('m.students')}>{students.length > 0 && <ul className="rows">{students.map((s) => <li key={s.studentId}><div><strong>{s.displayName || t('m.student')}</strong><span className="muted">{s.status === 'active' ? t('rel_active') : t('rel_pending_guardian')}</span></div><Button small onClick={() => setEnd(s)}>{t('endLink')}</Button></li>)}</ul>}
      <h3>{t('m.inviteStudent')}</h3><p className="lead">{t('m.inviteLead')}</p><div className="inline-form"><div className="field"><label htmlFor="invite">{t('m.inviteLabel')}</label><input id="invite" maxLength={60} value={label} onChange={(e) => setLabel(e.target.value)} /></div><Button variant="primary" onClick={() => void rpc<{ code: string; expiresAt: string }>('create_invitation', { p_label: label.trim(), p_hours: 72 }).then((r) => { setCode(r); setLabel(''); void load(); }, () => setNote(t('m.failed')))}>{t('m.createCode')}</Button></div>
      {code && <Notice tone="good"><p>{t('m.codeOnce')}</p><p className="code" data-testid="invite-code" style={{ fontSize: '1.5rem' }}>{code.code}</p><p className="small">{t('m.inviteOpen', { at: fmtDateTime(code.expiresAt) })}</p></Notice>}
      {invites.length > 0 && <ul className="rows">{invites.map((i) => <li key={i.id}><div><strong>{i.label || t('inviteCode')}</strong><span className="muted">{state(i)}</span></div>{!i.usedAt && !i.revokedAt && i.expiresAt > new Date().toISOString() && <Button small onClick={() => run(rpc('revoke_invitation', { p_id: i.id }).then(load))}>{t('m.revokeInvite')}</Button>}</li>)}</ul>}</Section>
    <Section title={t('m.rules')}><p className="lead">{t('m.rulesLead')}</p><div className="form-grid">{rule('failures', 2, 10)}{rule('hintShare', 20, 100, true)}{rule('accuracyDrop', 5, 80, true)}{rule('absentDays', 1, 30)}{rule('overdueDays', 1, 30)}{rule('minSample', 3, 50)}</div><Button small variant="quiet" onClick={() => { setRules(DEFAULT_INTERVENTION_RULES); saveRules(me.userId, DEFAULT_INTERVENTION_RULES); }}>{t('m.rulesDefault')}</Button></Section>
    <Security requireMfa />
    <Confirm open={!!end} title={t('endLink')} body={t('m.endBody', { name: end?.displayName || t('m.student') })} confirm={t('endLink')} danger onClose={() => setEnd(null)} onConfirm={() => { run(rpc('revoke_relationship', { p_id: end!.relationshipId }).then(onChange)); setEnd(null); }} /></>;
}
