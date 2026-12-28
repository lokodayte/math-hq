/**
 * The page a learner has open, for the mentors linked to them. It holds the address inside this app and the state of the exercise
 * on screen. Text that is typed but not yet submitted is never part of it.
 */
export interface LiveRun {
  key: string; id: string; questionIds: string[]; index: number; tries: number; hints: number; shown: boolean; startedAt: string; finished: boolean;
  outcome: null | { verdict: 'correct' | 'incorrect' | 'compare' | 'self'; detail: string | null }; done: { questionId: string; attemptId: string }[];
  /** The submitted answer; empty while the learner is still working. */
  answer: string;
}
export interface Live { path: string; run: LiveRun | null }

/** Pages about the account itself are not shown, only that the learner is somewhere else. */
export const PRIVATE_PAGES = /^\/(account|notifications|mentor)(\/|$)/;
export function readLive(v: unknown): Live | null {
  const x = v as Partial<Live> | null | undefined;
  if (!x || typeof x.path !== 'string' || !/^\/[\w\-/?=&:.%]*$/.test(x.path) || PRIVATE_PAGES.test(x.path)) return null;
  const r = x.run, ok = !!r && typeof r.key === 'string' && Array.isArray(r.questionIds) && Array.isArray(r.done) && typeof r.index === 'number';
  return { path: x.path, run: ok ? r : null };
}
type Source = Omit<LiveRun, 'key' | 'answer'> & { draft: string };
export const liveRun = (key: string, r: Source): LiveRun => ({ key, id: r.id, questionIds: r.questionIds, index: r.index, tries: r.tries, hints: r.hints, shown: r.shown, startedAt: r.startedAt, finished: r.finished, outcome: r.outcome, done: r.done, answer: r.outcome ? r.draft : '' });
