import type { Settings } from './types.ts';
export const defaultSettings = (): Settings => ({
  nickname: '', grade: null, dailyMinutes: 30, goal: 'foundation', schoolTopic: null, startLesson: null, trackView: 'all', theme: 'system',
  timeZone: 'Asia/Yerevan', restWeekdays: [], restDates: [], paused: false, onboarded: false, mapHintSeen: false, minutesSetAt: '',
});
