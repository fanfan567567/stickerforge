import { defineConfig } from 'vitest/config';
import { resolve } from 'path';

export default defineConfig({
  resolve: {
    alias: {
      '@shared': resolve(__dirname, 'src/shared'),
      electron: resolve(__dirname, 'test/mocks/electron.ts'),
    },
  },
  test: {
    environment: 'node',
    testTimeout: 60000,
    include: ['test/**/*.test.ts'],
  },
});
