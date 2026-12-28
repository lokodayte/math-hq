import { byTime, emptyStudentData } from '../storage/store.ts';
import type { Settings, StudentData } from '../domain/types.ts';
import { defaultSettings } from '../domain/defaults.ts';
import { readLive, type Live } from '../domain/live.ts';
import { CloudError, pull, watch, type Pull } from './client.ts';
import { OVERLAP } from './sync.ts';

export interface MentorView { data: StudentData; place: Live | null; displayName: string; lastSyncAt: string | null; fetchedAt: string | null; live: boolean; state: 'loading' | 'ready' | 'offline' | 'denied' }
const mergeById = <T extends { id: string; at: string }>(a: T[], b: T[]) => { const m = new Map(a.map((x) => [x.id, x])); for (const x of b) if (!m.has(x.id)) m.set(x.id, x); return m.size === a.length ? a : [...m.values()].sort(byTime); };

/** Holds one learner's records in memory only. Nothing about the learner is written to the mentor's device. */
export class MentorStore {
  view: MentorView = { data: emptyStudentData(), place: null, displayName: '', lastSyncAt: null, fetchedAt: null, live: false, state: 'loading' };
  readonly studentId: string;
  private cursor = { a: 0, e: 0 }; private listeners = new Set<() => void>(); private timer: ReturnType<typeof setTimeout> | null = null; private due = 0;
  private stopWatch: () => void = () => {}; private busy: Promise<void> | null = null; private stopped = false; private again = false;

  constructor(studentId: string) { this.studentId = studentId; }
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getView = () => this.view;
  private set(patch: Partial<MentorView>) { this.view = { ...this.view, ...patch }; for (const fn of this.listeners) fn(); }

  start(): void {
    this.stopped = false;
    const filter = `student_id=eq.${this.studentId}`;
    this.stopWatch = watch(`mentor-${this.studentId}`, ['question_attempts', 'activity_events', 'study_sessions', 'assignments', 'assignment_progress', 'educational_messages', 'learning_plans', 'manual_grades', 'student_settings', 'mentor_student_relationships'].map((table) => ({ table, filter })),
      () => this.schedule(300), (live) => this.set({ live }));
    addEventListener('online', this.refresh); addEventListener('offline', this.offline);
    void this.refresh();
  }
  stop(): void { this.stopped = true; this.stopWatch(); removeEventListener('online', this.refresh); removeEventListener('offline', this.offline); if (this.timer) clearTimeout(this.timer); }
  private offline = () => this.set({ state: this.view.fetchedAt ? 'offline' : 'loading', live: false });
  /** The earliest request wins, so the regular check never postpones a live update. */
  private schedule(ms: number) {
    const at = Date.now() + ms;
    if (this.stopped || (this.timer && this.due <= at)) return;
    if (this.timer) clearTimeout(this.timer);
    this.due = at;
    this.timer = setTimeout(() => { this.timer = null; void this.refresh(); }, ms);
  }
  refresh = (): Promise<void> => {
    if (this.busy) { this.again = true; return this.busy; }
    this.busy = this.load().finally(() => { this.busy = null; if (this.again) { this.again = false; this.schedule(50); } else this.schedule(30_000); });
    return this.busy;
  };
  private async load(): Promise<void> {
    try {
      let { a, e } = this.cursor, first = true, p: Pull, data = this.view.data;
      do {
        p = await pull(this.studentId, first ? Math.max(0, a - OVERLAP) : a, first ? Math.max(0, e - OVERLAP) : e);
        first = false; a = Math.max(a, p.attemptSeq); e = Math.max(e, p.eventSeq);
        data = { ...data, attempts: mergeById(data.attempts, p.attempts), events: mergeById(data.events, p.events) };
      } while (p.more);
      this.cursor = { a, e };
      const value = (key: string) => p.settings.find((s) => s.key === key)?.value;
      this.set({
        state: 'ready', place: readLive(value('place')), displayName: p.profile?.displayName ?? '', lastSyncAt: p.lastSyncAt, fetchedAt: new Date().toISOString(),
        data: { ...data, sessions: p.sessions, plan: p.plan, assignments: p.assignments, assignmentProgress: p.assignmentProgress, results: p.results, grades: p.grades, misconceptionReviews: p.misconceptionReviews, messages: p.messages,
          settings: { ...defaultSettings(), timeZone: p.profile?.timeZone ?? 'Asia/Yerevan', ...(value('settings') as Partial<Settings> | undefined) },
          bookmarks: p.settings.filter((s) => s.key.startsWith('bookmark:') && s.value).map((s) => s.key.slice(9)), notes: {} },
      });
    } catch (err) {
      const denied = err instanceof CloudError && err.denied;
      // Access was withdrawn: drop everything already loaded.
      if (denied) { this.cursor = { a: 0, e: 0 }; this.set({ state: 'denied', data: emptyStudentData(), place: null, displayName: '' }); }
      else this.set({ state: this.view.fetchedAt ? 'offline' : 'loading' });
    }
  }
}
