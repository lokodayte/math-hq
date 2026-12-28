import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { Content } from '../data/content.ts';
import { deriveProgress, type Progress } from '../domain/mastery.ts';
import { buildDayPlan, type DayPlan } from '../domain/planner.ts';
import type { Relationship } from '../cloud/client.ts';
import type { StudentData } from '../domain/types.ts';
import type { AppStore } from '../storage/store.ts';
import type { Tracker } from './tracker.ts';

export interface Student {
  content: Content; store: AppStore; tracker: Tracker; data: StudentData; progress: Progress; today: string; plan: DayPlan;
  /** The mentors who may currently read this account's records. */
  mentors: Relationship[]; userId: string | null;
}
const Ctx = createContext<Student | null>(null);
export const useStudent = () => { const s = useContext(Ctx); if (!s) throw new Error('StudentProvider missing'); return s; };

export function StudentProvider({ content, store, tracker, mentors, userId, children }: { content: Content; store: AppStore; tracker: Tracker; mentors: Relationship[]; userId: string | null; children: ReactNode }) {
  const data = useSyncExternalStore(store.subscribe, store.getData);
  const [now, setNow] = useState(() => new Date());
  // Crossing midnight or returning to the tab moves the plan to the new local day.
  useEffect(() => {
    const f = () => setNow(new Date()), id = setInterval(f, 60_000);
    document.addEventListener('visibilitychange', f);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', f); };
  }, []);
  const today = store.today(now);
  const { attempts, events, settings, plan: prefs, assignments, assignmentProgress } = data;
  const progress = useMemo(() => deriveProgress(content, attempts, events, today), [content, attempts, events, today]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the plan depends on these parts only, not on messages or sessions
  const plan = useMemo(() => buildDayPlan(content, store.getData(), today), [content, store, attempts, events, settings, prefs, assignments, assignmentProgress, today]);
  const value = useMemo<Student>(() => ({ content, store, tracker, data, progress, today, plan, mentors, userId }), [content, store, tracker, data, progress, today, plan, mentors, userId]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
/** Device-only value that survives a refresh (current place, filters). */
export function useLocal<T>(store: AppStore, key: string, initial: T): [T, (v: T) => void, boolean] {
  const [state, set] = useState<{ value: T; ready: boolean }>({ value: initial, ready: false });
  useEffect(() => { let on = true; void store.getLocal<T>(key).then((v) => { if (on) set((s) => ({ value: s.ready ? s.value : v ?? s.value, ready: true })); }); return () => { on = false; }; }, [store, key]);
  return [state.value, (value) => { set({ value, ready: true }); void store.setLocal(key, value); }, state.ready];
}
/** A mentor who looks at the learner's pages sees these controls, but cannot act for the learner. */
export function Theirs({ children }: { children: ReactNode }) {
  const { store } = useStudent();
  return store.viewOnly ? <fieldset disabled className="theirs">{children}</fieldset> : <>{children}</>;
}
