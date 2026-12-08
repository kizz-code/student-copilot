# Online deployment (Vercel)

This file describes how the live copy of Student Co-Pilot runs on Vercel, how a request travels through it, and how to redeploy it. The local setup (Ollama, embedded PostgreSQL, the MiniLM model) is described in the README and is not changed by anything here.

Live site: <https://student-copilot-web.vercel.app>
API: <https://student-copilot-api.vercel.app> (status: `/api/system/status`)

## The three parts

| Part | Where it runs | What it is |
|---|---|---|
| Web | Vercel project `student-copilot-web` (root directory `apps/web`, framework Next.js) | The Next.js app. It serves the pages and forwards every `/api/*` request to the API. |
| API | Vercel project `student-copilot-api` (root directory `apps/api`, framework Express, Node 22.x) | The Express app, running as one Vercel Function. |
| Database | Neon PostgreSQL, free plan, resource `student-copilot-db`, added from the Vercel Marketplace | Connected to the API project, which gives it `DATABASE_URL` and the related variables. |
| AI | Google Gemini, model `gemini-3.5-flash`, through Gemini's OpenAI-compatible endpoint | Called by the API with `GEMINI_API_KEY`. |

All three Vercel pieces live in the team **kizz-code's projects**.

## Why these choices

| Choice | Reason in one line |
|---|---|
| Vercel, as two projects | The app is two programs (a Next.js website and an Express API), so each is its own Vercel project. |
| Neon PostgreSQL | The app needs PostgreSQL, and Neon is the Postgres offered inside Vercel, free and built for serverless. |
| Google Gemini | Ollama cannot run on Vercel; Gemini has a free tier and the app already supports its API. |
| TF-IDF instead of MiniLM | The MiniLM model's runtime is larger than a Vercel function may be. |
| A tsup bundle with an `app.js` entry | Vercel cannot run the API's TypeScript sources as written. |
| 4 MB upload limit | Vercel rejects requests larger than 4.5 MB. |

### Database: why Neon

- **The app needs PostgreSQL specifically.** The Prisma schema (`apps/api/prisma/schema.prisma`) uses the `postgresql` provider, so MySQL, MongoDB or SQLite would mean rewriting the data layer.
- **The local database cannot be used.** It runs on the development laptop, and Vercel's servers cannot reach it.
- **It is the Postgres option inside Vercel.** Vercel no longer runs its own Postgres service; the Postgres in a project's Storage tab is Neon. Adding it from the Vercel Marketplace put `DATABASE_URL` into the API project automatically, with no connection strings to copy by hand.
- **It is free**, and the free plan is more than enough for a student project.
- **It suits serverless functions.** Functions start and stop constantly, which would normally open too many database connections. Neon provides a pooled connection for this; the app uses the pooled URL and migrations use the direct (unpooled) one.
- **Alternative considered:** Supabase would also work, but needs a separate account and manual wiring. Neon was the quickest route that stays inside Vercel.

### AI: why Gemini and not Ollama

- **Ollama runs on the local machine.** It needs a GPU or plenty of CPU and must keep running. Vercel functions are small, short-lived and have no GPU, so the model cannot run there.
- **Alternative considered:** keep Ollama on the laptop and expose the API through a Cloudflare Tunnel, with only the website on Vercel. It was rejected because the site would only work while the laptop is on.
- **Gemini has a free tier**, and the app already supported Gemini's OpenAI-compatible endpoint, so no code change was needed.
- **Why `gemini-3.5-flash`:** the app's default model, `gemini-2.5-flash`, is closed to new keys, and `gemini-3.8-flash` was overloaded and timing out on 2026-12-01. `gemini-3.5-flash` answered in about 2 seconds. See "Choosing the Gemini model" below.

### Similarity: why the MiniLM model is off online

- MiniLM needs the ONNX runtime (`onnxruntime-node`), which is hundreds of MB, and a Vercel function is limited to 250 MB.
- The app was already designed to fall back to TF-IDF cosine similarity when the model is unavailable, and it says so on the status endpoint. Project matching still works online, just with the simpler method. Locally, MiniLM still runs.

### Packaging: why the API is bundled with tsup

- Vercel compiles TypeScript file by file. The API's imports leave off file extensions (`./config/env`), and `@copilot/shared` ships only TypeScript, so Node could not load the result. That caused the first `ERR_MODULE_NOT_FOUND` crash.
- tsup, which the project already used for its normal build, bundles everything into one JavaScript file first, and `apps/api/app.js` hands that bundle to Vercel. Details are under "How the API is packaged for Vercel" below.

### Uploads: why 4 MB online

- Vercel rejects any request body over 4.5 MB, so the app's limit (`UPLOAD_MAX_MB`) had to sit below that. Locally it stays at 10 MB.

## How a request flows

```mermaid
flowchart LR
  B[Browser] -->|pages| W[student-copilot-web<br/>Next.js on Vercel]
  B -->|/api/* on the same domain| W
  W -->|rewrite to API_URL/api/*| A[student-copilot-api<br/>Express function]
  A -->|Prisma, pooled URL| D[(Neon PostgreSQL)]
  A -->|HTTPS + API key| G[Google Gemini]
```

1. The browser only ever talks to `student-copilot-web.vercel.app`. Pages are rendered by Next.js.
2. Every request to `/api/...` matches the rewrite in `apps/web/next.config.ts` and is forwarded to `${API_URL}/api/...`. The browser never sees the API's address.
3. Because the browser stays on one origin, the `sc_session` login cookie (HttpOnly, Secure, SameSite=Lax) works without any cross-site cookie settings.
4. The API function checks the session and the request's Origin header (it must match `WEB_ORIGIN`), reads or writes PostgreSQL through Prisma, and calls Gemini for roadmaps, project ideas, quizzes and uncertain short-answer grading.
5. The JSON response travels back through the web project to the browser.

Two consequences of this design:

- `API_URL` is read when the web app is **built**, because Next.js writes the rewrite into its build output. Changing `API_URL` in Vercel only takes effect after the web project is redeployed.
- Vercel stops waiting for a forwarded (rewritten) request after **120 seconds**, and this cannot be raised. Gemini usually answers in 2 to 20 seconds, so this only matters if a slower model is chosen. `AI_TIMEOUT_MS` is set to 100 s to stay under that limit.

## How the API is packaged for Vercel

Vercel's Express support looks for an entry file (`app`, `index` or `server`, at the project root or in `src/`) that imports `express` and default-exports the app. Three things in this repository needed handling:

1. **Vercel compiles TypeScript file by file.** The API's source uses extensionless ESM imports (`./config/env`) and imports `@copilot/shared`, which ships only TypeScript. Node cannot load either after a file-by-file compile. So the API is bundled into one file first:
   - `apps/api/src/handler.ts` creates the app without listening on a port.
   - `apps/api/tsup.vercel.config.ts` bundles it (with `@copilot/shared` inlined) into `apps/api/dist-vercel/handler.js`.
   - The `vercel-build` script in `apps/api/package.json` runs `prisma generate && tsup --config tsup.vercel.config.ts`. Vercel runs `vercel-build` in preference to `build`.
2. **Vercel must pick the right entry file.** `apps/api/app.js` is the entry. It imports `express` (Vercel only accepts an entry that does) and re-exports the bundled handler. It is plain JavaScript because Vercel type-checks TypeScript entries and the generated bundle has no type declarations. The old `src/app.ts` was renamed to `src/create-app.ts` so that Vercel does not choose it instead.
3. **`src/server.ts` is still the entry for local runs.** It listens on a port, warms up Ollama and the embedding model, and runs the six-hourly cleanup timer. None of that runs on Vercel.

`.vercelignore` at the repository root keeps `.env`, `.pgdata`, `.model-cache`, build folders and `node_modules` out of every upload.

## Environment variables

Values are stored in the Vercel project settings (Production environment), never in the repository. Only the names are listed here.

**`student-copilot-api`**

| Variable | Value or source | Why |
|---|---|---|
| `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `POSTGRES_*`, `PG*` | Added by the Neon integration | `DATABASE_URL` is the pooled connection the app uses; the unpooled one is for migrations. |
| `SESSION_SECRET` | Random 64-character string | Signs session tokens. Different from the local one. |
| `AI_PROVIDER` | `gemini` | |
| `AI_MODEL` | `gemini-3.5-flash` | See "Choosing the Gemini model" below. |
| `GEMINI_API_KEY` | The "Students-copilot" key from Google AI Studio | |
| `AI_TIMEOUT_MS` | `100000` | Stays under Vercel's 120 s forwarding limit. |
| `WEB_ORIGIN` | `https://student-copilot-web.vercel.app` | Origin check (CSRF defence) and CORS. Add any custom domain here, comma-separated. |
| `TRUST_PROXY` | `true` | The API sits behind Vercel's proxy. |
| `EMBEDDINGS_ENABLED` | `false` | The ONNX runtime is far larger than a function may be. Similarity falls back to TF-IDF, and the status page says so. |
| `UPLOAD_MAX_MB` | `4` | Vercel rejects request bodies over 4.5 MB. |
| `npm_config_onnxruntime_node_install_cuda` | `skip` | Stops `onnxruntime-node` from downloading CUDA binaries during `npm install`, which fails on Vercel. |

`NODE_ENV` is deliberately **not** set. Vercel sets it to `production` when the function runs; setting it for the build would make `npm install` skip development dependencies such as the Prisma CLI and tsup.

**`student-copilot-web`**

| Variable | Value | Why |
|---|---|---|
| `API_URL` | `https://student-copilot-api.vercel.app` | Target of the `/api/*` rewrite. Read at build time. |
| `npm_config_onnxruntime_node_install_cuda` | `skip` | The web build installs the whole workspace, including the API's dependencies. |

## Differences from the local setup

| | Local (`localhost:3100`) | Online (Vercel) |
|---|---|---|
| AI | Ollama, `qwen2.5:3b`, on this machine | Gemini `gemini-3.5-flash` |
| Database | Embedded PostgreSQL on port 5435, data in `.pgdata` | Neon PostgreSQL (separate data) |
| Similarity | MiniLM sentence transformer | TF-IDF fallback |
| Upload limit | 10 MB | 4 MB |
| Admin account | Created by the seed from `.env` | None yet (the seed skipped it) |
| Cleanup of expired sessions and unsaved AI ideas | Every 6 hours by `src/server.ts` | Not running |
| Server | Long-running Node process | A function that starts on demand |

The two databases are independent. Accounts, roadmaps and quizzes made locally do not appear online, and the other way round.

## Choosing the Gemini model

The app's built-in default, `gemini-2.5-flash`, returns "no longer available to new users" for keys created now. On 2026-12-01, `gemini-3.8-flash` and `gemini-flash-latest` returned "high demand" (HTTP 503) errors, one after more than four minutes. `gemini-3.5-flash` returned valid JSON in about 2 seconds, and `gemini-3.1-flash-lite` and `gemini-3-flash-preview` also worked. To switch models, change `AI_MODEL` in the API project and redeploy the API.

## Redeploying

Both Vercel projects are connected to the GitHub repository [kizz-code/student-copilot](https://github.com/kizz-code/student-copilot). **Every push to `main` deploys both projects to production**, and every push to another branch, or pull request, gets a preview deployment. Each project builds from its own root directory (`apps/api`, `apps/web`), as configured in Vercel.

Preview deployments use their own `*.vercel.app` addresses, which are not in `WEB_ORIGIN`, so signing in or other writes on a preview may be refused with "Cross-origin request blocked". Test on production, or add the preview address to `WEB_ORIGIN` for the API's Preview environment.

To deploy by hand without pushing, use the Vercel CLI, signed in as `kizz-code`. `.vercel/project.json` at the repository root (gitignored) links the folder to the API project.

API (run from the repository root):

```powershell
vercel deploy --prod --yes
```

Web (run from the repository root; the two variables point the CLI at the web project for this one command):

```powershell
$env:VERCEL_ORG_ID="team_HZl7wGloxkMTGS4Xdtcx4hVq"; $env:VERCEL_PROJECT_ID="prj_Q8vc2upLeVoI63nT1IIApY4UL9yb"; vercel deploy --prod --yes; Remove-Item Env:VERCEL_ORG_ID, Env:VERCEL_PROJECT_ID
```

After changing an environment variable, redeploy that project (from the Deployments tab, or with the command above); running deployments keep the old values.

After a deploy, check the status endpoint. It should report `"provider":"gemini"`, `"mode":"live"` and `"database":"ok"`:

```powershell
curl.exe -s https://student-copilot-web.vercel.app/api/system/status
```

## Database migrations and seed

Migrations are applied from a local machine, against Neon's **unpooled** URL (the pooled URL goes through PgBouncer, which does not support the locks `prisma migrate` takes). Run from the repository root. The pulled file contains database credentials, so it goes to the temp folder and is deleted at the end:

```powershell
vercel env pull "$env:TEMP\neon.env" --environment production --yes
$env:DATABASE_URL = (Get-Content "$env:TEMP\neon.env" | Select-String '^DATABASE_URL_UNPOOLED=').Line.Split('=',2)[1].Trim('"')
cd apps\api; npx prisma migrate deploy; npx tsx prisma/seed.ts; cd ..\..
Remove-Item "$env:TEMP\neon.env"; Remove-Item Env:DATABASE_URL
```

Do not use `npm run db:deploy` or `npm run db:seed` for this: those scripts load the local `.env`, and the seed would then create the online admin account with the local admin password. To create an online admin, set `ADMIN_EMAIL`, `ADMIN_PASSWORD` and `ADMIN_NAME` in the same shell before running the seed.

Already done on 2026-12-01: both migrations applied and the 47 curated sample projects seeded. No admin account exists online yet.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| `FUNCTION_INVOCATION_FAILED`; logs show `ERR_MODULE_NOT_FOUND ... src/config/env` | Vercel loaded the unbundled sources. Check that `apps/api/app.js` exists and that the build log shows `tsup` writing `dist-vercel/handler.js`. |
| Build error `No entrypoint found which imports express` | The entry file no longer imports `express`, or was renamed. |
| Build error `TS7016 ... dist-vercel/handler.js` | The entry was changed back to TypeScript. Keep it as `app.js`. |
| `npm install` fails in `onnxruntime-node` with a 404 | `npm_config_onnxruntime_node_install_cuda=skip` is missing from that project. |
| AI requests fail with 404 "no longer available" or 503 "high demand" | Change `AI_MODEL` (see "Choosing the Gemini model"). |
| AI requests fail after exactly 2 minutes (`ROUTER_EXTERNAL_TARGET_ERROR`) | Vercel's forwarding limit. Use a faster model or a smaller request. |
| 403 "Cross-origin request blocked" | The site was opened on a domain not listed in `WEB_ORIGIN` (for example a preview URL or a new custom domain). Add it and redeploy the API. |
| 413 on upload | The file is over 4 MB, Vercel's request-size limit. |
| Status reports `"database":"error"` | Neon is unreachable, or the integration was disconnected. Check the Storage tab of `student-copilot-api`. |
| Logs | `vercel logs student-copilot-api.vercel.app`, or each project's Logs tab on vercel.com. |

## Known gaps

- **No scheduled cleanup.** Expired sessions and unsaved AI ideas older than 24 hours are not purged online. A Vercel Cron Job calling a small cleanup endpoint would replace the local timer.
- **No admin account online** until the seed is run with `ADMIN_*` set (see above).
- **Open findings from the 2026-12-01 security review**, left unfixed by decision:
  - A crafted DOCX can bypass the zip-size check in `apps/api/src/documents/extract.ts` and exhaust the function's memory. On Vercel this takes down one function instance, which Vercel replaces.
  - Unlimited sign-ups multiply the per-user AI and upload limits.
  - The sign-in limiter can lock a chosen user out for 15 minutes at a time.
  - Quiz submission can call the AI for grading without a rate limit.
  - Next.js 15.5.28 has three moderate advisories, all fixed in 15.5.29.
- **The Gemini key was shared in a chat during setup.** Create a new key in Google AI Studio and replace `GEMINI_API_KEY` in the API project when convenient.
