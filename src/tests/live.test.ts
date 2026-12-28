import { describe, expect, it } from 'vitest';
import type { Content } from '../data/content.ts';
import { liveRun, readLive } from '../domain/live.ts';
import { AppStore, emptyStudentData } from '../storage/store.ts';

const run = { id: 'r', questionIds: ['a', 'b'], index: 1, draft: 'half typed', reasoning: 'secret', tries: 1, hints: 0, shown: false, outcome: null, message: null, done: [], startedAt: '2027-01-01T00:00:00.000Z', finished: false };
describe('the page a mentor sees', () => {
  it('leaves out text that was not submitted', () => {
    expect(JSON.stringify(liveRun('practice:x', run))).not.toMatch(/half typed|secret/);
    expect(liveRun('practice:x', { ...run, outcome: { verdict: 'correct', detail: null } }).answer).toBe('half typed');
  });
  it('accepts only addresses inside the app', () => {
    expect(readLive({ path: '/map?view=links&lesson=n4-part' })).toEqual({ path: '/map?view=links&lesson=n4-part', run: null });
    for (const path of ['https://example.com', 'javascript:alert(1)', '/account', '/mentor/x', '/a b', 5, undefined]) expect(readLive({ path }), String(path)).toBeNull();
    expect(readLive({ path: '/x', run: { key: 1 } })).toEqual({ path: '/x', run: null }); expect(readLive(null)).toBeNull();
  });
  it('refuses every change to the copy behind it', async () => {
    const s = AppStore.forViewing({} as Content), data = emptyStudentData();
    s.show(data, null); const before = JSON.stringify(s.getData());
    await s.event('lesson-opened', { lessonId: 'x' }); s.updateSettings({ dailyMinutes: 5 }); s.toggleBookmark('x'); s.setNote('x', 'y'); s.addMessage({} as never); s.addResult({} as never); s.setAssignmentProgress({} as never);
    s.attempt({ lessonId: 'x' } as never); await s.saveSession({} as never); await s.clear(); await s.prune('2999-01-01'); await s.merge({ attempts: [{ id: 'z' } as never], events: [], sessions: [], results: [], settings: [], cloud: null }); s.setLive({ path: '/map' }); s.setNotifications([{} as never]);
    expect(JSON.stringify(s.getData())).toBe(before); expect(s.getLive()).toBeNull();
  });
});
