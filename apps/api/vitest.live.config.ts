import path from 'node:path';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

// Live suite: calls the REAL configured AI provider using the repository-root .env.
// Run with: npm run test:live-ai -w @copilot/api   (skipped unless a real provider + key are set)
export default defineConfig({
  test: {
    include: ['tests/live/**/*.test.ts'],
    env: loadEnv('', path.resolve(__dirname, '../..'), ''),
    testTimeout: 180_000,
  },
});
