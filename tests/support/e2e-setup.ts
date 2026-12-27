import { execFile } from 'node:child_process';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { serve } from './static-server.ts';
import { startEmulator } from './supabase-emulator.ts';

export const LOCAL = 'http://127.0.0.1:4310/math-hq/', CLOUD = 'http://127.0.0.1:4311/math-hq/', RELEASES = 'http://127.0.0.1:4312/math-hq/', API = 'http://127.0.0.1:54398';
const run = promisify(execFile);
const build = (out: string, env: Record<string, string>) => run('npx', ['vite', 'build', '--outDir', out, '--emptyOutDir', '--logLevel', 'error'], { env: { ...process.env, ...env } });

export default async function setup() {
  const local = resolve('node_modules/.cache/e2e/local'), cloud = resolve('node_modules/.cache/e2e/cloud');
  // One after the other: Vite allows a single build per project at a time.
  await build(local, { VITE_SUPABASE_URL: '', VITE_SUPABASE_PUBLISHABLE_KEY: '' });
  await build(cloud, { VITE_SUPABASE_URL: API, VITE_SUPABASE_PUBLISHABLE_KEY: 'test-publishable-key' });
  const emulator = await startEmulator(54398);
  const stops = await Promise.all([serve(local, 4310), serve(cloud, 4311), serve(local, 4312)]);
  return async () => { for (const stop of stops) stop(); await emulator.close(); };
}
