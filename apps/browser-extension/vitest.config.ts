import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  resolve: {
    alias: {
      '@crypto': path.resolve(__dirname, '../../frontend/src/lib/crypto'),
      '@vaultify-types': path.resolve(__dirname, '../../frontend/src/types'),
    },
  },
  test: {
    environment: 'happy-dom',
    globals: true,
    include: ['tests/**/*.test.ts'],
  },
});

