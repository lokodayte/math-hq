import { createContext, useContext, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { useAccount } from '../../cloud/account.tsx';
import { rpc, type Me } from '../../cloud/client.ts';
import type { MentorStore, MentorView } from '../../cloud/mentorStore.ts';
import type { Content } from '../../data/content.ts';
import { dayOf } from '../../domain/dates.ts';
import { DEFAULT_INTERVENTION_RULES, type InterventionRules } from '../../domain/analytics.ts';
import { deriveProgress, type LessonState, type Progress, weakPrerequisites } from '../../domain/mastery.ts';
import { chooseFocus, effectivePrefs } from '../../domain/planner.ts';
import type { Assignment, MessageKind, StudentData } from '../../domain/types.ts';
import type { NodeStatus } from '../../components/ui.tsx';
import { useNow } from '../../components/ui.tsx';
import type { HelpTarget } from '../../components/Help.tsx';
import { t } from '../../i18n/index.ts';

export interface Mentor {
  content: Content; store: MentorStore; view: MentorView; data: StudentData; progress: Progress; today: string; now: Date; me: Me; name: string; base: string; focus: string | null; rules: InterventionRules;
  status: (id: string) => NodeStatus;
  saveAssignment: (a: Assignment) => Promise<void>; send: (kind: MessageKind, body: string, target?: HelpTarget) => Promise<void>; markRead: (messages: string[], notifications?: string[]) => Promise<void>;
}
const Ctx = createContext<Mentor | null>(null);
export const useMentor = () => { const m = useContext(Ctx); if (!m) throw new Error('MentorProvider missing'); return m; };

const rulesKey = (id: string) => `math-hq-rules:${id}`;
export function loadRules(id: string): InterventionRules { try { return { ...DEFAULT_INTERVENTION_RULES, ...(JSON.parse(localStorage.getItem(rulesKey(id)) ?? '{}') as Partial<InterventionRules>) }; } catch { return DEFAULT_INTERVENTION_RULES; } }
export const saveRules = (id: string, r: InterventionRules) => localStorage.setItem(rulesKey(id), JSON.stringify(r));

/** Ten states for the mentor. What needs action comes before what is merely in progress. */
export function mentorStatus(content: Content, s: LessonState, states: Map<string, LessonState>, assigned: Set<string>): NodeStatus {
  if (s.base === 'needsPractice') return 'needsPractice';
  if (s.status === 'reviewDue') return 'reviewDue';
  if (assigned.has(s.lessonId)) return 'assigned';
  if (s.base === 'mastered' || s.base === 'proficient') return s.base;
  if (s.base !== 'notStarted' && weakPrerequisites(content, states, s.lessonId).length) return 'weakPrerequisite';
  if (s.base === 'practiced') return s.insufficient ? 'insufficientContent' : 'practiced';
  if (s.base === 'learning') return 'learning';
  return s.diagnostic.total ? 'notStarted' : 'notAssessed';
}
export function MentorProvider({ content, store, me, studentId, children }: { content: Content; store: MentorStore; me: Me; studentId: string; children: ReactNode }) {
  const account = useAccount(), view = useSyncExternalStore(store.subscribe, store.getView), now = useNow(30_000), { data } = view, today = dayOf(now, data.settings.timeZone);
  const progress = useMemo(() => deriveProgress(content, data.attempts, data.events, today), [content, data.attempts, data.events, today]);
  const value = useMemo<Mentor>(() => {
    const done = new Set(data.assignmentProgress.filter((p) => p.completedAt).map((p) => p.assignmentId)), assigned = new Set(data.assignments.filter((a) => a.status === 'active' && !done.has(a.id)).flatMap((a) => a.lessonIds));
    const push = async (item: Record<string, unknown> & { id: string }) => { const r = await rpc<{ results: { status: string; error: string | null }[] }>('sync_push', { p_device: `mentor-${me.userId}`, p_items: [{ id: item.id, kind: 'message', data: item }] }); if (r.results[0]?.status === 'rejected') throw new Error(r.results[0].error ?? 'rejected'); };
    return {
      content, store, view, data, progress, today, now, me, name: view.displayName || data.settings.nickname || t('m.student'), base: `/mentor/${studentId}`, rules: loadRules(me.userId),
      focus: chooseFocus(content, progress.states, data.settings, effectivePrefs(data.settings, data.plan, today))?.lessonId ?? null, status: (id) => mentorStatus(content, progress.states.get(id)!, progress.states, assigned),
      saveAssignment: async (a) => { await rpc('save_assignment', { p: a }); await store.refresh(); },
      send: async (kind, body, target = {}) => { await push({ id: crypto.randomUUID(), studentId, mentorId: me.userId, kind, body: body.trim(), lessonId: target.lessonId ?? null, questionId: target.questionId ?? null, attemptId: target.attemptId ?? null, assignmentId: target.assignmentId ?? null, createdAt: new Date().toISOString() }); await store.refresh(); },
      markRead: async (messages, notifications = []) => { await rpc('mark_read', { p_messages: messages, p_notifications: notifications }); await store.refresh(); if (notifications.length) await account.refreshMe(); },
    };
  }, [content, store, view, data, progress, today, now, me, studentId, account]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export const newAssignment = (studentId: string, mentorId: string, over: Partial<Assignment> = {}): Assignment => ({ id: crypto.randomUUID(), studentId, mentorId, type: 'practice', lessonIds: [], questionIds: [], difficulty: 'any', estimatedMinutes: 15, dueOn: null, priority: 'normal', instructions: '', status: 'active', feedback: '', requireReasoning: false, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), ...over });
