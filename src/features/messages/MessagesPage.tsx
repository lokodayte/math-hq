import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useAccount } from '../../cloud/account.tsx';
import { rpc } from '../../cloud/client.ts';
import { Theirs, useStudent } from '../../app/student.tsx';
import { MathText } from '../../components/MathText.tsx';
import { mentorName, MentorPicker, QUICK_KINDS, useRecipient, useSendMessage } from '../../components/Help.tsx';
import { DrawingView } from '../../components/Scratchpad.tsx';
import { Button, Dialog, Empty, PageHead } from '../../components/ui.tsx';
import type { Content } from '../../data/content.ts';
import { readDrawing, type Drawing } from '../../domain/drawing.ts';
import type { Message, Notification, StudentData } from '../../domain/types.ts';
import { fmtDateTime, fmtDay, t, tx } from '../../i18n/index.ts';

export function Thread({ messages, me, names, timeZone, content, data, lessonPath, drawings, onWithdraw, actions, to }: { to?: (m: Message) => string; actions?: (m: Message) => ReactNode; messages: Message[]; me: string; names: (id: string) => string; timeZone?: string; drawings?: Set<string>; onWithdraw?: (id: string) => void; content: Content; data: StudentData; lessonPath: (id: string) => string }) {
  const end = useRef<HTMLLIElement>(null);
  useEffect(() => { void end.current?.scrollIntoView({ block: 'nearest' }); }, [messages.length]);
  return <ol className="thread" aria-label={t('messages')}>{messages.map((m) => { const q = m.questionId ? content.question.get(m.questionId) : null, a = m.attemptId ? data.attempts.find((x) => x.id === m.attemptId) : null;
    return <li key={m.id} className={m.senderId === me ? 'mine' : ''}><p className="muted small">{names(m.senderId)}{to && m.senderId === me && ` → ${to(m)}`} · {fmtDateTime(m.createdAt, timeZone)}</p>
      <div className="bubble">{m.kind !== 'text' && <p className="msg-kind">{tx(`msg_${m.kind}`)}</p>}{m.body && <p>{m.body}</p>}
        {(m.lessonId || q) && <div className="msg-ref">{m.lessonId && <Link to={lessonPath(m.lessonId)}>{content.lesson.get(m.lessonId)?.title}</Link>}{q && <p className="math-line"><MathText>{q.question}</MathText></p>}{a && <p>{t('answerWas')}{t('colon')}<strong>{a.answer || '—'}</strong></p>}</div>}{drawings?.has(m.id) && <SharedDrawing id={m.id} onWithdraw={onWithdraw} />}{actions?.(m)}</div></li>; })}<li ref={end} aria-hidden="true" className="thread-end" /></ol>;
}
/** Which messages of this learner carry a scratchpad page. The database answers only for people who may see it. */
export function useDrawings(studentId: string | null, key: number): [Set<string>, () => void] {
  const [ids, setIds] = useState<Set<string>>(new Set()), load = useCallback(() => { if (studentId && navigator.onLine) void rpc<string[]>('drawing_ids', { p_student: studentId }).then((x) => setIds(new Set(x)), () => {}); }, [studentId]);
  useEffect(load, [load, key]);
  return [ids, load];
}
function SharedDrawing({ id, onWithdraw }: { id: string; onWithdraw?: (id: string) => void }) {
  const [open, setOpen] = useState(false), [d, setD] = useState<Drawing | null | 'failed'>(null);
  const show = () => { setOpen(true); if (!d || d === 'failed') void rpc<unknown>('get_drawing', { p_message: id }).then((v) => setD(readDrawing(v) ?? 'failed'), () => setD('failed')); };
  return <div className="shared-drawing"><Button small icon="pad-pen" onClick={show}>{t('padShow')}</Button>{onWithdraw && <Button small variant="quiet" onClick={() => onWithdraw(id)}>{t('padWithdraw')}</Button>}
    <Dialog open={open} wide title={t('padShared')} onClose={() => setOpen(false)}>{d === 'failed' ? <p>{t('padUnavailable')}</p> : d ? <DrawingView items={d.items} label={t('padShared')} /> : <p className="muted">{t('loading')}</p>}</Dialog></div>;
}
export function Composer({ onSend, children }: { onSend: (text: string) => void; children?: ReactNode }) {
  const [text, setText] = useState('');
  return <form className="composer" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { onSend(text); setText(''); } }}>{children}<label className="sr-only" htmlFor="message">{t('writeMessage')}</label><textarea id="message" rows={2} maxLength={2000} value={text} placeholder={t('writeMessage')} onChange={(e) => setText(e.target.value)} /><Button type="submit" variant="primary" icon="send" disabled={!text.trim()}>{t('send')}</Button></form>;
}
export default function MessagesPage() {
  const { content, data, mentors, userId, store } = useStudent(), account = useAccount(), send = useSendMessage(), [drawings, reload] = useDrawings(userId, data.messages.length);
  // An answer goes to whoever wrote last, unless the learner picks someone else.
  const [to, setTo] = useRecipient(data.messages.at(-1)?.mentorId), only = mentors.length === 1 ? mentors[0]! : null;
  const unread = data.messages.filter((m) => m.senderId !== userId && !m.readAt).map((m) => m.id), key = unread.join();
  useEffect(() => { if (key && navigator.onLine && !store.viewOnly) void rpc('mark_read', { p_messages: key.split(','), p_notifications: [] }).then(() => account.sync?.sync(), () => {}); }, [key, account.sync, store]);
  const names = new Map(account.me?.relationships.map((r) => [r.mentorId, r.name]));
  return <><PageHead title={t('messages')} lead={only ? t('messagesLead', { name: only.name || t('mentor') }) : undefined} />
    {!mentors.length && <Empty>{t('noMentor')}</Empty>}
    {data.messages.length > 0 && userId && <Thread messages={data.messages} me={userId} names={(id) => (id === userId ? t('you') : names.get(id) || mentorName(mentors, id))} to={mentors.length > 1 ? (m) => names.get(m.mentorId) || mentorName(mentors, m.mentorId) : undefined} timeZone={data.settings.timeZone} drawings={drawings} onWithdraw={store.viewOnly ? undefined : (id) => void rpc('withdraw_drawing', { p_message: id }).then(reload, () => {})} content={content} data={data} lessonPath={(id) => `/lesson/${id}`} />}
    {mentors.length > 0 && <Theirs><MentorPicker value={to} onChange={setTo} /><div className="quick-kinds" role="group" aria-label={t('messageKind')}>{QUICK_KINDS.map((k) => <button key={k} type="button" onClick={() => void send(to, k, '')}>{tx(`msg_${k}`)}</button>)}</div><Composer onSend={(text) => void send(to, 'text', text)} /></Theirs>}</>;
}
/** Where a notification leads, and its text built from the stored kind rather than from server-supplied prose. */
export function notificationPath(n: Notification, mentorView?: string): string {
  const id = n.data.assignmentId as string | undefined;
  if (mentorView) return n.kind.startsWith('assignment') ? `${mentorView}/assignments` : ['message', 'help-requested'].includes(n.kind) ? `${mentorView}/messages` : n.kind.startsWith('link') ? '/mentor/settings' : `${mentorView}/overview`;
  if (n.kind.startsWith('assignment') && id) return `/assignment/${id}`;
  if (n.kind === 'plan-changed') return '/'; if (n.kind === 'graded') return '/mistakes';
  return n.kind.startsWith('link') ? '/account' : '/messages';
}
export function NotificationList({ items, onRead, path, names }: { items: Notification[]; onRead: (ids: string[]) => void; path: (n: Notification) => string; names?: (n: Notification) => string }) {
  const unread = items.filter((n) => !n.readAt);
  return <>{unread.length > 0 && <Button small variant="quiet" onClick={() => onRead(unread.map((n) => n.id))}>{t('markAllRead')}</Button>}
    {items.length ? <ul className="rows">{items.map((n) => <li key={n.id} className={n.readAt ? '' : 'unread'}><div><strong>{tx(`note_${n.kind}`)}</strong><span className="muted">{names && `${names(n)} · `}{fmtDateTime(n.createdAt)}{typeof n.data.dueOn === 'string' && ` · ${t('dueOn', { day: fmtDay(n.data.dueOn) })}`}</span></div><Link to={path(n)} onClick={() => { if (!n.readAt) onRead([n.id]); }}>{t('open')}</Link></li>)}</ul> : <Empty>{t('noNotifications')}</Empty>}</>;
}
export function NotificationsPage() {
  const { data } = useStudent(), account = useAccount();
  const read = (ids: string[]) => void rpc('mark_read', { p_messages: [], p_notifications: ids }).then(() => account.sync?.sync(), () => {});
  return <><PageHead title={t('notifications')} /><NotificationList items={data.notifications} onRead={read} path={(n) => notificationPath(n)} /></>;
}
