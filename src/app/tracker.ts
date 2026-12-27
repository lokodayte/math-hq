import type { StudySession } from '../domain/types.ts';
import type { AppStore } from '../storage/store.ts';

const IDLE_MS = 120_000, TICK_MS = 5_000, SAVE_MS = 60_000, RESUME_MS = 30 * 60_000;

/**
 * Measures active study time inside this app only: a learning page must be open, visible and recently used.
 * It records no keystrokes, pages outside the app, or device information.
 */
export class Tracker {
  private store: AppStore; private session: StudySession | null = null; private timer: ReturnType<typeof setInterval> | null = null;
  private lastTick = 0; private lastUse = Date.now(); private lastSave = 0; private clockMs = 0; private studying = false; private lessonId: string | null = null; private active = false;

  constructor(store: AppStore) {
    this.store = store;
    const now = Date.now(), today = store.today();
    const last = [...store.getData().sessions].sort((a, b) => (a.lastActiveAt < b.lastActiveAt ? 1 : -1))[0];
    const mine = sessionStorage.getItem('math-hq-session');
    // A reload continues the same session; another device or a long break begins a new one.
    if (last && last.id === mine && last.day === today && now - Date.parse(last.lastActiveAt) < RESUME_MS) this.session = last;
    store.sessionId = this.session?.id ?? crypto.randomUUID();
    sessionStorage.setItem('math-hq-session', store.sessionId);
  }
  start(): void {
    this.lastTick = Date.now();
    this.timer = setInterval(this.tick, TICK_MS);
    for (const e of ['pointerdown', 'keydown', 'wheel', 'touchmove']) addEventListener(e, this.used, { passive: true });
    document.addEventListener('visibilitychange', this.visibility); addEventListener('pagehide', this.leave);
  }
  stop(): void {
    if (this.timer) clearInterval(this.timer);
    for (const e of ['pointerdown', 'keydown', 'wheel', 'touchmove']) removeEventListener(e, this.used);
    document.removeEventListener('visibilitychange', this.visibility); removeEventListener('pagehide', this.leave);
    this.leave();
  }
  /** Called on every navigation. Only learning pages count as study time. */
  setPlace(studying: boolean, lessonId: string | null): void { this.tick(); this.studying = studying; this.lessonId = lessonId; this.lastUse = Date.now(); this.tick(); }
  /** Active milliseconds since the app was opened; the difference between two readings is the time spent on a question. */
  clock(): number { this.tick(); return this.clockMs; }

  private used = () => { this.lastUse = Date.now(); if (!this.active) this.tick(); };
  private visibility = () => { if (document.visibilityState === 'visible') this.lastUse = Date.now(); this.tick(); };
  private leave = () => { this.tick(); if (this.session && this.active) { this.active = false; this.save('paused'); } };
  private tick = () => {
    const now = Date.now(), delta = Math.min(now - this.lastTick, TICK_MS * 2);
    if (this.active) { this.clockMs += delta; if (this.session) this.session = { ...this.session, activeMs: this.session.activeMs + delta }; }
    this.lastTick = now;
    const active = this.studying && document.visibilityState === 'visible' && now - this.lastUse < IDLE_MS;
    if (active && this.session && this.session.day !== this.store.today()) this.end();
    if (active !== this.active) {
      this.active = active;
      if (active) this.begin(); else { this.save('paused'); void this.store.event('session-paused', { lessonId: this.lessonId }); }
    } else if (active && now - this.lastSave >= SAVE_MS) this.save('active');
  };
  private begin(): void {
    const at = new Date().toISOString();
    if (!this.session) {
      this.session = { id: this.store.sessionId, startedAt: at, lastActiveAt: at, endedAt: null, day: this.store.today(), activeMs: 0, state: 'active', lessonId: this.lessonId };
      this.save('active'); void this.store.event('session-started', { lessonId: this.lessonId });
    } else { this.save('active'); void this.store.event('session-resumed', { lessonId: this.lessonId }); }
  }
  private end(): void {
    this.session = { ...this.session!, endedAt: this.session!.lastActiveAt }; this.save('ended'); void this.store.event('session-ended');
    this.session = null; this.active = false; this.store.sessionId = crypto.randomUUID(); sessionStorage.setItem('math-hq-session', this.store.sessionId);
  }
  private save(state: StudySession['state']): void {
    if (!this.session) return;
    this.lastSave = Date.now();
    this.session = { ...this.session, state, lastActiveAt: new Date().toISOString(), lessonId: this.lessonId };
    void this.store.saveSession(this.session);
  }
}
