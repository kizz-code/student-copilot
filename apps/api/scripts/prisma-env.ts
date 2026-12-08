/**
 * Runs the Prisma CLI with the repository-root .env already loaded (tsx --env-file),
 * because Prisma itself only looks for .env files next to the schema/package.
 *   tsx --env-file-if-exists=../../.env scripts/prisma-env.ts migrate dev
 */
import { spawnSync } from 'node:child_process';

const args = process.argv.slice(2);
const result = spawnSync('npx', ['prisma', ...args], { stdio: 'inherit', env: process.env, shell: process.platform === 'win32' });
process.exit(result.status ?? 1);
