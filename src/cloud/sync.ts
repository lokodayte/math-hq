import { addDays } from '../domain/dates.ts';
import type { AppStore } from '../storage/store.ts';
import { CloudError, pull, rpc, toRemote, watch, type Me } from './client.ts';

export interface SyncStatus { state: 'idle' | 'syncing' | 'offline' | 'error' | 'signed-out'; pending: number; rejected: number; lastSyncAt: string | null; live: boolean }
/** Rows can become visible slightly out of sequence order when devices write at once, so each read overlaps the previous one. */
export const OVERLAP = 200;
const POLL_MS = 60_000, MAX_BACKOFF_MS = 300_000;

export class SyncEngine {
  status: SyncStatus = { state: 'idle', pending: 0, rejected: 0, lastSyncAt: null, live: false };
  private store: AppStore; private userId: string; private device: string;
  private listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | null = null; private due = 0;
  private running: Promise<void> | null = null;
  private again = false; private failures = 0; private stopped = false; private unwatch: () => void = () => {};
  onMe: (me: Me) => void = () => {};

  constructor(store: AppStore, userId: string) {
    this.store = store; this.userId = userId;
    this.device = localStorage.getItem('math-hq-device') ?? crypto.randomUUID();
    localStorage.setItem('math-hq-device', this.device);
  }
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getStatus = () => this.status;
  private set(patch: Partial<SyncStatus>) { this.status = { ...this.status, ...patch }; for (const fn of this.listeners) fn(); }

  start(): void {
    this.store.onOutbox = () => { void this.count(); this.schedule(600); };
    addEventListener('online', this.wake); addEventListener('offline', this.sleep); document.addEventListener('visibilitychange', this.wake);
    const mine = `student_id=eq.${this.userId}`;
    this.unwatch = watch(`student-${this.userId}`, [
      ...['assignments', 'learning_plans', 'educational_messages', 'manual_grades', 'question_attempts', 'mentor_student_relationships'].map((table) => ({ table, filter: mine })), { table: 'notifications', filter: `user_id=eq.${this.userId}` },
    ], () => this.schedule(400), (live) => this.set({ live }));
    void this.store.getLocal<string>('lastSyncAt').then((lastSyncAt) => this.set({ lastSyncAt: lastSyncAt ?? null }));
    this.schedule(0);
  }
  stop(): void {
    this.stopped = true; this.store.onOutbox = () => {}; this.unwatch();
    removeEventListener('online', this.wake); removeEventListener('offline', this.sleep); document.removeEventListener('visibilitychange', this.wake);
    if (this.timer) clearTimeout(this.timer);
  }
  private wake = () => { if (navigator.onLine && document.visibilityState === 'visible') { this.failures = 0; this.schedule(0); } };
  private sleep = () => this.set({ state: 'offline', live: false });
  private async count() { this.set(await this.store.outboxCounts()); }
  /** The earliest request wins, so the slow regular check never postpones an answer that is waiting to be sent. */
  private schedule(ms: number) {
    const at = Date.now() + ms;
    if (this.stopped || (this.timer && this.due <= at)) return;
    if (this.timer) clearTimeout(this.timer);
    this.due = at;
    this.timer = setTimeout(() => { this.timer = null; void this.sync(); }, ms);
  }

  /** One full round: send everything queued, then read what is new. Concurrent calls join the same round and trigger one more. */
  sync(): Promise<void> {
    if (this.running) { this.again = true; return this.running; }
    this.running = this.round().finally(() => {
      this.running = null;
      if (this.again) { this.again = false; this.schedule(100); } else this.schedule(this.failures ? Math.min(MAX_BACKOFF_MS, 2000 * 2 ** this.failures) * (0.8 + Math.random() * 0.4) : POLL_MS);
    });
    return this.running;
  }
  private async round(): Promise<void> {
    if (!navigator.onLine) { await this.count(); this.set({ state: 'offline' }); return; }
    this.set({ state: 'syncing' });
    try {
      // Only one tab talks to the server at a time; repeated items would be harmless but wasteful.
      if (navigator.locks) await navigator.locks.request(`math-hq-sync-${this.userId}`, () => this.exchange()); else await this.exchange();
      this.failures = 0;
      const lastSyncAt = new Date().toISOString();
      await this.store.setLocal('lastSyncAt', lastSyncAt);
      await this.count();
      this.set({ state: 'idle', lastSyncAt });
    } catch (e) {
      this.failures++;
      await this.count().catch(() => {});
      const code = e instanceof CloudError ? e.code : 'network';
      this.set({ state: code === 'network' ? 'offline' : code === 'auth' || code === '42501' ? 'signed-out' : 'error' });
      if (code !== 'network') console.warn('synchronization failed', e);
    }
  }
  /** Sends only drawings the learner attached to a message; a refused one is dropped so that it cannot hold up anything else. */
  private async sendDrawings(): Promise<void> {
    for (;;) {
      const [next, ...rest] = (await this.store.getLocal<{ messageId: string; drawing: unknown }[]>('shares')) ?? [];
      if (!next) return;
      try { await rpc('share_drawing', { p_message: next.messageId, p_drawing: next.drawing }); } catch (e) { if (!(e instanceof CloudError) || e.code === 'network' || e.code === 'auth') throw e; console.warn('the drawing was refused', e.code); }
      await this.store.setLocal('shares', rest.length ? rest : undefined);
    }
  }
  private async exchange(): Promise<void> {
    await this.store.flushWrites();
    for (;;) {
      const items = await this.store.outbox(100);
      if (!items.length) break;
      const r = await rpc<{ results: { id: string; status: 'accepted' | 'duplicate' | 'rejected'; error: string | null }[] }>('sync_push', { p_device: this.device, p_items: items.map(({ id, kind, data }) => ({ id, kind, data })) });
      const done: number[] = [], rejected: { seq: number; error: string }[] = [];
      items.forEach((item, i) => { const x = r.results[i]!; if (x.status === 'rejected') rejected.push({ seq: item.seq!, error: x.error ?? 'unknown' }); else done.push(item.seq!); });
      await this.store.settleOutbox(done, rejected);
    }
    await this.sendDrawings();
    let cursor = (await this.store.getLocal<{ a: number; e: number }>('cursor')) ?? { a: 0, e: 0 };
    for (let first = true; ; first = false) {
      const p = await pull(this.userId, first ? Math.max(0, cursor.a - OVERLAP) : cursor.a, first ? Math.max(0, cursor.e - OVERLAP) : cursor.e);
      const retention = p.profile?.retentionDays, limit = retention ? addDays(this.store.today(), -retention) : '';
      await this.store.merge({ ...toRemote(p), attempts: p.attempts.filter((a) => a.day >= limit), events: p.events.filter((e) => e.day >= limit) });
      if (limit) { await rpc('apply_my_retention'); await this.store.prune(limit); }
      cursor = { a: Math.max(cursor.a, p.attemptSeq), e: Math.max(cursor.e, p.eventSeq) };
      await this.store.setLocal('cursor', cursor);
      if (!p.more) break;
    }
    const me = await rpc<Me>('me');
    this.store.setNotifications(me.notifications);
    this.onMe(me);
  }
}
