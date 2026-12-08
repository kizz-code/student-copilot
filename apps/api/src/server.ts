import { aiStatus, warmUpAi } from './ai';
import { createApp } from './create-app';
import { env } from './config/env';
import { prisma } from './lib/prisma';
import { purgeExpiredSessions } from './lib/session';
import { purgeUnacceptedIdeas } from './modules/projects/recommendation.service';
import { warmUpEmbeddings } from './nlp/embeddings';

const HOUR = 60 * 60 * 1000;

async function main() {
  try {
    await prisma.$connect();
  } catch (error) {
    console.error('[db] could not connect to PostgreSQL. Check DATABASE_URL and that the database is running.');
    console.error((error as Error).message);
    process.exit(1);
  }

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    const ai = aiStatus();
    console.log(`[api] Student Co-Pilot API listening on http://localhost:${env.PORT}`);
    console.log(`[api] AI provider: ${ai.provider} (${ai.mode}${ai.configured ? `, model ${ai.model}` : ''})`);
    if (ai.mode === 'mock') console.warn('[api] AI_PROVIDER=mock: responses are deterministic templates, not real AI output.');
    if (ai.mode === 'unconfigured') console.warn('[api] No AI provider configured, so generation endpoints return 503.');
  });

  // Load the sentence-transformer model in the background (falls back to TF-IDF if unavailable).
  void warmUpEmbeddings();
  // Local models (Ollama) take a while to load the first time; do it before a student waits.
  void warmUpAi();

  const housekeeping = async () => {
    await purgeExpiredSessions().catch(() => undefined);
    await purgeUnacceptedIdeas().catch(() => undefined);
  };
  void housekeeping();
  const timer = setInterval(housekeeping, 6 * HOUR);

  const shutdown = async (signal: string) => {
    console.log(`[api] ${signal} received, shutting down`);
    clearInterval(timer);
    server.close();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

void main();
