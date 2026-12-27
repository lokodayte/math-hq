import { useSyncExternalStore } from 'react';

let waiting: ServiceWorker | null = null, requested = false;
const listeners = new Set<() => void>();
const changed = () => { for (const f of listeners) f(); };

export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  let reloading = false;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if ((hadController || requested) && !reloading) { reloading = true; location.reload(); } });
  // A page refreshed at the very moment of installation can miss the worker; it asks to be adopted.
  void navigator.serviceWorker.ready.then((reg) => { if (!navigator.serviceWorker.controller) reg.active?.postMessage('claim'); });
  // Relative URL: the scope is wherever the app is hosted, including a project subpath.
  void navigator.serviceWorker.register('./sw.js').then((reg) => {
    const track = () => { if (reg.waiting && navigator.serviceWorker.controller) { waiting = reg.waiting; changed(); } };
    track();
    reg.addEventListener('updatefound', () => reg.installing?.addEventListener('statechange', track));
    setInterval(() => { if (navigator.onLine) void reg.update().catch(() => {}); }, 60 * 60_000);
  }).catch((e) => console.warn('offline support unavailable', e));
}
export const applyUpdate = () => { requested = true; waiting?.postMessage('skip-waiting'); };
const subscribe = (f: () => void) => { listeners.add(f); addEventListener('online', f); addEventListener('offline', f); return () => { listeners.delete(f); removeEventListener('online', f); removeEventListener('offline', f); }; };
export const useUpdateReady = () => useSyncExternalStore(subscribe, () => waiting !== null);
export const useOnline = () => useSyncExternalStore(subscribe, () => navigator.onLine);
