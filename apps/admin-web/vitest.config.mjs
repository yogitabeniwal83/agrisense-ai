import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    globals: true,
    pool: 'threads',
    maxWorkers: 1,
    fileParallelism: false,
    setupFiles: './src/test/setup.ts',
  },
});
