import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/liveBackendE2E.runner.ts'],
    testTimeout: 90000,
  },
});

