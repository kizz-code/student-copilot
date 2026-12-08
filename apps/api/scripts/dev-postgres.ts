/**
 * Local development database without installing PostgreSQL system-wide.
 * Runs a real PostgreSQL 17 server (binaries from the `embedded-postgres` npm package)
 * with data stored in <repo>/.pgdata. Keep this terminal open while developing.
 *
 *   npm run db:start
 *
 * Connection string: postgresql://postgres:postgres@localhost:5433/student_copilot
 * If you already have PostgreSQL (local install, Docker, Neon, Supabase, ...), skip this and
 * point DATABASE_URL at it instead.
 */
import fs from 'node:fs';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';

const port = Number(process.env.DEV_PG_PORT ?? 5433);
const dataDir = path.resolve(process.cwd(), process.env.DEV_PG_DIR ?? '../../.pgdata');
const database = process.env.DEV_PG_DATABASE ?? 'student_copilot';

async function main() {
  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: 'postgres',
    password: 'postgres',
    port,
    persistent: true,
    // Force UTF-8 regardless of the OS locale (Windows defaults to WIN1252).
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
  });
  const fresh = !fs.existsSync(path.join(dataDir, 'PG_VERSION'));
  if (fresh) {
    console.log(`[db] initialising a new PostgreSQL cluster in ${dataDir}`);
    await pg.initialise();
  }
  await pg.start();
  try {
    await pg.createDatabase(database);
    console.log(`[db] created database "${database}"`);
  } catch {
    // Database already exists.
  }
  console.log(`[db] PostgreSQL running: postgresql://postgres:postgres@localhost:${port}/${database}`);
  console.log('[db] Press Ctrl+C to stop.');

  const stop = async () => {
    console.log('\n[db] stopping PostgreSQL...');
    await pg.stop();
    process.exit(0);
  };
  process.on('SIGINT', () => void stop());
  process.on('SIGTERM', () => void stop());
  setInterval(() => undefined, 1 << 30);
}

main().catch((error) => {
  console.error('[db] failed to start embedded PostgreSQL:', error);
  process.exit(1);
});
