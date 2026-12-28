import { useState } from 'react';
import { useStudent } from '../app/student.tsx';
import { canShare, type Drawing } from '../domain/drawing.ts';
import type { Relationship } from '../cloud/client.ts';
import type { MessageKind } from '../domain/types.ts';
import { t, tx } from '../i18n/index.ts';
import { Button, Dialog, Field, Notice, Toggle, useToast } from './ui.tsx';

export const QUICK_KINDS = ['dont-understand', 'need-help', 'want-review', 'ready-next'] as const satisfies MessageKind[];
export interface HelpTarget { lessonId?: string | null; questionId?: string | null; attemptId?: string | null; assignmentId?: string | null }
/** Drawings the learner chose to share, waiting for their message to reach the server. */
export interface PendingShare { messageId: string; drawing: Drawing }
export const SHARES = 'shares';
export function useSendMessage(): (mentorId: string, kind: MessageKind, body: string, target?: HelpTarget, drawing?: Drawing | null) => Promise<void> {
  const { store, mentors, userId } = useStudent();
  return async (mentorId, kind, body, target = {}, drawing = null) => {
    if (!userId || !mentors.some((m) => m.mentorId === mentorId)) return;
    const id = crypto.randomUUID();
    if (drawing) await store.setLocal(SHARES, [...((await store.getLocal<PendingShare[]>(SHARES)) ?? []), { messageId: id, drawing }]);
    store.addMessage({ id, studentId: userId, mentorId, senderId: userId, kind, body: body.trim().slice(0, 2000), lessonId: target.lessonId ?? null, questionId: target.questionId ?? null, attemptId: target.attemptId ?? null, assignmentId: target.assignmentId ?? null, createdAt: new Date().toISOString(), readAt: null });
    if (kind !== 'text') void store.event('help-requested', { lessonId: target.lessonId ?? null, questionId: target.questionId ?? null, data: { kind } });
  };
}
/** Mentors who have not entered a name yet are told apart by number. */
export const mentorName = (mentors: Relationship[], id: string) => { const i = mentors.findIndex((m) => m.mentorId === id); return mentors[i]?.name || (mentors.length > 1 && i >= 0 ? `${t('mentor')} ${i + 1}` : t('mentor')); };
/** Asks who should receive a message; with one mentor there is nothing to choose. */
export function MentorPicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const { mentors } = useStudent();
  return mentors.length < 2 ? null : <Field label={t('askWhom')}>{(p) => <select {...p} value={value} onChange={(e) => onChange(e.target.value)}>{mentors.map((m) => <option key={m.mentorId} value={m.mentorId}>{mentorName(mentors, m.mentorId)}</option>)}</select>}</Field>;
}
/** The chosen mentor, or the suggested one while nothing valid has been chosen. */
export function useRecipient(suggested?: string): [string, (id: string) => void] {
  const { mentors } = useStudent(), [chosen, choose] = useState(''), valid = (id?: string) => mentors.some((m) => m.mentorId === id);
  return [valid(chosen) ? chosen : valid(suggested) ? suggested! : mentors[0]?.mentorId ?? '', choose];
}
/** Shown only while a mentor is linked: without one there is nobody to receive the request. */
export function HelpButton({ drawing = null, ...target }: HelpTarget & { drawing?: Drawing | null }) {
  const { mentors, store } = useStudent(), [to, setTo] = useRecipient();
  const [open, setOpen] = useState(false), [kind, setKind] = useState<MessageKind>('dont-understand'), [body, setBody] = useState(''), [attach, setAttach] = useState(false), fits = !!drawing && canShare(drawing);
  const send = useSendMessage(), [toast, say] = useToast();
  if (!mentors.length) return null;
  return <><Button small variant="quiet" icon="messages" className="help-button" disabled={store.viewOnly} onClick={() => { setAttach(false); setOpen(true); }}>{t('askMentor')}</Button>
    <Dialog open={open} title={t('askMentor')} onClose={() => setOpen(false)} actions={<Button variant="primary" icon="send" onClick={() => { void send(to, kind, body, target, attach && fits ? drawing : null); setBody(''); setOpen(false); say(navigator.onLine ? t('messageSent') : t('messageQueued')); }}>{t('send')}</Button>}>
      <MentorPicker value={to} onChange={setTo} />
      <div className="quick-kinds" role="group" aria-label={t('messageKind')}>{QUICK_KINDS.map((k) => <button key={k} type="button" aria-pressed={k === kind} onClick={() => setKind(k)}>{tx(`msg_${k}`)}</button>)}</div>
      <Field label={t('messageOptional')}>{(p) => <textarea {...p} rows={3} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} />}</Field>
      {drawing && <Toggle label={t('padAttach')} hint={t(fits ? 'padAttachHint' : 'padTooBig')} checked={attach && fits} disabled={!fits} onChange={setAttach} />}
      {(target.questionId || target.lessonId) && <Notice>{t(target.questionId ? 'attachedQuestion' : 'attachedLesson')}</Notice>}
    </Dialog>{toast}</>;
}
