# Student Co-Pilot

An AI-powered learning platform for college students with three integrated modules (per the project Synopsis and SRS v1.0):

1. Personalised Roadmap Generation: goal, level, skills, weekly hours and deadline go in; a phased, milestone-based study plan comes out, validated against the time budget and saved with progress tracking.
2. Hybrid AI Project Recommendation: Content-Based Filtering over a curated sample catalog, plus semantic similarity from the all-MiniLM-L6-v2 Sentence Transformer (cosine similarity), plus LLM-generated ideas when too few catalog projects are relevant. Every result shows its score, the reasons it fits, and the skill gaps.
3. Quiz Generation from Notes: PDF / DOCX / TXT upload, server-side text extraction, MCQ and short-answer questions generated **only** from the uploaded material (each answer is checked against a verbatim excerpt), autosaved attempts, transparent grading, results and history.

Placement features are intentionally out of scope.

---

## Tech stack

| Layer | Choice |
|---|---|
| Frontend | Next.js 15 (App Router) · React 19 · TypeScript · Tailwind CSS v4 · Lucide icons · Recharts · Sonner |
| Backend | Node.js · Express 5 · TypeScript · Zod validation · express-rate-limit · Helmet |
| Database | PostgreSQL · Prisma ORM 6 (migrations + seed) |
| AI | **Ollama** (free, self-hosted open models; default `qwen2.5:3b`) · Google Gemini free tier · Anthropic Claude or any OpenAI-compatible API · clearly-labelled mock mode for development/tests |
| NLP | `@huggingface/transformers` running `Xenova/all-MiniLM-L6-v2` locally (ONNX), TF-IDF fallback |
| Documents | `unpdf` (PDF), `mammoth` (DOCX), UTF-8 TXT |
| Tests | Vitest + Supertest against a real PostgreSQL test database |

```
student-copilot/
├─ apps/api/          Express REST API (routes → controllers → services), Prisma schema, seed, tests
│  ├─ prisma/         schema.prisma, migrations/, seed.ts, seed-projects.ts (curated SAMPLE catalog)
│  ├─ src/ai/         provider abstraction (ollama, gemini, anthropic, openai-compatible, mock), prompts, schema-validated generation + retry
│  ├─ src/nlp/        embeddings (MiniLM / TF-IDF), keyword extraction, text utils
│  ├─ src/recommendation/scoring.ts   documented content-based scoring
│  ├─ src/documents/  extraction, validation, chunking strategy
│  ├─ src/modules/    auth, profile, roadmaps, projects, quizzes, dashboard, admin, system
│  └─ tests/          unit/, api/ (integration), live/ (real AI provider, opt-in)
├─ apps/web/          Next.js app (landing, auth, onboarding, dashboard, all module pages, admin)
├─ packages/shared/   Zod schemas, constants and DTO types shared by API and web
├─ docs/API.md        REST API reference
├─ docs/ALGORITHMS.md scoring, grading and chunking formulas
└─ docs/TESTING.md    test inventory + manual testing checklist
```

---

## 1. Prerequisites

- Node.js 20.10+ (developed on Node 22) and npm 10+
- PostgreSQL 14+, either your own server or the bundled zero-install option (`npm run db:start`, which runs a real PostgreSQL 17 from the `embedded-postgres` npm package)
- An AI provider. Free: [Ollama](https://ollama.com) on the API machine (`ollama pull qwen2.5:3b`), or a free Google AI Studio key for Gemini. Paid providers also work. Without one you can use the clearly-labelled mock mode for development only.
- Internet access on first start (downloads the ~90 MB sentence-transformer model once into `apps/api/.model-cache`).

## 2. Install

```bash
cd student-copilot
npm install
cp .env.example .env      # Windows PowerShell: Copy-Item .env.example .env
```

Generate a session secret and put it in `.env` as `SESSION_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

## 3. Configure PostgreSQL

Option A, bundled local PostgreSQL (no install):

```bash
npm run db:start          # keep this terminal open; data lives in ./.pgdata (UTF-8)
```

`.env` already points at it: `DATABASE_URL=postgresql://postgres:postgres@localhost:5433/student_copilot`

Option B, your own PostgreSQL (local install, Docker, Neon, Supabase, Render…):

```sql
CREATE DATABASE student_copilot ENCODING 'UTF8';
```

and set `DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/student_copilot` (add `?sslmode=require` for hosted databases).

Then run migrations and seed the curated sample catalog (and an optional admin from `ADMIN_EMAIL`/`ADMIN_PASSWORD`):

```bash
npm run db:deploy         # applies prisma/migrations (use db:migrate during schema development)
npm run db:seed
```

## 4. Configure the AI provider

Nobody has to pay to run Student Co-Pilot: the default is a free open model served by Ollama.

| Provider | Cost | `.env` |
|---|---|---|
| **Ollama (default, recommended)** | Free, runs on the API machine | Install [Ollama](https://ollama.com), run `ollama pull qwen2.5:3b`, then `AI_PROVIDER=ollama`. Optional: `AI_MODEL` (default `qwen2.5:3b`; `qwen2.5:7b` or `gpt-oss:20b` give better plans on bigger GPUs), `OLLAMA_BASE_URL` (default `http://127.0.0.1:11434`), `OLLAMA_NUM_CTX` (8192), `OLLAMA_KEEP_ALIVE` (30m), `OLLAMA_TIMEOUT_MS` (300000). |
| Google Gemini | Free tier (rate-limited; free-tier prompts may be used by Google) | `AI_PROVIDER=gemini`, `GEMINI_API_KEY=…` from <https://aistudio.google.com>. Optional `AI_MODEL` (default `gemini-2.5-flash`). Use this when the server has no GPU. |
| Anthropic Claude | Paid | `AI_PROVIDER=anthropic`, `ANTHROPIC_API_KEY=sk-ant-…`. Optional `AI_MODEL` (default `claude-opus-5-5`), `ANTHROPIC_EFFORT`. |
| OpenAI, Groq, OpenRouter | Paid or free tiers | `AI_PROVIDER=openai` with `OPENAI_BASE_URL`, `OPENAI_API_KEY` and `AI_MODEL`. |

The Ollama provider uses Ollama's native API so it can pass the response JSON Schema (constrained output keeps a small model on the exact shape), raise the context window and keep the model loaded; the API also loads the model at start-up. Measured on a laptop GTX 1650 (4 GB) with `qwen2.5:3b`: project recommendations about 18 s, a 6-question quiz about 34 s, a roadmap about 35–40 s. A hosted model or a bigger GPU is faster.
| Mock (development and tests only) | `AI_PROVIDER=mock`. Deterministic templates; a banner on every page and a note on every generated item say so. Refused when `NODE_ENV=production`. |

If `AI_PROVIDER` is empty or the key is missing, generation endpoints return a clear `503 AI_NOT_CONFIGURED` and the UI shows that AI is unavailable.

## 5. Run in development

```bash
npm run dev:api           # http://localhost:4000  (Express API)
npm run dev:web           # http://localhost:3000  (Next.js; proxies /api/* to the API)
```

Open <http://localhost:3000>, register, complete onboarding, then use the three modules. Sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD` to reach `/admin`.

`GET http://localhost:4000/api/system/status` reports the AI mode, the embedding mode (`sentence-transformer` or `tfidf`) and database health. `npm run embeddings:check -w @copilot/api` verifies the MiniLM model on its own.

## 6. Build, test, typecheck

```bash
npm run build             # prisma generate + API bundle (apps/api/dist) + Next.js production build
npm test                  # API unit + integration tests (mock AI, real PostgreSQL) + shared schema tests
npm run typecheck
npm run test:live-ai -w @copilot/api   # OPTIONAL: calls the real provider configured in .env (costs credits)
```

Integration tests start a throw-away embedded PostgreSQL on port 5434 automatically, or use `TEST_DATABASE_URL` if set.

Production start: `npm run start -w @copilot/api` and `npm run start -w @copilot/web` (set `NODE_ENV=production`).

## 7. Deployment

- Database: any managed PostgreSQL (Neon, Supabase, Render, RDS). Run `npm run db:deploy && npm run db:seed` once per release from CI or a release command.
- API (Render / Railway / Fly.io / a VM): build `npm ci && npm run build -w @copilot/api`, start `node apps/api/dist/server.js` with env vars set. Set `NODE_ENV=production`, `TRUST_PROXY=true` behind a load balancer, `WEB_ORIGIN=https://your-web-domain`. Give it about 1 GB RAM for the embedding model and a persistent/writable `EMBEDDINGS_CACHE_DIR` (or accept a re-download on cold start).
- Web (Vercel / Render / same VM): set `API_URL=https://your-api-domain` at build and run time (`next.config.ts` rewrites `/api/*` there, keeping cookies same-origin). Build `npm run build -w @copilot/web`, start `npm run start -w @copilot/web`.
- Serve both over HTTPS (SRS 5.3). Session cookies are `HttpOnly`, `SameSite=Lax` and `Secure` in production.
- Back up the database regularly (SRS 5.2); user data lives only there.

## 8. Key design decisions

The formulas and thresholds are written out in [docs/ALGORITHMS.md](docs/ALGORITHMS.md).

- Auth: opaque random session tokens in an HttpOnly cookie; only an HMAC of the token is stored. Logout and password change revoke sessions server-side. Passwords use bcrypt (cost 12). Identity always comes from the session, never from IDs in requests. Every query is scoped to the owner.
- Same-origin proxy: the browser only talks to the Next.js origin, so API keys and the API host never reach client code.
- AI output contract: every LLM response is parsed as JSON and validated with Zod (`packages/shared/src/schemas.ts`). Semantic checks run too (roadmap fits the hours and weeks; quiz excerpt really appears in the document; no duplicate or out-of-filter ideas). Failures get one controlled retry with the validation errors as feedback (`AI_VALIDATION_RETRIES`); persistent failures return an error with a retry button, never fabricated output. Deterministic corrections (e.g. rescaling durations) are recorded and shown to the student.
- Recommendation scoring (`apps/api/src/recommendation/scoring.ts`): `score = Σ wᵢ·cᵢ / Σ wᵢ` over skill match, domain/interest, difficulty fit, objective alignment (calibrated MiniLM cosine) and time feasibility, with weights configurable via `RECOMMEND_WEIGHT_*`. If fewer than `RECOMMEND_MIN_RESULTS` projects reach `RECOMMEND_MIN_SCORE`, the LLM generates ideas, which are deduplicated (title Jaccard ≥ 0.6), filter-checked, re-scored with the same scorer and rejected below `RECOMMEND_AI_MIN_SCORE`. Generated ideas are stored owner-only and kept only if saved; unsaved ones are purged after 24 h.
- Documents: files are parsed in memory (never written to disk). Only extracted text is stored, owner-only and deletable. Type is detected from extension and magic bytes. Corrupt, protected, image-only and too-short documents are refused with specific messages. OCR is **not** implemented.
- Long documents: split into ~4,000-character chunks on paragraph/sentence boundaries. If over `QUIZ_MAX_SOURCE_CHARS` (48k), chunks are sampled evenly (always including first and last) and the student is told.
- Short-answer grading: `0.5 × key-term coverage + 0.5 × similarity`. ≥ 0.70 correct, 0.40–0.70 partial (half marks, flagged uncertain), < 0.40 incorrect. Uncertain answers are re-checked by the LLM with an explicit rubric; if that fails, the heuristic verdict stands and stays flagged.

## 9. Troubleshooting

| Symptom | Fix |
|---|---|
| `Invalid environment configuration` on API start | Copy `.env.example` to `.env` in the repo root and fill `DATABASE_URL`, `SESSION_SECRET` (≥ 16 chars). |
| `could not connect to PostgreSQL` | Start the DB (`npm run db:start`) or fix `DATABASE_URL`; then `npm run db:deploy`. |
| Port 5433/5434 in use | Set `DEV_PG_PORT` for `db:start`, or `TEST_DATABASE_URL` for tests. |
| Banner "AI is not configured" / 503 `AI_NOT_CONFIGURED` | Set `AI_PROVIDER` and the matching key, restart the API. |
| 503 "rejected the server credentials" | The API key is invalid or lacks access to the model; check `AI_MODEL`. |
| "The local AI service (Ollama) is not running" | Start Ollama (tray app or `ollama serve`) and retry. |
| "The local model … is not installed" | Run `ollama pull qwen2.5:3b` (or the model named in `AI_MODEL`). |
| Generation times out | Use a smaller plan or a faster model; raise `OLLAMA_TIMEOUT_MS` / `AI_TIMEOUT_MS` (the Next proxy allows 600 s). |
| Status says `tfidf` instead of sentence-transformer | First start needs internet to download the model; check `[embeddings]` logs and `EMBEDDINGS_CACHE_DIR` write access. The app keeps working on TF-IDF. |
| "No extractable text … OCR is not supported" | The PDF is scanned or image-only. Export a text-based PDF or paste the notes into a .txt file. |
| Upload rejected as too large | Raise `UPLOAD_MAX_MB` (also check your reverse proxy's body limit). |
| 403 "Cross-origin request blocked" | Add the web URL to `WEB_ORIGIN` (comma-separated list). |
| Prisma `EPERM` on Windows during `prisma generate` | Stop running API/dev servers (they lock the query engine DLL) and retry. |

## 10. Known limitations

- No OCR for scanned PDFs (SRS TBD-4), and no e-mail verification or notifications (the SRS marks SMTP optional).
- Roadmap links come from a curated list checked when it was written (`apps/api/src/modules/roadmaps/curriculum.ts`); sites can move pages later. Model-suggested links are kept only for trusted learning sites and are marked as unchecked.
- The curated catalog (47 projects) is illustrative sample data written for this project.
- Quality and latency depend on the configured model. A 3B local model writes simpler plans and quiz questions than a large hosted model; the server checks every response against a schema and corrects time budgets, but read generated content critically. Automated tests use the mock provider; live runs were done by hand with Ollama (`qwen2.5:3b`).
