import { defineConfig, devices } from '@playwright/test';

const PORT = 8799;
/** The computers of GitHub are slow: four browsers starting at once there leave no time for the pages. */
const CI = Boolean(process.env.CI);

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: CI ? 2 : 4,
  timeout: 45_000,
  expect: { timeout: 8_000 },
  // On GitHub the reason of a failure also stands on the page of the run, open to anyone, not only in its log.
  reporter: CI ? [['list'], ['github']] : 'list',
  use: { baseURL: `http://localhost:${PORT}`, serviceWorkers: 'block', trace: 'retain-on-failure', locale: 'en-GB', actionTimeout: CI ? 15_000 : 6_000 },
  projects: [
    { name: 'api', testMatch: 'api.spec.ts' },
    { name: 'admin', testMatch: 'admin.spec.ts' },
    { name: 'desktop', testMatch: 'app.spec.ts', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'firefox', testMatch: 'app.spec.ts', use: { ...devices['Desktop Firefox'], viewport: { width: 1280, height: 800 } } },
    { name: 'tablet', testMatch: 'app.spec.ts', use: { ...devices['iPad Mini'] } },
    { name: 'phone', testMatch: 'app.spec.ts', use: { ...devices['iPhone 13'] } },
    { name: 'small-android', testMatch: 'app.spec.ts', use: { ...devices['Galaxy S9+'], viewport: { width: 320, height: 658 } } },
  ],
  webServer: [{
    command: 'node e2e/mail.mjs',
    url: 'http://localhost:8798',
    reuseExistingServer: true,
  }, {
    command: `npx wrangler d1 migrations apply DB --local --env test && npx wrangler d1 execute DB --local --env test --file e2e/setup.sql && npx wrangler dev --env test --port ${PORT}`,
    url: `http://localhost:${PORT}/api/session`,
    reuseExistingServer: true,
    timeout: 60_000,
  }],
});
