import ui from '../../content/ui.hy.json';
import hy from './hy.json';
import mentorEn from './mentor.en.json';
import mentorHy from './mentor.hy.json';
import sharedEn from './shared.en.json';

/** Supplied labels come first; the application adds only what the supplied file does not name. */
const HY = { ...hy, ...ui, ...mentorHy };
export type Key = keyof typeof HY;
export type Locale = 'hy' | 'en';
type Params = Record<string, string | number>;
const DICTIONARY: Record<Locale, Record<string, string>> = { hy: HY, en: { ...HY, ...sharedEn, ...mentorEn } };

let current: Locale = 'hy';
/** The learner interface is always Armenian. Only the mentor workspace switches, and it is re-mounted when it does. */
export function setLocale(locale: Locale): void { current = locale; if (typeof document !== 'undefined') document.documentElement.lang = locale; }
export const getLocale = () => current;
/** Builds texts in another language than the page around them, for a mentor's bar above the learner's Armenian pages. */
export function inLocale<T>(locale: Locale, build: () => T): T { const was = current; current = locale; try { return build(); } finally { current = was; } }

const fill = (s: string, p?: Params) => (p ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in p ? String(p[k]) : m)) : s);
export const t = (key: Key, params?: Params): string => fill(DICTIONARY[current][key]!, params);
/** For keys built from data values. A missing one is a defect that the localization tests look for. */
export const tx = (key: string, params?: Params): string => { const s = DICTIONARY[current][key]; if (s === undefined) console.error(`missing text: ${key}`); return fill(s ?? DICTIONARY[current]['notCovered']!, params); };
export const hasText = (key: string) => key in DICTIONARY[current];

/* Browsers ship no Armenian calendar names, so the names come from the text file; Intl only converts between time zones. */
const cache = new Map<string, Intl.DateTimeFormat>();
function parts(at: Date, timeZone: string | undefined): { month: number; day: number; year: number; weekday: number; time: string } {
  const key = timeZone ?? '';
  let f = cache.get(key);
  if (!f) { f = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); cache.set(key, f); }
  const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, x.value])), n = (k: string) => Number(p[k]);
  return { month: n('month') - 1, day: n('day'), year: n('year'), weekday: (new Date(Date.UTC(n('year'), n('month') - 1, n('day'))).getUTCDay() + 6) % 7, time: `${p['hour']}:${p['minute']}` };
}
const names = (key: 'months' | 'monthsShort' | 'weekdays' | 'weekdaysShort', i: number) => t(`dates.${key}`).split(' ')[i]!;
const noon = (day: string) => parts(new Date(`${day}T12:00:00Z`), 'UTC');
export const fmtDay = (day: string) => { const p = noon(day); return `${names('months', p.month)} ${p.day}`; };
export const fmtDayShort = (day: string) => { const p = noon(day); return `${names('monthsShort', p.month)} ${p.day}`; };
export const fmtDayLong = (day: string) => `${names('weekdays', noon(day).weekday)}, ${fmtDay(day)}`;
export const fmtDayFull = (day: string) => t('dates.year', { y: noon(day).year, rest: fmtDay(day) });
/** `i` counts from Monday. */
export const weekdayName = (i: number, style: 'short' | 'long' = 'short') => names(style === 'short' ? 'weekdaysShort' : 'weekdays', i);
export const fmtTime = (iso: string, timeZone?: string) => parts(new Date(iso), timeZone).time;
export const fmtDateTime = (iso: string, timeZone?: string) => { const p = parts(new Date(iso), timeZone); return `${names('monthsShort', p.month)} ${p.day}, ${p.time}`; };
export function fmtDuration(ms: number): string {
  const min = Math.round(ms / 60_000);
  if (ms > 0 && min === 0) return t('time.underMinute');
  return min < 60 ? t('time.min', { m: min }) : min % 60 ? t('time.hourMin', { h: Math.floor(min / 60), m: min % 60 }) : t('time.hour', { h: min / 60 });
}
export const fmtMinutes = (m: number) => fmtDuration(m * 60_000);
export const fmtPercent = (v: number) => `${Math.round(v * 100)}%`;
export const fmtNumber = (v: number, digits = 2) => { const s = String(Number(v.toFixed(digits))); return (current === 'hy' ? s.replace('.', ',') : s).replace('-', '−'); };
