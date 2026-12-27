import { useState } from 'react';
import { useStudent } from '../app/student.tsx';
import type { MessageKind } from '../domain/types.ts';
import { t, tx } from '../i18n/index.ts';
import { Button, Dialog, Field, Notice, useToast } from './ui.tsx';

export const QUICK_KINDS = ['dont-understand', 'need-help', 'want-review', 'ready-next'] as const satisfies MessageKind[];
export interface HelpTarget { lessonId?: string | null; questionId?: string | null; attemptId?: string | null; assignmentId?: string | null }
export function useSendMessage(): (kind: MessageKind, body: string, target?: HelpTarget) => void {
  const { store, mentor, userId } = useStudent();
  return (kind, body, target = {}) => {
    if (!mentor || !userId) return;
    store.addMessage({ id: crypto.randomUUID(), studentId: userId, mentorId: mentor.mentorId, senderId: userId, kind, body: body.trim().slice(0, 2000), lessonId: target.lessonId ?? null, questionId: target.questionId ?? null, attemptId: target.attemptId ?? null, assignmentId: target.assignmentId ?? null, createdAt: new Date().toISOString(), readAt: null });
    if (kind !== 'text') void store.event('help-requested', { lessonId: target.lessonId ?? null, questionId: target.questionId ?? null, data: { kind } });
  };
}
/** Shown only while a mentor is linked: without one there is nobody to receive the request. */
export function HelpButton(target: HelpTarget) {
  const { mentor } = useStudent();
  const [open, setOpen] = useState(false), [kind, setKind] = useState<MessageKind>('dont-understand'), [body, setBody] = useState('');
  const send = useSendMessage(), [toast, say] = useToast();
  if (!mentor) return null;
  return <><Button small variant="quiet" icon="messages" className="help-button" onClick={() => setOpen(true)}>{t('askMentor')}</Button>
    <Dialog open={open} title={t('askMentor')} onClose={() => setOpen(false)} actions={<Button variant="primary" icon="send" onClick={() => { send(kind, body, target); setBody(''); setOpen(false); say(navigator.onLine ? t('messageSent') : t('messageQueued')); }}>{t('send')}</Button>}>
      <div className="quick-kinds" role="group" aria-label={t('messageKind')}>{QUICK_KINDS.map((k) => <button key={k} type="button" aria-pressed={k === kind} onClick={() => setKind(k)}>{tx(`msg_${k}`)}</button>)}</div>
      <Field label={t('messageOptional')}>{(p) => <textarea {...p} rows={3} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} />}</Field>
      {(target.questionId || target.lessonId) && <Notice>{t(target.questionId ? 'attachedQuestion' : 'attachedLesson')}</Notice>}
    </Dialog>{toast}</>;
}
