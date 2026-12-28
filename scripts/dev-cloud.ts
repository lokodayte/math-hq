/** Local try-out of accounts and the mentor dashboard: throwaway in-memory database, test accounts, Vite dev server. */
import { spawn } from 'node:child_process';
import { startEmulator } from '../tests/support/supabase-emulator.ts';
const PORT = 54399;
const { db } = await startEmulator(PORT);
await db.addUser('mentor@example.test', 'mentor-test-1'); await db.pg.query(`select private.make_mentor('mentor@example.test')`);
await db.addUser('student@example.test', 'student-test-1');
await db.pg.query(`select private.link_mentor('mentor@example.test', 'student@example.test')`);
await db.pg.query(`update public.profiles set display_name = case when is_minor then 'Test student' else 'Test mentor' end`);
console.log('Test accounts (memory only): mentor@example.test / mentor-test-1, student@example.test / student-test-1');
spawn('npx', ['vite', '--port', process.env.PORT ?? '5174', '--strictPort'], { stdio: 'inherit', env: { ...process.env, VITE_SUPABASE_URL: `http://127.0.0.1:${PORT}`, VITE_SUPABASE_PUBLISHABLE_KEY: 'test-publishable-key' } }).on('exit', (c) => process.exit(c ?? 0));
