import { defineConfig } from 'vitest/config';

// Default suite: uses a real PostgreSQL test database (started automatically via
// embedded-postgres unless TEST_DATABASE_URL is provided) and the MOCK AI provider.
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    exclude: ['tests/live/**'],
    globalSetup: ['tests/setup/global-setup.ts'],
    setupFiles: ['tests/setup/env.ts'],
    pool: 'forks',
    poolOptions: { forks: { singleFork: true } },
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
});
