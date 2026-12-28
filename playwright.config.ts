import { defineConfig } from '@playwright/test';

// Set only inside the sandbox (sandbox/compose.yaml): the one way out, to the allowed sites.
const sandboxProxy = process.env.SANDBOX_PROXY;

export default defineConfig({
  testDir: 'tests',
  // Same file names as the Python suite: tests/<tier>/test_<name>.ts
  testMatch: '**/test_*.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: [['list'], ['allure-playwright', { resultsDir: 'allure-results' }]],
  use: {
    // Use the installed Google Chrome, so `npx playwright install` is not required.
    // The sandbox has only Playwright's own Chromium.
    channel: sandboxProxy ? undefined : 'chrome',
    proxy: sandboxProxy ? { server: sandboxProxy } : undefined,
    headless: true,
    trace: 'retain-on-failure',
  },
});
