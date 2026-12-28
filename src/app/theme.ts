import { useEffect, useSyncExternalStore } from 'react';
import type { Settings } from '../domain/types.ts';

/** Writes the resolved theme to the document. "Like the device" follows the system setting while the page is open. */
export function useTheme(theme: Settings['theme']): void {
  useEffect(() => {
    const dark = matchMedia('(prefers-color-scheme: dark)'), apply = () => {
      const value = theme === 'system' ? (dark.matches ? 'dark' : 'light') : theme;
      document.documentElement.dataset.theme = value;
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--background').trim());
    };
    apply();
    dark.addEventListener('change', apply);
    return () => dark.removeEventListener('change', apply);
  }, [theme]);
}

const KEY = 'math-hq-mentor-theme', listeners = new Set<() => void>();
const stored = (): Settings['theme'] => { const v = localStorage.getItem(KEY); return v === 'dark' || v === 'system' ? v : 'light'; };
/** The mentor's choice belongs to the device they work on; it is not part of any learner's record. */
export function useMentorTheme(): [Settings['theme'], (v: Settings['theme']) => void] {
  const value = useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f); }; }, stored);
  return [value, (v) => { localStorage.setItem(KEY, v); for (const f of listeners) f(); }];
}
