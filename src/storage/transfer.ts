import type { Content } from '../data/content.ts';
import { EVENT_TYPES, type ActivityEvent, type AssessmentResult, type Attempt, type StudySession } from '../domain/types.ts';
import { isValidDay, isValidTimeZone } from '../domain/dates.ts';
import type { AppStore, RemoteState } from './store.ts';

export const SCHEMA_VERSION = 1;
export const MAX_IMPORT_BYTES = 25 * 1024 * 1024;
interface Payload extends Omit<RemoteState, 'cloud'> { app: 'math-hq'; schemaVersion: number; contentVersion: string; exportedAt: string }
export interface ExportFile extends Payload { checksum: string }

async function sha256(text: string): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export async function buildExport(store: AppStore, content: Content): Promise<ExportFile> {
  const d = store.getData();
  const payload: Payload = { app: 'math-hq', schemaVersion: SCHEMA_VERSION, contentVersion: content.manifest.version, exportedAt: new Date().toISOString(), attempts: d.attempts, events: d.events, sessions: d.sessions, results: d.results, settings: store.settingRows() };
  return { ...payload, checksum: await sha256(JSON.stringify(payload)) };
}

export type ImportError = 'too-large' | 'not-json' | 'wrong-file' | 'newer-version' | 'damaged' | 'invalid-record';
export type ImportResult = { ok: true; state: Omit<RemoteState, 'cloud'>; exportedAt: string; unknownLessons: number } | { ok: false; error: ImportError };

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;
const strOrNull = (v: unknown, max: number) => v === null || str(v, max);
const int = (v: unknown, max: number) => Number.isSafeInteger(v) && (v as number) >= 0 && (v as number) <= max;
const oneOf = (v: unknown, list: readonly string[]) => typeof v === 'string' && list.includes(v);
const instant = (v: unknown) => str(v, 40) && !Number.isNaN(Date.parse(v));
const uuid = (v: unknown) => str(v, 36) && /^[0-9a-f-]{36}$/i.test(v);
const day = (v: unknown) => str(v, 10) && isValidDay(v);
const pickSnapshot = (s: Rec) => ({ question: s.question, answer: s.answer, solution: s.solution, hint: s.hint, difficulty: s.difficulty, answerMode: s.answerMode });

/** Copies known fields only; anything unexpected in a file is dropped, and a wrong type rejects the whole file. */
function attempt(v: unknown): Attempt | null {
  if (!isRec(v) || !isRec(v.snapshot)) return null;
  const s = v.snapshot;
  const ok = uuid(v.id) && str(v.sessionId, 40) && str(v.lessonId, 40) && str(v.questionId, 60) && oneOf(v.pool, ['practice', 'mastery', 'review', 'diagnostic'])
    && oneOf(v.context, ['practice', 'check', 'review', 'refresh', 'diagnostic', 'exam', 'assignment', 'assessment']) && strOrNull(v.contextId, 80) && str(v.answer, 400) && str(v.expected, 400)
    && oneOf(v.correctness, ['correct', 'incorrect', 'self-reviewed', 'unverified']) && strOrNull(v.detail, 40) && (v.selfVerdict === null || oneOf(v.selfVerdict, ['understood', 'not-yet'])) && strOrNull(v.reasoning, 4000)
    && int(v.attemptNumber, 1000) && int(v.hintsUsed, 100) && typeof v.solutionShown === 'boolean' && int(v.activeMs, 86_400_000) && instant(v.at) && day(v.day) && str(v.questionVersion, 20)
    && str(s.question, 2000) && str(s.answer, 400) && str(s.solution, 4000) && str(s.hint, 4000) && oneOf(s.difficulty, ['basic', 'standard', 'transfer']) && oneOf(s.answerMode, ['rational', 'reviewable'])
    && Array.isArray(v.tags) && v.tags.length <= 10 && v.tags.every((t) => str(t, 60)) && (v.params === null || (isRec(v.params) && Object.values(v.params).every((n) => typeof n === 'number')));
  if (!ok) return null;
  const { id, sessionId, lessonId, questionId, pool, context, contextId, answer, expected, correctness, detail, selfVerdict, reasoning, attemptNumber, hintsUsed, solutionShown, activeMs, at, day: d, questionVersion, params, tags } = v;
  return { id, sessionId, lessonId, questionId, pool, context, contextId, answer, expected, correctness, detail, selfVerdict, reasoning, attemptNumber, hintsUsed, solutionShown, activeMs, at, day: d, questionVersion, snapshot: pickSnapshot(s), params, tags } as unknown as Attempt;
}
function event(v: unknown): ActivityEvent | null {
  if (!isRec(v) || !uuid(v.id) || !str(v.sessionId, 40) || !oneOf(v.type, EVENT_TYPES) || !strOrNull(v.lessonId, 40) || !strOrNull(v.questionId, 60) || !instant(v.at) || !day(v.day) || !isRec(v.data) || JSON.stringify(v.data).length > 4000) return null;
  const { id, sessionId, type, lessonId, questionId, at, day: d, data } = v;
  return { id, sessionId, type, lessonId, questionId, at, day: d, data } as unknown as ActivityEvent;
}
function session(v: unknown): StudySession | null {
  if (!isRec(v) || !uuid(v.id) || !instant(v.startedAt) || !instant(v.lastActiveAt) || !(v.endedAt === null || instant(v.endedAt)) || !day(v.day) || !int(v.activeMs, 86_400_000) || !oneOf(v.state, ['active', 'paused', 'ended']) || !strOrNull(v.lessonId, 40)) return null;
  const { id, startedAt, lastActiveAt, endedAt, day: d, activeMs, lessonId } = v;
  return { id, startedAt, lastActiveAt, endedAt, day: d, activeMs, state: 'ended', lessonId } as unknown as StudySession;
}
function result(v: unknown): AssessmentResult | null {
  if (!isRec(v) || !uuid(v.id) || !oneOf(v.kind, ['exam', 'diagnostic', 'assignment']) || !str(v.contextId, 80) || !instant(v.at) || !day(v.day) || !int(v.correct, 200) || !int(v.incorrect, 200) || !int(v.pending, 200)
    || !Array.isArray(v.attemptIds) || !v.attemptIds.every(uuid) || !Array.isArray(v.lessonIds) || !v.lessonIds.every((x) => str(x, 40))) return null;
  const { id, kind, contextId, at, day: d, attemptIds, correct, incorrect, pending, lessonIds } = v;
  return { id, kind, contextId, at, day: d, attemptIds, correct, incorrect, pending, lessonIds } as unknown as AssessmentResult;
}
function setting(v: unknown): RemoteState['settings'][number] | null {
  if (!isRec(v) || !str(v.key, 60) || !instant(v.updatedAt)) return null;
  const { key, value, updatedAt } = v as { key: string; value: unknown; updatedAt: string };
  if (/^bookmark:[a-z0-9-]{1,40}$/.test(key)) return typeof value === 'boolean' ? { key, value, updatedAt } : null;
  if (/^note:[a-z0-9-]{1,40}$/.test(key)) return str(value, 4000) ? { key, value, updatedAt } : null;
  if (key !== 'settings' || !isRec(value)) return null;
  const s = value;
  const ok = str(s.nickname, 60) && (s.grade === null || (int(s.grade, 12) && (s.grade as number) >= 4)) && int(s.dailyMinutes, 240) && (s.dailyMinutes as number) >= 5 && oneOf(s.goal, ['foundation', 'school']) && strOrNull(s.schoolTopic, 40) && strOrNull(s.startLesson, 40)
    && oneOf(s.trackView, ['all', 'standard']) && oneOf(s.theme, ['system', 'light', 'dark']) && str(s.timeZone, 64) && isValidTimeZone(s.timeZone) && Array.isArray(s.restWeekdays) && s.restWeekdays.every((d) => int(d, 6))
    && Array.isArray(s.restDates) && s.restDates.length <= 400 && s.restDates.every(day) && typeof s.paused === 'boolean';
  if (!ok) return null;
  const { nickname, grade, dailyMinutes, goal, schoolTopic, startLesson, trackView, theme, timeZone, restWeekdays, restDates, paused } = s;
  return { key, updatedAt, value: { nickname, grade, dailyMinutes, goal, schoolTopic, startLesson, trackView, theme, timeZone, restWeekdays, restDates, paused, onboarded: true, mapHintSeen: s.mapHintSeen === true, themeSetAt: str(s.themeSetAt, 40) ? s.themeSetAt : '', startWith: s.startWith === 'examples' ? 'examples' : 'explanation', celebrations: s.celebrations !== false, shortDay: day(s.shortDay) ? s.shortDay : null, minutesSetAt: str(s.minutesSetAt, 40) ? s.minutesSetAt : '' } };
}

export async function parseImport(text: string, content: Content): Promise<ImportResult> {
  const fail = (error: ImportError): ImportResult => ({ ok: false, error });
  if (text.length > MAX_IMPORT_BYTES) return fail('too-large');
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return fail('not-json'); }
  if (!isRec(raw) || raw.app !== 'math-hq' || !str(raw.exportedAt, 40)) return fail('wrong-file');
  if (!int(raw.schemaVersion, 1000) || (raw.schemaVersion as number) > SCHEMA_VERSION) return fail('newer-version');
  const { checksum, ...payload } = raw;
  if (checksum !== (await sha256(JSON.stringify(payload)))) return fail('damaged');
  const all = <T>(list: unknown, max: number, parse: (v: unknown) => T | null): T[] | null => {
    if (!Array.isArray(list) || list.length > max) return null;
    const out = list.map(parse);
    return out.every((x) => x !== null) ? (out as T[]) : null;
  };
  const attempts = all(raw.attempts, 200_000, attempt), events = all(raw.events, 1_000_000, event), sessions = all(raw.sessions, 50_000, session), results = all(raw.results, 20_000, result), settings = all(raw.settings, 1_000, setting);
  if (!attempts || !events || !sessions || !results || !settings) return fail('invalid-record');
  return { ok: true, state: { attempts, events, sessions, results, settings }, exportedAt: raw.exportedAt, unknownLessons: new Set(attempts.filter((a) => !content.lesson.has(a.lessonId)).map((a) => a.lessonId)).size };
}

export function download(name: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
