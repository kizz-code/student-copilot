import { Router, type Request, type Response } from 'express';
import { QUIZ_MAX_QUESTIONS, QUIZ_MIN_QUESTIONS, type SystemStatusDTO } from '@copilot/shared';
import { aiStatus } from '../../ai';
import { env } from '../../config/env';
import { ok } from '../../lib/http';
import { prisma } from '../../lib/prisma';
import { statusLimiter } from '../../middleware/security';
import { embeddingStatus } from '../../nlp/embeddings';

export const systemRouter = Router();

const DB_PROBE_TTL_MS = 5_000;
let dbProbe: { at: number; result: Promise<SystemStatusDTO['database']> } | null = null;

// The probe result is reused for a few seconds so repeated calls do not each hit the database.
function databaseStatus() {
  if (!dbProbe || Date.now() - dbProbe.at > DB_PROBE_TTL_MS) {
    const result = prisma.$queryRaw`SELECT 1`.then(
      () => 'ok' as const,
      () => 'error' as const,
    );
    dbProbe = { at: Date.now(), result };
  }
  return dbProbe.result;
}

// Public status for the UI banners.
systemRouter.get('/status', statusLimiter, async (_req: Request, res: Response) => {
  const data: SystemStatusDTO = {
    ai: aiStatus(),
    embeddings: embeddingStatus(),
    limits: { maxUploadMb: env.UPLOAD_MAX_MB, maxQuestions: QUIZ_MAX_QUESTIONS, minQuestions: QUIZ_MIN_QUESTIONS },
    database: await databaseStatus(),
  };
  ok(res, data);
});

systemRouter.get('/health', (_req: Request, res: Response) => {
  ok(res, { status: 'ok' });
});
