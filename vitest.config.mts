import { defineConfig } from 'vitest/config';

// Tests of the agent framework itself. The SauceDemo suite in tests/ runs with Playwright.
export default defineConfig({
  test: { include: ['framework_tests/**/*.test.ts'], testTimeout: 60_000 },
});
