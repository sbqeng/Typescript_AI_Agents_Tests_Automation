import { defineConfig } from 'vitest/config';

// Attacks run inside the real sandbox. Separate from test:framework, because they need Docker.
export default defineConfig({
  test: { include: ['framework_tests/**/*.docker.ts'], testTimeout: 180_000, hookTimeout: 180_000 },
});
