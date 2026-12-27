/// <reference types="vitest/config" />
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** Writes dist/sw.js with a precache list and a build hash, so an old cache can never hide new content. */
function serviceWorker(): Plugin {
  let outDir = 'dist';
  return {
    name: 'math-hq-service-worker',
    apply: 'build',
    configResolved(config) { outDir = config.build.outDir; },
    closeBundle() {
      const files: string[] = [];
      const walk = (dir: string) => {
        for (const name of readdirSync(dir)) {
          const full = join(dir, name);
          if (statSync(full).isDirectory()) walk(full);
          else files.push(relative(outDir, full).split('\\').join('/'));
        }
      };
      walk(outDir);
      const precache = files.filter((f) => f !== 'sw.js' && !f.endsWith('.map') && !/-(cyrillic|vietnamese|devanagari)/.test(f)).sort();
      const hash = createHash('sha256');
      for (const f of precache) hash.update(f).update(readFileSync(join(outDir, f)));
      const source = readFileSync('src/app/sw.template.js', 'utf8')
        .replace('__VERSION__', hash.digest('hex').slice(0, 12))
        .replace("'__PRECACHE__'", JSON.stringify(precache));
      writeFileSync(join(outDir, 'sw.js'), source);
    },
  };
}

/** Everything named VITE_* ends up in the public website, so a privileged key must stop the build. */
function refuseSecretKeys(): Plugin {
  return {
    name: 'math-hq-refuse-secret-keys',
    configResolved(config) {
      const key = String(config.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? ''), body = key.split('.')[1];
      const role = body ? /"role":"service_role"/.test(Buffer.from(body, 'base64url').toString()) : false;
      if (key.startsWith('sb_secret_') || role) throw new Error('VITE_SUPABASE_PUBLISHABLE_KEY holds a SECRET key. Use the publishable key, and replace the secret one in Supabase.');
    },
  };
}

export default defineConfig({
  // Relative base: the same build works at https://<user>.github.io/math-hq/ and at a domain root.
  base: './',
  plugins: [refuseSecretKeys(), react(), serviceWorker()],
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
  server: { port: 5173 },
  test: { include: ['src/tests/**/*.test.ts', 'tests/db/**/*.test.ts'], testTimeout: 30_000, hookTimeout: 60_000 },
});
