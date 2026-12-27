import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router';
import { fmtDayFull, t, tx, type Key } from '../i18n/index.ts';
import type { Status } from '../domain/mastery.ts';
import { Icon, type IconName } from './Icon.tsx';

type Variant = 'primary' | 'secondary' | 'quiet' | 'danger';
export function Button({ variant = 'secondary', icon, small, children, className = '', ...rest }: { variant?: Variant; icon?: IconName; small?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={`btn btn-${variant} ${small ? 'btn-small' : ''} ${className}`} {...rest}>{icon && <Icon name={icon} size={18} />}{children}</button>;
}
export function ButtonLink({ variant = 'secondary', icon, small, children, className = '', ...rest }: { variant?: Variant; icon?: IconName; small?: boolean } & LinkProps) {
  return <Link className={`btn btn-${variant} ${small ? 'btn-small' : ''} ${className}`} {...rest}>{icon && <Icon name={icon} size={18} />}{children}</Link>;
}
export function IconButton({ icon, label, size = 20, className = '', ...rest }: { icon: IconName; label: string; size?: number } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={`icon-btn ${className}`} aria-label={label} title={label} {...rest}><Icon name={icon} size={size} /></button>;
}

/** Sets the document title and moves focus to the heading after navigation, so a screen reader announces the new page. */
export function PageHead({ title, lead, children, back }: { title: ReactNode; lead?: ReactNode; children?: ReactNode; back?: { to: string; label: string } }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => { document.title = `${ref.current?.textContent ?? ''} · ${t('appName')}`; }, [title]);
  return <header className="page-head">
    {back && <Link className="back" to={back.to}><Icon name="left" size={16} />{back.label}</Link>}
    <div className="page-head-row"><h1 ref={ref} tabIndex={-1}>{title}</h1>{children && <div className="page-actions">{children}</div>}</div>
    {lead && <p className="lead">{lead}</p>}
  </header>;
}
export function Section({ title, children, actions, className = '', id }: { title?: ReactNode; children: ReactNode; actions?: ReactNode; className?: string; id?: string }) {
  const h = useId();
  return <section className={`section ${className}`} id={id} aria-labelledby={title ? h : undefined}>
    {title && <div className="section-head"><h2 id={h}>{title}</h2>{actions}</div>}{children}</section>;
}
export function Notice({ tone = 'info', children, icon, role }: { tone?: 'info' | 'warn' | 'good'; children: ReactNode; icon?: IconName; role?: string }) {
  return <div className={`notice notice-${tone}`} role={role}><Icon name={icon ?? (tone === 'warn' ? 'warn' : tone === 'good' ? 'check' : 'about')} size={18} /><div>{children}</div></div>;
}
export function Empty({ children, action }: { children: ReactNode; action?: ReactNode }) { return <div className="empty"><p>{children}</p>{action}</div>; }

export type NodeStatus = Status | 'notAssessed' | 'weakPrerequisite' | 'assigned' | 'insufficientContent';
export const STATUS_ICON: Record<NodeStatus, IconName> = {
  notStarted: 'ring', learning: 'half', needsPractice: 'review', practiced: 'dot', proficient: 'check', mastered: 'star', reviewDue: 'clock',
  notAssessed: 'ring', weakPrerequisite: 'warn', assigned: 'assignment', insufficientContent: 'minus',
};
export function StatusBadge({ status, label }: { status: NodeStatus; label?: string }) {
  return <span className={`status st-${status}`}><Icon name={STATUS_ICON[status]} size={14} />{label ?? tx(status)}</span>;
}
export function Meter({ value, max, label, tone = 'accent' }: { value: number; max: number; label: string; tone?: string }) {
  return <div className={`meter meter-${tone}`} role="progressbar" aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} aria-label={label}><span style={{ width: `${max ? Math.min(100, (value / max) * 100) : 0}%` }} /></div>;
}

export function Dialog({ open, title, onClose, children, actions, wide }: { open: boolean; title: string; onClose: () => void; children: ReactNode; actions?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), h = useId();
  useEffect(() => { const d = ref.current; if (!d) return; if (open && !d.open) d.showModal(); else if (!open && d.open) d.close(); }, [open]);
  return <dialog ref={ref} className={wide ? 'wide' : ''} aria-labelledby={h} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
    {open && <div className="dialog-body"><div className="dialog-head"><h2 id={h}>{title}</h2><IconButton icon="close" label={t('close')} onClick={onClose} /></div>{children}{actions && <div className="dialog-actions">{actions}</div>}</div>}
  </dialog>;
}
export function Confirm({ open, title, body, confirm, danger, onConfirm, onClose }: { open: boolean; title: string; body: ReactNode; confirm: string; danger?: boolean; onConfirm: () => void; onClose: () => void }) {
  return <Dialog open={open} title={title} onClose={onClose} actions={<><Button variant="quiet" onClick={onClose}>{t('cancel')}</Button><Button variant={danger ? 'danger' : 'primary'} onClick={() => { onClose(); onConfirm(); }}>{confirm}</Button></>}>{typeof body === 'string' ? <p>{body}</p> : body}</Dialog>;
}
export function Field({ label, hint, error, children }: { label: ReactNode; hint?: ReactNode; error?: ReactNode; children: (p: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }) => ReactNode }) {
  const id = useId();
  return <div className="field"><label htmlFor={id}>{label}</label>{children({ id, 'aria-describedby': hint || error ? `${id}-h` : undefined, 'aria-invalid': error ? true : undefined })}
    {(hint || error) && <p id={`${id}-h`} className={error ? 'field-error' : 'field-hint'} role={error ? 'alert' : undefined}>{error || hint}</p>}</div>;
}
/** A list of named days. The browser's own date field follows the browser's language, which is rarely Armenian. */
export function DaySelect({ days, value, onChange, ...rest }: { days: string[]; value: string; onChange: (day: string) => void; id?: string; 'aria-describedby'?: string }) {
  return <select {...rest} value={value} onChange={(e) => onChange(e.target.value)}><option value="">{t('choose')}</option>{days.map((d) => <option key={d} value={d}>{fmtDayFull(d)}</option>)}</select>;
}
export function Choice<T extends string | number>({ legend, value, options, onChange, hideLegend }: { legend: string; value: T | null; options: { value: T; label: ReactNode; note?: ReactNode }[]; onChange: (v: T) => void; hideLegend?: boolean }) {
  const name = useId();
  return <fieldset className="choice"><legend className={hideLegend ? 'sr-only' : ''}>{legend}</legend><div className="choice-row">
    {options.map((o) => <label key={o.value} className={o.value === value ? 'on' : ''}><input type="radio" name={name} checked={o.value === value} onChange={() => onChange(o.value)} /><span>{o.label}{o.note && <small>{o.note}</small>}</span></label>)}
  </div></fieldset>;
}
export function Toggle({ label, checked, onChange, hint, disabled }: { label: ReactNode; checked: boolean; onChange: (v: boolean) => void; hint?: ReactNode; disabled?: boolean }) {
  return <label className="toggle"><input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} /><span>{label}{hint && <small>{hint}</small>}</span></label>;
}
export function Tabs<T extends string>({ tabs, value, onChange, label }: { tabs: { id: T; label: ReactNode }[]; value: T; onChange: (id: T) => void; label: string }) {
  return <div className="tabs" role="group" aria-label={label}>{tabs.map((x) => <button key={x.id} type="button" aria-pressed={x.id === value} onClick={() => onChange(x.id)}>{x.label}</button>)}</div>;
}
/** Short confirmation that is announced politely and disappears on its own. */
export function useToast(): [ReactNode, (key: Key | string) => void] {
  const [msg, set] = useState<string | null>(null);
  useEffect(() => { if (!msg) return; const id = setTimeout(() => set(null), 4000); return () => clearTimeout(id); }, [msg]);
  return [<div className="toast-region" role="status" aria-live="polite" key="toast">{msg && <div className="toast"><Icon name="check" size={16} />{msg}</div>}</div>, set];
}
export function useNow(ms: number): Date {
  const [now, set] = useState(() => new Date());
  useEffect(() => { const id = setInterval(() => set(new Date()), ms); return () => clearInterval(id); }, [ms]);
  return now;
}
