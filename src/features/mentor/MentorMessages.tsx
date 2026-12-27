import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { Choice, Empty, Field, Notice, PageHead } from '../../components/ui.tsx';
import type { MessageKind } from '../../domain/types.ts';
import { t, tx } from '../../i18n/index.ts';
import { Composer, Thread } from '../messages/MessagesPage.tsx';
import { useMentor } from './context.tsx';

export function MentorMessagesPage() {
  const { content, data, me, name, base, send, markRead } = useMentor(), state = useLocation().state as { kind?: MessageKind; lessonId?: string } | null, [kind, setKind] = useState<MessageKind>(state?.kind ?? 'text'), [lesson, setLesson] = useState(state?.lessonId ?? ''), [note, setNote] = useState('');
  const mine = data.messages.filter((m) => m.mentorId === me.userId), unread = mine.filter((m) => m.senderId !== me.userId && !m.readAt).map((m) => m.id).join();
  useEffect(() => { if (unread) void markRead(unread.split(',')).catch(() => {}); }, [unread]); // eslint-disable-line react-hooks/exhaustive-deps -- runs once per new unread set
  return <><PageHead title={t('m.messages')} lead={t('messagesLead', { name })} />{mine.length ? <Thread messages={mine} me={me.userId} names={(id) => (id === me.userId ? t('you') : name)} content={content} data={data} lessonPath={(id) => `${base}/map?lesson=${id}`} /> : <Empty>{t('m.noMessages')}</Empty>}
    <Choice legend={t('messageKind')} value={kind} onChange={setKind} options={(['text', 'encouragement', 'instruction'] as const).map((k) => ({ value: k, label: tx(`msg_${k}`) }))} /><Field label={t('m.aboutTopic')}>{(p) => <select {...p} value={lesson} onChange={(e) => setLesson(e.target.value)}><option value="">{t('noSchoolTopic')}</option>{content.lessons.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}</select>}</Field>
    <Composer onSend={(text) => void send(kind, text, { lessonId: lesson || null }).then(() => { setNote(''); setLesson(''); }, () => setNote(t('m.failed')))} />{note && <Notice tone="warn" role="alert">{note}</Notice>}</>;
}
