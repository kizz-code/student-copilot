import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';

/**
 * Integration tests run against a real PostgreSQL database.
 * - If TEST_DATABASE_URL is set, that database is used (it will be migrated and seeded).
 * - Otherwise a throw-away embedded PostgreSQL 17 instance is started on port 5434.
 */
const here = path.dirname(fileURLToPath(import.meta.url));

export const TEST_PORT = 5434;
export const DEFAULT_TEST_URL = `postgresql://postgres:postgres@localhost:${TEST_PORT}/copilot_test`;

export default async function setup() {
  let pg: EmbeddedPostgres | null = null;
  const url = process.env.TEST_DATABASE_URL ?? DEFAULT_TEST_URL;

  if (!process.env.TEST_DATABASE_URL) {
    const dir = path.resolve(here, '../../../../.pgdata-test');
    fs.rmSync(dir, { recursive: true, force: true });
    pg = new EmbeddedPostgres({
      databaseDir: dir,
      user: 'postgres',
      password: 'postgres',
      port: TEST_PORT,
      persistent: false,
      initdbFlags: ['--encoding=UTF8', '--locale=C'],
      onLog: () => undefined,
    });
    await pg.initialise();
    await pg.start();
    await pg.createDatabase('copilot_test');
  }

  const env = { ...process.env, DATABASE_URL: url };
  const cwd = path.resolve(here, '../..');
  execSync('npx prisma migrate deploy', { cwd, env, stdio: 'pipe' });
  execSync('npx tsx prisma/seed.ts', { cwd, env: { ...env, ADMIN_EMAIL: '', ADMIN_PASSWORD: '' }, stdio: 'pipe' });

  return async () => {
    if (pg) await pg.stop();
  };
}
