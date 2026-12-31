import { defineConfig } from 'vitest/config';

// Tests of the agent framework itself. The suite for the shop in tests/ runs with Playwright.
// SANDBOX=off, because some of them start Playwright on small tests of their own.
export default defineConfig({
  test: { include: ['framework_tests/**/*.test.ts'], testTimeout: 60_000, env: { SANDBOX: 'off' } },
});
