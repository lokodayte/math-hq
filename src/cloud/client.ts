import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Notification, StudentData, StudySession } from '../domain/types.ts';
import type { RemoteState } from '../storage/store.ts';

const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const key = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)?.trim() ?? '';

/** Refuses to start with a privileged key: such a key must never be part of a website. */
export function isPrivilegedKey(k: string): boolean {
  if (k.startsWith('sb_secret_')) return true;
  const body = k.split('.')[1];
  if (!body) return false;
  try { return JSON.parse(atob(body.replace(/-/g, '+').replace(/_/g, '/'))).role === 'service_role'; } catch { return false; }
}
if (key && isPrivilegedKey(key)) throw new Error('A secret Supabase key was supplied to the website build. Use the publishable key and rotate the secret one.');

export const cloudConfigured = /^https?:\/\//.test(url) && !!key && !url.includes('YOUR-PROJECT');
export const supabase: SupabaseClient | null = cloudConfigured
  // PKCE keeps recovery tokens out of the URL fragment, which this app uses for its routes.
  ? createClient(url, key, { auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true, autoRefreshToken: true, storageKey: 'math-hq-auth' } })
  : null;

export class CloudError extends Error {
  code: string;
  constructor(code: string, message: string) { super(message); this.code = code; }
  /** Network trouble is temporary; an authorization refusal is not. */
  get offline() { return this.code === 'network'; }
  get denied() { return this.code === '42501'; }
}
export async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!supabase) throw new CloudError('unconfigured', 'cloud is not configured');
  const { data, error, status } = await supabase.rpc(fn, args);
  if (error) throw new CloudError(status === 0 || status >= 500 || /fetch|network/i.test(error.message) ? 'network' : error.code === 'PGRST301' || status === 401 ? 'auth' : error.code || 'unknown', error.message);
  return data as T;
}

export interface Relationship { id: string; mentorId: string; studentId: string; status: 'pending_guardian' | 'active' | 'revoked'; name: string; consentedAt: string; guardianName: string | null; guardianApprovedAt: string | null; revokedAt: string | null }
export interface Me {
  userId: string; displayName: string; locale: 'hy' | 'en'; timeZone: string; isMinor: boolean; retentionDays: number | null; role: 'student' | 'mentor'; mfaOk: boolean;
  relationships: Relationship[]; notifications: (Notification & { studentId: string | null })[];
}
export interface StudentSummary {
  studentId: string; relationshipId: string; status: 'pending_guardian' | 'active'; displayName: string; lastSyncAt: string | null; lastActiveAt: string | null;
  attempts: number; independentTotal: number; independentCorrect: number; weekActiveMs: number;
}
export interface Invitation { id: string; label: string; createdAt: string; expiresAt: string; usedAt: string | null; revokedAt: string | null }
export type Outcome = { ok: true; status?: string; mentorName?: string; expiresAt?: string } | { ok: false; reason: string };

export interface Pull extends Omit<StudentData, 'settings' | 'bookmarks' | 'notes' | 'notifications'> {
  settings: RemoteState['settings']; attemptSeq: number; eventSeq: number; more: boolean; serverTime: string; contentVersion: string; lastSyncAt: string | null;
  profile: { displayName: string; timeZone: string; retentionDays: number | null } | null; sessions: StudySession[];
}
export const pull = (student: string, attemptSeq: number, eventSeq: number) => rpc<Pull>('sync_pull', { p_student: student, p_attempt_seq: attemptSeq, p_event_seq: eventSeq });
export const toRemote = (p: Pull): RemoteState => ({ attempts: p.attempts, events: p.events, sessions: p.sessions, results: p.results, settings: p.settings,
  cloud: { plan: p.plan, assignments: p.assignments, assignmentProgress: p.assignmentProgress, grades: p.grades, misconceptionReviews: p.misconceptionReviews, messages: p.messages } });

/** Calls `onChange` when a row this account may read changes. The payload itself is ignored: data is always re-read under the policies. */
export function watch(name: string, bindings: { table: string; filter: string }[], onChange: () => void, onState: (live: boolean) => void): () => void {
  if (!supabase) return () => {};
  const client = supabase;
  let channel = client.channel(name);
  for (const b of bindings) channel = channel.on('postgres_changes', { event: '*', schema: 'public', table: b.table, filter: b.filter }, onChange);
  channel.subscribe((status) => onState(status === 'SUBSCRIBED'));
  return () => { void client.removeChannel(channel); };
}
