import { PrismaClient } from '@prisma/client';

declare global {
  // eslint-disable-next-line no-var
  var __copilotPrisma: PrismaClient | undefined;
}

// Reuse one client across hot reloads in development.
export const prisma = globalThis.__copilotPrisma ?? new PrismaClient({ log: ['warn', 'error'] });
if (process.env.NODE_ENV !== 'production') globalThis.__copilotPrisma = prisma;
