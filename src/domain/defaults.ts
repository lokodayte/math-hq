import type { Settings } from './types.ts';
export const defaultSettings = (): Settings => ({
  nickname: '', grade: null, dailyMinutes: 30, goal: 'foundation', schoolTopic: null, startLesson: null, trackView: 'all', theme: 'light', themeSetAt: '',
  timeZone: 'Asia/Yerevan', restWeekdays: [], restDates: [], paused: false, onboarded: false, mapHintSeen: false, minutesSetAt: '',
  startWith: 'explanation', celebrations: true, shortDay: null,
});
/** Earlier versions stored 'system' for everyone. Without a recorded choice it means "never chosen", which is light. */
export const effectiveTheme = (s: Pick<Settings, 'theme' | 'themeSetAt'>): Settings['theme'] => (s.theme === 'system' && !s.themeSetAt ? 'light' : s.theme);
