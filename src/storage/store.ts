import type { Content } from '../data/content.ts';
import { defaultSettings } from '../domain/defaults.ts';
import { dayOf } from '../domain/dates.ts';
import type { Live } from '../domain/live.ts';
import { deriveProgress } from '../domain/mastery.ts';
import type { ActivityEvent, AssessmentResult, AssignmentProgress, Attempt, EventType, Message, Settings, StudentData, StudySession } from '../domain/types.ts';
import { deleteDatabase, openDatabase, type Db, type OutboxItem, type OutboxKind } from './db.ts';

export const LOCAL_ACCOUNT = 'local';
type Meta = Pick<StudentData, 'settings' | 'bookmarks' | 'notes' | 'plan' | 'assignments' | 'assignmentProgress' | 'results' | 'grades' | 'misconceptionReviews' | 'messages' | 'notifications'>;
const META_KEYS = ['settings', 'bookmarks', 'notes', 'plan', 'assignments', 'assignmentProgress', 'results', 'grades', 'misconceptionReviews', 'messages', 'notifications'] as const;
const emptyMeta = (): Meta => ({ settings: defaultSettings(), bookmarks: [], notes: {}, plan: null, assignments: [], assignmentProgress: [], results: [], grades: [], misconceptionReviews: [], messages: [], notifications: [] });
export const emptyStudentData = (): StudentData => ({ attempts: [], events: [], sessions: [], ...emptyMeta() });
const mergeById = <T extends { id: string }>(a: T[], b: T[]): T[] => { const have = new Set(a.map((x) => x.id)); const add = b.filter((x) => !have.has(x.id) && have.add(x.id)); return add.length ? [...a, ...add] : a; };

export type AttemptInput = Omit<Attempt, 'id' | 'at' | 'day' | 'sessionId'>;

/** Storage and other devices return records in any order; everything that reads "the last answer" relies on time order. */
export const byTime = (a: { at: string; id: string }, b: { at: string; id: string }) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : 1);
export class AppStore {
  readonly account: string;
  private content: Content;
  private db: Db | null = null;
  private data: StudentData = emptyStudentData();
  private listeners = new Set<() => void>();
  private channel: BroadcastChannel | null = null;
  private writes: Promise<unknown> = Promise.resolve();
  sessionId = '';
  /** Per-setting timestamps used for last-writer-wins between devices. */
  private stamps: Record<string, string> = {};
  /** False when the browser refuses durable storage; the interface then says that progress will not be kept. */
  durable = true;
  onOutbox: () => void = () => {};
  /** True for the copy behind a mentor's view of the learner's pages: it lives in memory and every change is refused. */
  readonly viewOnly: boolean;
  private live: Live | null = null; private liveSent = ''; private liveTimer: ReturnType<typeof setTimeout> | null = null;
  /** On only while a mentor is linked; without one, the open page is not sent anywhere. */
  private sharesPlace = false;

  private constructor(account: string, content: Content, viewOnly = false) { this.account = account; this.content = content; this.viewOnly = viewOnly; }
  static forViewing(content: Content): AppStore { return new AppStore('view', content, true); }
  /** Replaces what a mentor's view shows with the latest records from the server. */
  show(data: StudentData, live: Live | null): void {
    if (!this.viewOnly) throw new Error('only a view can be replaced');
    this.live = live;
    this.data = { ...data, attempts: [...data.attempts].sort(byTime), events: [...data.events].sort(byTime) };
    this.emitChange();
  }

  static async open(account: string, content: Content): Promise<AppStore> {
    const s = new AppStore(account, content);
    try { s.db = await openDatabase(account); await s.reload(); }
    catch (e) { console.warn('durable storage unavailable', e); s.durable = false; s.db = null; }
    if (typeof BroadcastChannel !== 'undefined') {
      s.channel = new BroadcastChannel(`math-hq:${account}`);
      s.channel.onmessage = () => void s.reload();
    }
    return s;
  }
  private async reload(): Promise<void> {
    if (!this.db) return;
    const tx = this.db.transaction(['attempts', 'events', 'sessions', 'kv']);
    const kv = tx.objectStore('kv');
    const [attempts, events, sessions, stamps, ...meta] = await Promise.all([tx.objectStore('attempts').getAll(), tx.objectStore('events').getAll(), tx.objectStore('sessions').getAll(), kv.get('stamps'), ...META_KEYS.map((k) => kv.get(k))]);
    const next = { ...emptyMeta() } as Record<string, unknown>;
    META_KEYS.forEach((k, i) => { if (meta[i] !== undefined) next[k] = meta[i]; });
    next.settings = { ...defaultSettings(), ...(next.settings as Settings) };
    this.stamps = (stamps as Record<string, string>) ?? {};
    this.data = { attempts: attempts.sort(byTime), events: events.sort(byTime), sessions, ...(next as unknown as Meta) };
    this.emitChange();
  }

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getData = () => this.data;
  private emitChange() { for (const fn of this.listeners) fn(); }
  /** All records of one action are written in a single transaction: either everything is stored or nothing is. */
  private persist(put: { attempts?: Attempt[]; events?: ActivityEvent[]; sessions?: StudySession[]; kv?: Record<string, unknown>; outbox?: Omit<OutboxItem, 'tries' | 'error'>[] }): Promise<void> {
    if (!this.db || this.viewOnly) return Promise.resolve();
    const db = this.db, queue = this.account !== LOCAL_ACCOUNT ? put.outbox ?? [] : [];
    const work = async () => {
      const tx = db.transaction(['attempts', 'events', 'sessions', 'kv', 'outbox'], 'readwrite');
      for (const a of put.attempts ?? []) void tx.objectStore('attempts').put(a);
      for (const e of put.events ?? []) void tx.objectStore('events').put(e);
      for (const s of put.sessions ?? []) void tx.objectStore('sessions').put(s);
      for (const [k, v] of Object.entries(put.kv ?? {})) void tx.objectStore('kv').put(v, k);
      const box = tx.objectStore('outbox');
      for (const item of queue) {
        // Repeated state (a session heartbeat, a setting) replaces its queued predecessor instead of piling up while offline.
        if (item.kind === 'session' || item.kind === 'setting' || item.kind === 'progress' || item.kind === 'schedule') {
          const old = await box.index('byId').getKey(item.id);
          if (old !== undefined) void box.delete(old);
        }
        void box.add({ ...item, tries: 0, error: null });
      }
      await tx.done;
    };
    this.writes = this.writes.then(work, work).then(() => { this.channel?.postMessage('changed'); if (queue.length) this.onOutbox(); }, (e) => { console.error('could not store progress', e); this.durable = false; this.emitChange(); });
    return this.writes as Promise<void>;
  }
  flushWrites = () => this.writes;

  today(now = new Date()): string { return dayOf(now, this.data.settings.timeZone); }
  private stamp(key: string): string { const at = new Date().toISOString(); this.stamps = { ...this.stamps, [key]: at }; return at; }

  /* ---------- learning records ---------- */
  event(type: EventType, info: { lessonId?: string | null; questionId?: string | null; data?: Record<string, unknown> } = {}): Promise<void> {
    if (this.viewOnly) return Promise.resolve();
    const e = this.makeEvent(type, info);
    this.data = { ...this.data, events: [...this.data.events, e] };
    this.emitChange();
    return this.persist({ events: [e], outbox: [{ id: e.id, kind: 'event', data: { ...e } }] });
  }
  private makeEvent(type: EventType, info: { lessonId?: string | null; questionId?: string | null; data?: Record<string, unknown> }): ActivityEvent {
    const now = new Date();
    return { id: crypto.randomUUID(), sessionId: this.sessionId, type, lessonId: info.lessonId ?? null, questionId: info.questionId ?? null, at: now.toISOString(), day: this.today(now), data: info.data ?? {} };
  }
  /** Appends one attempt with its events. Progress statuses are derived from it; none is ever set directly. */
  attempt(input: AttemptInput): Attempt {
    const now = new Date(), day = this.today(now);
    // Strictly increasing timestamps keep the order of answers unambiguous even within one millisecond.
    const last = this.data.attempts.at(-1)?.at ?? '';
    const at = now.toISOString() > last ? now.toISOString() : new Date(Date.parse(last) + 1).toISOString();
    const a: Attempt = { ...input, id: crypto.randomUUID(), sessionId: this.sessionId, at, day };
    if (this.viewOnly) return a;
    const before = deriveProgress(this.content, this.data.attempts, this.data.events, day).states.get(a.lessonId);
    const attempts = [...this.data.attempts, a];
    const progress = deriveProgress(this.content, attempts, this.data.events, day), after = progress.states.get(a.lessonId);
    const info = { lessonId: a.lessonId, questionId: a.questionId };
    const events = [this.makeEvent('answer-submitted', { ...info, data: { attemptId: a.id } }), this.makeEvent('answer-checked', { ...info, data: { attemptId: a.id, result: a.correctness } })];
    const outbox: Omit<OutboxItem, 'tries' | 'error'>[] = [{ id: a.id, kind: 'attempt', data: { ...a } }];
    if (before && after) {
      if (before.base !== after.base) events.push(this.makeEvent('mastery-changed', { lessonId: a.lessonId, data: { from: before.base, to: after.base } }));
      const evidence = (kind: 'proficient' | 'retained', list: Attempt[]) => { const id = crypto.randomUUID(); outbox.push({ id, kind: 'evidence', data: { id, lessonId: a.lessonId, kind, attemptIds: list.map((x) => x.id), day } }); };
      const independent = attempts.filter((x) => x.lessonId === a.lessonId && progress.evidence.independent.has(x.id));
      if (!before.proficientDay && after.proficientDay) evidence('proficient', independent.filter((x) => after.provedBy.includes(x.id)));
      if (after.retention.passed > before.retention.passed) evidence('retained', independent.filter((x) => x.pool !== 'mastery' && x.contextId === a.contextId));
      if (after.nextReview && (after.nextReview !== before.nextReview || after.stage !== before.stage)) {
        outbox.push({ id: `schedule:${a.lessonId}`, kind: 'schedule', data: { lessonId: a.lessonId, stage: after.stage, kind: after.reviewKind ?? 'refresh', dueOn: after.nextReview, updatedAt: at } });
      }
    }
    outbox.push(...events.map((e) => ({ id: e.id, kind: 'event' as const, data: { ...e } })));
    this.data = { ...this.data, attempts, events: [...this.data.events, ...events] };
    this.emitChange();
    void this.persist({ attempts: [a], events, outbox });
    return a;
  }
  saveSession(s: StudySession): Promise<void> {
    if (this.viewOnly) return Promise.resolve();
    this.data = { ...this.data, sessions: [...this.data.sessions.filter((x) => x.id !== s.id), s] };
    this.emitChange();
    return this.persist({ sessions: [s], outbox: [{ id: s.id, kind: 'session', data: { ...s } }] });
  }
  addResult(r: AssessmentResult): void {
    if (this.viewOnly) return;
    this.data = { ...this.data, results: [...this.data.results, r] };
    this.emitChange();
    void this.persist({ kv: { results: this.data.results }, outbox: [{ id: r.id, kind: 'result', data: { ...r } }] });
  }
  setAssignmentProgress(p: AssignmentProgress): void {
    if (this.viewOnly) return;
    this.data = { ...this.data, assignmentProgress: [...this.data.assignmentProgress.filter((x) => x.assignmentId !== p.assignmentId), p] };
    this.emitChange();
    void this.persist({ kv: { assignmentProgress: this.data.assignmentProgress }, outbox: [{ id: `progress:${p.assignmentId}`, kind: 'progress', data: { ...p } }] });
  }
  addMessage(m: Message): void {
    if (this.viewOnly) return;
    this.data = { ...this.data, messages: [...this.data.messages, m] };
    this.emitChange();
    void this.persist({ kv: { messages: this.data.messages }, outbox: [{ id: m.id, kind: 'message', data: { ...m } }] });
  }

  /* ---------- preferences ---------- */
  updateSettings(patch: Partial<Settings>): void {
    if (this.viewOnly) return;
    const updatedAt = this.stamp('settings');
    const settings = { ...this.data.settings, ...patch, ...(patch.dailyMinutes !== undefined ? { minutesSetAt: updatedAt } : {}) };
    this.data = { ...this.data, settings };
    this.emitChange();
    void this.persist({ kv: { settings, stamps: this.stamps }, outbox: [{ id: 'setting:settings', kind: 'setting', data: { key: 'settings', value: settings, updatedAt } }] });
  }
  toggleBookmark(lessonId: string): void {
    if (this.viewOnly) return;
    const on = !this.data.bookmarks.includes(lessonId), key = `bookmark:${lessonId}`, updatedAt = this.stamp(key);
    const bookmarks = on ? [...this.data.bookmarks, lessonId] : this.data.bookmarks.filter((x) => x !== lessonId);
    this.data = { ...this.data, bookmarks };
    this.emitChange();
    void this.persist({ kv: { bookmarks, stamps: this.stamps }, outbox: [{ id: `setting:${key}`, kind: 'setting', data: { key, value: on, updatedAt } }] });
  }
  setNote(lessonId: string, text: string): void {
    if (this.viewOnly) return;
    const key = `note:${lessonId}`, updatedAt = this.stamp(key), notes = { ...this.data.notes, [lessonId]: text.slice(0, 4000) };
    if (!text) delete notes[lessonId];
    this.data = { ...this.data, notes };
    this.emitChange();
    void this.persist({ kv: { notes, stamps: this.stamps }, outbox: [{ id: `setting:${key}`, kind: 'setting', data: { key, value: text.slice(0, 4000), updatedAt } }] });
  }

  /* ---------- the open page, for linked mentors ---------- */
  getLive = () => this.live;
  sharePlace(on: boolean): void { this.sharesPlace = on && !this.viewOnly && this.account !== LOCAL_ACCOUNT; if (this.sharesPlace) this.sendLive(); }
  setLive(patch: Partial<Live>): void {
    if (this.viewOnly) return;
    this.live = { path: '/', run: null, ...this.live, ...patch };
    // A page change touches the address and the exercise one after the other; they are sent together.
    this.liveTimer ??= setTimeout(() => { this.liveTimer = null; this.sendLive(); }, 80);
  }
  private sendLive(): void {
    const value = JSON.stringify(this.live);
    if (!this.sharesPlace || !this.live || value === this.liveSent) return;
    this.liveSent = value;
    void this.persist({ outbox: [{ id: 'setting:place', kind: 'setting', data: { key: 'place', value: this.live, updatedAt: new Date().toISOString() } }] });
  }

  /* ---------- device-only values (exact resume positions, sync cursors) ---------- */
  async getLocal<T>(key: string): Promise<T | undefined> { return this.db ? ((await this.db.get('kv', `local:${key}`)) as T | undefined) : undefined; }
  async setLocal(key: string, value: unknown): Promise<void> { if (this.db) { if (value === undefined) await this.db.delete('kv', `local:${key}`); else await this.db.put('kv', value, `local:${key}`); } }

  /* ---------- synchronization ---------- */
  async outbox(limit = 100): Promise<OutboxItem[]> { return this.db ? (await this.db.getAll('outbox')).filter((i) => !i.error).slice(0, limit) : []; }
  async outboxCounts(): Promise<{ pending: number; rejected: number }> { const all = this.db ? await this.db.getAll('outbox') : []; const rejected = all.filter((i) => i.error).length; return { pending: all.length - rejected, rejected }; }
  async settleOutbox(done: number[], rejected: { seq: number; error: string }[]): Promise<void> {
    if (!this.db) return;
    const tx = this.db.transaction('outbox', 'readwrite');
    for (const seq of done) void tx.store.delete(seq);
    for (const r of rejected) { const item = await tx.store.get(r.seq); if (item) void tx.store.put({ ...item, tries: item.tries + 1, error: r.error }); }
    await tx.done;
  }
  /** Adds records from the server or an import. Existing attempts and events are kept as they are; only unknown IDs are added. */
  async merge(remote: RemoteState, opts: { enqueue?: boolean } = {}): Promise<{ attempts: number; events: number }> {
    if (this.viewOnly) return { attempts: 0, events: 0 };
    const d = this.data;
    const attempts = mergeById(d.attempts, remote.attempts), events = mergeById(d.events, remote.events);
    const addedA = attempts.slice(d.attempts.length), addedE = events.slice(d.events.length);
    const sessions = new Map(d.sessions.map((s) => [s.id, s]));
    const newSessions: StudySession[] = [];
    for (const s of remote.sessions) { const mine = sessions.get(s.id); if (!mine || (mine.lastActiveAt < s.lastActiveAt && s.id !== this.sessionId)) { sessions.set(s.id, s); newSessions.push(s); } }
    let { settings, bookmarks, notes } = d;
    const stamps = { ...this.stamps };
    for (const { key, value, updatedAt } of remote.settings) {
      if (stamps[key] && stamps[key]! >= updatedAt) continue;
      stamps[key] = updatedAt;
      if (key === 'settings') settings = { ...settings, ...(value as Settings) };
      else if (key.startsWith('bookmark:')) { const id = key.slice(9); bookmarks = value ? [...new Set([...bookmarks, id])] : bookmarks.filter((b) => b !== id); }
      else if (key.startsWith('note:')) { notes = { ...notes, [key.slice(5)]: String(value) }; if (!value) delete notes[key.slice(5)]; }
    }
    this.stamps = stamps;
    const queued = new Set((this.db ? await this.db.getAll('outbox') : []).map((i) => i.id));
    const kv: Partial<Meta> = { settings, bookmarks, notes };
    if (remote.cloud) {
      const c = remote.cloud;
      kv.plan = c.plan; kv.assignments = c.assignments; kv.grades = c.grades; kv.misconceptionReviews = c.misconceptionReviews;
      kv.messages = [...c.messages, ...d.messages.filter((m) => queued.has(m.id) && !c.messages.some((x) => x.id === m.id))];
      kv.assignmentProgress = [...c.assignmentProgress.filter((p) => !queued.has(`progress:${p.assignmentId}`)), ...d.assignmentProgress.filter((p) => queued.has(`progress:${p.assignmentId}`) || !c.assignmentProgress.some((x) => x.assignmentId === p.assignmentId))];
      if (c.notifications) kv.notifications = c.notifications;
    }
    kv.results = mergeById(d.results, remote.results);
    const addedR = kv.results.slice(d.results.length);
    this.data = { ...this.data, ...kv, attempts: attempts.sort(byTime), events: events.sort(byTime), sessions: [...sessions.values()] };
    this.emitChange();
    const outbox: Omit<OutboxItem, 'tries' | 'error'>[] = opts.enqueue ? [
      ...newSessions.map((x) => ({ id: x.id, kind: 'session' as OutboxKind, data: { ...x } })), ...addedA.map((x) => ({ id: x.id, kind: 'attempt' as OutboxKind, data: { ...x } })),
      ...addedE.map((x) => ({ id: x.id, kind: 'event' as OutboxKind, data: { ...x } })), ...addedR.filter((r) => r.kind !== 'assignment').map((x) => ({ id: x.id, kind: 'result' as OutboxKind, data: { ...x } })),
      ...remote.settings.map((x) => ({ id: `setting:${x.key}`, kind: 'setting' as OutboxKind, data: { ...x } })),
    ] : [];
    await this.persist({ attempts: addedA, events: addedE, sessions: newSessions, kv: { ...kv, stamps }, outbox });
    return { attempts: addedA.length, events: addedE.length };
  }
  setNotifications(notifications: Meta['notifications']): void { if (this.viewOnly) return; this.data = { ...this.data, notifications }; this.emitChange(); void this.persist({ kv: { notifications } }); }
  settingRows(): RemoteState['settings'] {
    const d = this.data, at = (k: string) => this.stamps[k] ?? new Date(0).toISOString();
    return [{ key: 'settings', value: d.settings, updatedAt: at('settings') }, ...d.bookmarks.map((b) => ({ key: `bookmark:${b}`, value: true, updatedAt: at(`bookmark:${b}`) })), ...Object.entries(d.notes).map(([k, v]) => ({ key: `note:${k}`, value: v, updatedAt: at(`note:${k}`) }))];
  }
  /** Removes local records older than the chosen retention period. */
  async prune(before: string): Promise<void> {
    if (this.viewOnly) return;
    const old = <T extends { day: string }>(l: T[]) => l.filter((x) => x.day < before), keep = <T extends { day: string }>(l: T[]) => l.filter((x) => x.day >= before), d = this.data;
    const gone = [old(d.attempts), old(d.events), old(d.sessions)] as const;
    if (!gone.some((g) => g.length)) return;
    this.data = { ...d, attempts: keep(d.attempts), events: keep(d.events), sessions: keep(d.sessions) };
    this.emitChange();
    if (!this.db) return;
    const tx = this.db.transaction(['attempts', 'events', 'sessions'], 'readwrite');
    (['attempts', 'events', 'sessions'] as const).forEach((name, i) => { for (const x of gone[i]!) void tx.objectStore(name).delete(x.id); });
    await tx.done;
  }

  /** Empties a local profile while keeping it open. Only offered for progress stored on this device alone, after a backup was saved. */
  async clear(): Promise<void> {
    if (this.viewOnly) return;
    await this.flushWrites();
    this.stamps = {}; this.data = { ...emptyStudentData(), settings: { ...defaultSettings(), theme: this.data.settings.theme, themeSetAt: this.data.settings.themeSetAt } };
    if (this.db) { const tx = this.db.transaction(['attempts', 'events', 'sessions', 'kv', 'outbox'], 'readwrite'); for (const name of ['attempts', 'events', 'sessions', 'kv', 'outbox'] as const) void tx.objectStore(name).clear(); await tx.done; }
    this.emitChange(); this.channel?.postMessage('changed');
  }
  close(): void { if (this.liveTimer) clearTimeout(this.liveTimer); this.sharesPlace = false; this.channel?.close(); this.channel = null; this.db?.close(); this.db = null; }
  async destroy(): Promise<void> { await this.flushWrites(); this.close(); this.data = emptyStudentData(); await deleteDatabase(this.account); }
}

export interface RemoteState {
  attempts: Attempt[]; events: ActivityEvent[]; sessions: StudySession[]; results: AssessmentResult[]; settings: { key: string; value: unknown; updatedAt: string }[];
  cloud: (Pick<StudentData, 'plan' | 'assignments' | 'assignmentProgress' | 'grades' | 'misconceptionReviews' | 'messages'> & { notifications?: StudentData['notifications'] }) | null;
}
