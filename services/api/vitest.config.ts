import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    env: {
      NODE_ENV: 'test',
      APP_ENV: 'test',
    },
    setupFiles: ['./src/tests/setup.ts'],
    testTimeout: 10000,
    fileParallelism: false,
  },
});
