import { defineConfig, devices } from '@playwright/test';

const size = { viewport: { width: 1280, height: 860 } };
/** Two real production builds: one without accounts, one connected to the local test database. */
export default defineConfig({
  testDir: 'tests/e2e', timeout: 30_000, globalTimeout: 300_000, expect: { timeout: 7_000 }, fullyParallel: true, workers: process.env.CI ? 2 : 4, retries: process.env.CI ? 1 : 0, reporter: [['list']],
  globalSetup: './tests/support/e2e-setup.ts',
  use: { viewport: { width: 1280, height: 860 }, locale: 'en-US', timezoneId: 'America/New_York', screenshot: 'only-on-failure', trace: 'retain-on-failure' },
  // Chrome runs everything. Firefox and WebKit run the learner's application; GitHub installs them, on a computer they run after `npx playwright install firefox webkit`.
  projects: [
    { name: 'chrome', use: { ...devices['Desktop Chrome'], ...size, ...(process.env.CI ? {} : { channel: 'chrome' }) } },
    { name: 'firefox', testMatch: /(student|explorer)\.spec/, use: { ...devices['Desktop Firefox'], ...size } },
    { name: 'webkit', testMatch: /(student|explorer)\.spec/, use: { ...devices['Desktop Safari'], ...size } },
  ],
});
