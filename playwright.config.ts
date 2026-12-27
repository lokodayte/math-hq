import { defineConfig, devices } from '@playwright/test';

/** Two real production builds: one without accounts, one connected to the local test database. */
export default defineConfig({
  testDir: 'tests/e2e', timeout: 30_000, globalTimeout: 300_000, expect: { timeout: 7_000 }, fullyParallel: true, workers: process.env.CI ? 2 : 4, retries: process.env.CI ? 1 : 0, reporter: [['list']],
  globalSetup: './tests/support/e2e-setup.ts',
  use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 860 }, locale: 'en-US', timezoneId: 'America/New_York', ...(process.env.CI ? {} : { channel: 'chrome' }), screenshot: 'only-on-failure', trace: 'retain-on-failure' },
});
