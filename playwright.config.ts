import fs from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { defineConfig } from '@playwright/test';

// Set only inside the sandbox (sandbox/compose.yaml): the one way out, to the allowed sites.
const sandboxProxy = process.env.SANDBOX_PROXY;

// With SANDBOX=docker, nothing runs a test on this machine by accident: not npx, not an editor.
// The same setting as sandboxSetting() in config.ts, which can't be imported here: the sandbox doesn't mount it.
const envFile = path.join(__dirname, '.env');
const sandbox = process.env.SANDBOX ?? (fs.existsSync(envFile) ? parseEnv(fs.readFileSync(envFile, 'utf8')).SANDBOX : undefined);
if (!sandboxProxy && sandbox && sandbox !== 'off') {
  throw new Error('SANDBOX is on, so tests may not run directly on this machine. Use npm test, or put SANDBOX=off in front of the command.');
}

export default defineConfig({
  testDir: 'tests',
  // tests/<tier>/test_<name>.ts, with its values in tests/params/<tier>/<name>.yaml
  testMatch: '**/test_*.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: [['list'], ['allure-playwright', { resultsDir: 'allure-results' }]],
  use: {
    // Use the installed Google Chrome, so `npx playwright install` is not required.
    // The sandbox has only Playwright's own Chromium.
    channel: sandboxProxy ? undefined : 'chrome',
    // The shops run next to the test, not behind the proxy.
    proxy: sandboxProxy ? { server: sandboxProxy, bypass: '127.0.0.1' } : undefined,
    headless: true,
    trace: 'retain-on-failure',
  },
});
