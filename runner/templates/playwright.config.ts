import { defineConfig, devices } from '@playwright/test';

// Settings come from the environment, so the same tests run against any deployment.
export default defineConfig({
  testDir: './tests',
  globalSetup: './global-setup.ts',
  workers: 1, // tests share one app and its data
  retries: 0,
  timeout: 90_000, // slow public sites; a failing locator still fails after actionTimeout
  expect: { timeout: 5_000 },
  reporter: [['list'], ['json', { outputFile: 'test-results/report.json' }], ['html', { open: 'never' }]],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: process.env.BASE_URL,
    storageState: '.auth/state.json',
    actionTimeout: 8_000,
    navigationTimeout: 60_000,
    trace: 'on',
    video: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
});
