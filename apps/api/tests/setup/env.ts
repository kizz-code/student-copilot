// Test environment: real PostgreSQL test database + the MOCK AI provider (no network calls).
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5434/copilot_test';
process.env.SESSION_SECRET = 'test-session-secret-at-least-16-chars';
process.env.AI_PROVIDER = 'mock';
process.env.EMBEDDINGS_ENABLED = 'false';
process.env.WEB_ORIGIN = 'http://localhost:3000';
process.env.UPLOAD_MAX_MB = '1';
process.env.QUIZ_MIN_TEXT_CHARS = '300';
process.env.QUIZ_LLM_GRADING = 'true';
process.env.RECOMMEND_MIN_RESULTS = '5';
