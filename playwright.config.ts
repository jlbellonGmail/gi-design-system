import { defineConfig, devices } from '@playwright/test';

// Browser tests for the Theme Engine (E2) and the pilot consumer (E4), served by scripts/dev-server.mjs.
export default defineConfig({
  testMatch: ['packages/theme-engine/e2e/**/*.spec.ts', 'apps/pilot/e2e/**/*.spec.ts'],
  fullyParallel: true,
  workers: 2,
  timeout: 60_000,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [['list'], ['json', { outputFile: 'acceptance/evidence/playwright-results.json' }]],
  use: { baseURL: 'http://127.0.0.1:4173', trace: 'retain-on-failure' },
  webServer: { command: 'node scripts/dev-server.mjs --port 4173', url: 'http://127.0.0.1:4173/e2e/engine.html', reuseExistingServer: !process.env.CI, timeout: 30_000 },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
});
