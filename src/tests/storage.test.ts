import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { parseMath, mathSource } from '../domain/mathText.ts';
import { AppStore, type AttemptInput } from '../storage/store.ts';
import { buildExport, parseImport } from '../storage/transfer.ts';
import { attempt, content, pool } from './helpers.ts';

const input = (i: number, over: Partial<AttemptInput> = {}): AttemptInput => { const a: Partial<ReturnType<typeof attempt>> = attempt(pool('n4-part', 'practice')[i]!, '2027-01-11'); delete a.id; delete a.at; delete a.day; delete a.sessionId; return { ...(a as AttemptInput), ...over }; };
let n = 0;
const open = (name = `t${n++}`) => AppStore.open(name, content);
const flush = async (s: AppStore) => { await s.flushWrites(); };

describe('storage', () => {
  it('keeps answers, their order and preferences after reopening', async () => {
    const a = await open('keep');
    const ids = [0, 1, 0, 2, 0].map((i, k) => a.attempt(input(i, { answer: String(k) })).id);
    a.updateSettings({ dailyMinutes: 45 }); a.toggleBookmark('n4-part'); a.setNote('n4-part', 'x'); await a.setLocal('run:x', { index: 3 }); await flush(a); a.close();
    const b = await open('keep'), d = b.getData();
    expect(d.attempts.map((x) => x.id)).toEqual(ids); expect(d.settings.dailyMinutes).toBe(45); expect(d.bookmarks).toEqual(['n4-part']); expect(d.notes).toEqual({ 'n4-part': 'x' }); expect(await b.getLocal('run:x')).toEqual({ index: 3 });
  });
  it('queues every record for sending exactly once', async () => {
    const s = await open(); const a = s.attempt(input(0)); await flush(s);
    const queue = await s.outbox(); expect(queue.filter((i) => i.id === a.id)).toHaveLength(1); expect(new Set(queue.map((i) => i.id)).size).toBe(queue.length);
    await s.settleOutbox(queue.map((i) => i.seq!), []); expect((await s.outboxCounts()).pending).toBe(0);
  });
  it('never replaces an existing answer when merging and stays in time order', async () => {
    const s = await open(), mine = s.attempt(input(0, { answer: 'mine' })), other = attempt(pool('n4-part', 'practice')[1]!, '2020-01-01');
    const state = { attempts: [{ ...mine, answer: 'forged' }, other], events: [], sessions: [], results: [], settings: [], cloud: null };
    expect((await s.merge(state)).attempts).toBe(1); expect((await s.merge(state)).attempts).toBe(0);
    expect(s.getData().attempts.map((x) => x.id)).toEqual([other.id, mine.id]); expect(s.getData().attempts[1]!.answer).toBe('mine');
  });
  it('newer preferences win and older ones are ignored', async () => {
    const s = await open(); s.setNote('n4-part', 'new');
    await s.merge({ attempts: [], events: [], sessions: [], results: [], settings: [{ key: 'note:n4-part', value: 'old', updatedAt: '2020-01-01T00:00:00.000Z' }], cloud: null }); expect(s.getData().notes['n4-part']).toBe('new');
    await s.merge({ attempts: [], events: [], sessions: [], results: [], settings: [{ key: 'note:n4-part', value: 'newest', updatedAt: '2999-01-01T00:00:00.000Z' }], cloud: null }); expect(s.getData().notes['n4-part']).toBe('newest');
  });
  it('accounts on one device do not see each other', async () => {
    const a = await open('one'), b = await open('two'); a.attempt(input(0)); await flush(a); expect(b.getData().attempts).toHaveLength(0); await a.destroy(); expect((await open('one')).getData().attempts).toHaveLength(0);
  });
});

describe('export and import', () => {
  const file = async () => { const s = await open(); s.attempt(input(0)); s.attempt(input(1, { correctness: 'incorrect', answer: '1' })); s.setNote('n4-part', '<b>x</b>'); await flush(s); return { s, text: JSON.stringify(await buildExport(s, content)) }; };
  /** Re-signs a changed payload, as a careful attacker would. */
  const forge = async (text: string, change: (p: Record<string, unknown>) => void) => {
    const p = JSON.parse(text) as Record<string, unknown>; delete p.checksum; change(p);
    const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(p))))].map((b) => b.toString(16).padStart(2, '0')).join(''); return JSON.stringify({ ...p, checksum: h });
  };
  it('round-trips everything', async () => {
    const { s, text } = await file(), r = await parseImport(text, content); if (!r.ok) throw new Error(r.error);
    const t = await open(); await t.merge({ ...r.state, cloud: null }); const a = s.getData(), b = t.getData();
    expect(b.attempts).toEqual(a.attempts); expect(b.notes).toEqual(a.notes); expect(new Set(b.events.map((e) => e.id))).toEqual(new Set(a.events.map((e) => e.id)));
  });
  it('refuses damaged, foreign, newer and malformed files', async () => {
    const { text } = await file(), code = async (x: string) => { const r = await parseImport(x, content); return r.ok ? 'ok' : r.error; };
    expect(await code('{')).toBe('not-json'); expect(await code('{"app":"other"}')).toBe('wrong-file'); expect(await code(text.replace('"incorrect"', '"correct"'))).toBe('damaged');
    expect(await code(await forge(text, (p) => { p.schemaVersion = 99; }))).toBe('newer-version');
    expect(await code(await forge(text, (p) => { (p.attempts as Record<string, unknown>[])[0]!.correctness = 'mastered'; }))).toBe('invalid-record');
    expect(await code(await forge(text, (p) => { (p.attempts as Record<string, unknown>[])[0]!.id = '../../x'; }))).toBe('invalid-record');
    expect(await code(await forge(text, (p) => { (p.settings as unknown[]).push({ key: '__proto__', value: { polluted: true }, updatedAt: '2027-01-01T00:00:00Z' }); }))).toBe('invalid-record');
  });
  it('drops unknown fields instead of carrying them along', async () => {
    const { text } = await file(), r = await parseImport(await forge(text, (p) => { (p.attempts as Record<string, unknown>[])[0]!.extra = 'x'; }), content); expect(r.ok && 'extra' in r.state.attempts[0]!).toBe(false);
  });
});

describe('mathematical text', () => {
  it('displays every supplied text without changing a character', () => {
    for (const l of content.lessons) for (const s of JSON.stringify([l.explanation, l.workedExamples]).split('"')) expect(mathSource(parseMath(s))).toBe(s);
    for (const q of content.question.values()) for (const s of [q.question, q.answer, q.solution, q.hint]) expect(mathSource(parseMath(s))).toBe(s);
  });
  it('recognises fractions and roots', () => { expect(parseMath('2/5')[0]!.kind).toBe('fraction'); expect(parseMath('√9')[0]!.kind).toBe('root'); });
});
describe('typing slips', () => {
  it('asks to fix a malformed number instead of judging it', async () => { const { checkAnswer } = await import('../domain/checker.ts'); for (const x of ['2+*', '5//', '1/0', ')(']) expect(checkAnswer(pool('n4-part', 'practice')[0]!, x).verdict).toBe('invalid'); });
});
