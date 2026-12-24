import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  // Same file names as the Python suite: tests/<tier>/test_<name>.ts
  testMatch: '**/test_*.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: [['list'], ['allure-playwright', { resultsDir: 'allure-results' }]],
  use: {
    // Use the installed Google Chrome, so `npx playwright install` is not required.
    channel: 'chrome',
    headless: true,
    trace: 'retain-on-failure',
  },
});
