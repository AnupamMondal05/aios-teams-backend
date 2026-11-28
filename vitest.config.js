import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    testTimeout: 10_000,
    fileParallelism: false,
    maxWorkers: 1,
    setupFiles: ['./tests/setup.js']
  }
});
