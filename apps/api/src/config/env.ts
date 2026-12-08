import { z } from 'zod';

const bool = (def: boolean) =>
  z
    .string()
    .optional()
    .transform((v) => (v === undefined || v === '' ? def : ['1', 'true', 'yes', 'on'].includes(v.toLowerCase())));

const num = (def: number) =>
  z
    .string()
    .optional()
    .transform((v) => (v === undefined || v === '' ? def : Number(v)))
    .pipe(z.number().finite());

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: num(4000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  WEB_ORIGIN: z.string().default('http://localhost:3000'),
  SESSION_SECRET: z.string().min(16, 'SESSION_SECRET must be at least 16 characters'),
  SESSION_TTL_DAYS: num(7),
  COOKIE_SECURE: z.string().optional(),
  TRUST_PROXY: bool(false),

  AI_PROVIDER: z.enum(['ollama', 'gemini', 'anthropic', 'openai', 'mock', '']).optional().transform((v) => (v ? v : undefined)),
  AI_MODEL: z.string().optional(),
  AI_TIMEOUT_MS: num(120_000),
  AI_VALIDATION_RETRIES: num(1),
  AI_ALLOW_MOCK_IN_PRODUCTION: bool(false),
  ANTHROPIC_API_KEY: z.string().optional(),
  ANTHROPIC_EFFORT: z.enum(['low', 'medium', 'high', 'xhigh', 'max']).default('medium'),
  ANTHROPIC_FALLBACKS: z.enum(['default', 'off']).default('default'),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_BASE_URL: z.string().default('https://api.openai.com/v1'),
  // Ollama runs open models locally for free; no API key.
  OLLAMA_BASE_URL: z.string().default('http://127.0.0.1:11434'),
  OLLAMA_NUM_CTX: num(8192),
  OLLAMA_KEEP_ALIVE: z.string().default('30m'),
  OLLAMA_TIMEOUT_MS: num(300_000),
  // Google Gemini's free tier through its OpenAI-compatible endpoint.
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_BASE_URL: z.string().default('https://generativelanguage.googleapis.com/v1beta/openai'),

  EMBEDDINGS_ENABLED: bool(true),
  EMBEDDINGS_MODEL: z.string().default('Xenova/all-MiniLM-L6-v2'),
  EMBEDDINGS_CACHE_DIR: z.string().default('.model-cache'),

  RECOMMEND_WEIGHT_SKILL: num(0.3),
  RECOMMEND_WEIGHT_DOMAIN: num(0.2),
  RECOMMEND_WEIGHT_DIFFICULTY: num(0.15),
  RECOMMEND_WEIGHT_OBJECTIVE: num(0.25),
  RECOMMEND_WEIGHT_TIME: num(0.1),
  RECOMMEND_MIN_SCORE: num(0.55),
  RECOMMEND_MIN_RESULTS: num(5),
  RECOMMEND_MAX_RESULTS: num(12),
  RECOMMEND_AI_MIN_SCORE: num(0.35),

  UPLOAD_MAX_MB: num(10),
  QUIZ_MIN_TEXT_CHARS: num(300),
  QUIZ_MAX_SOURCE_CHARS: num(48_000),
  QUIZ_CHUNK_CHARS: num(4_000),
  QUIZ_LLM_GRADING: bool(true),

  RATE_LIMIT_AI_PER_HOUR: num(40),
  RATE_LIMIT_UPLOAD_PER_HOUR: num(30),
  RATE_LIMIT_AUTH_PER_15MIN: num(20),
});

export type Env = z.infer<typeof envSchema>;

function loadEnv(): Env {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    // Fail fast with a readable message instead of a stack trace.
    console.error(`\nInvalid environment configuration:\n${lines}\n\nCopy .env.example to .env and fill in the values.\n`);
    process.exit(1);
  }
  return parsed.data;
}

export const env = loadEnv();

export const isProduction = env.NODE_ENV === 'production';
export const isTest = env.NODE_ENV === 'test';
export const cookieSecure = env.COOKIE_SECURE ? env.COOKIE_SECURE === 'true' : isProduction;
