import { defineConfig } from 'vitest/config';
import { testEnvironment } from './test/test-environment.js';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    env: testEnvironment,
    // One database per run: apply migrations first, then reset between files.
    globalSetup: ['./test/global-setup.ts'],
    fileParallelism: false,
  },
});
