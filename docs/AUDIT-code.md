# Code audit: Student Co-Pilot

Scope: `packages/shared`, `apps/api`, `apps/web` in this worktree. This was a read-only review. I did not run servers, tests or `tsc`, so every finding below comes from reading the code paths. Anything I could not confirm by reading is marked **unverified**.

Overall: per-user data isolation holds up. I traced every service in roadmaps, documents, quizzes, attempts, saved projects, AI ideas, dashboard and admin. Each query is scoped by `userId` from the server-side session, or goes through `visibleProjectWhere` / `candidateProjectWhere`. I found no cross-user read or write path. Most of the problems are availability issues, race conditions, timeout mismatches and accessibility gaps.

| Severity | Count |
|---|---|
| Critical | 0 |
| High | 3 |
| Medium | 8 |
| Low | 18 |

---

## Critical

None found.

---

## High

### H1. The auth rate limiter is effectively global, because every request reaches the API from the Next.js proxy's IP
- **Status:** Fixed in 8dc32b5.
- **Where:** `apps/api/src/middleware/security.ts:31-38` (`authLimiter`, no `keyGenerator`, so it keys on `req.ip`), `apps/api/src/app.ts:20` (`trust proxy` only when `TRUST_PROXY=true`, default `false` in `config/env.ts:24`), `apps/web/next.config.ts:12-14` (all `/api/*` traffic is proxied by the Next server).
- **Problem:** with the documented setup (README section 5, `TRUST_PROXY` unset), `req.ip` on the API is the address of the Next.js server for every user. So all users share one bucket of `RATE_LIMIT_AUTH_PER_15MIN = 20` across register, login, change-password and delete-account.
- **Failure scenario:** in a lab or a viva demo, 20 students register or sign in within 15 minutes. Request 21 gets `429 Too many sign-in attempts` for everyone. A single attacker can also lock all users out by sending 20 bad logins. (The AI and upload limiters key on `userId` after `requireAuth`, so they are fine.)
- **Fix:** set `TRUST_PROXY=true` by default when running behind the Next proxy, and check that `X-Forwarded-For` reaches the API. Whether Next's rewrite proxy adds that header is **unverified**. If it does not, forward the client IP from Next middleware explicitly. Better still, key the login limiter on `ip + normalised email` so one account's failures cannot lock out others.

### H2. Opening a quiz can create two in-progress attempts, and saved answers then "disappear" on resume
- **Status:** Fixed in 8dc32b5.
- **Where:** `apps/api/src/modules/quizzes/quiz.service.ts:112-119` (`startAttempt` is a check-then-create with no unique constraint; `findFirst` has no `orderBy`), `apps/api/src/modules/quizzes/quiz.service.ts:89` (same unordered `findFirst`), `apps/web/src/app/(app)/quizzes/[id]/page.tsx:35-54` (the effect POSTs `/quizzes/:id/attempts` with no guard), `apps/web/next.config.ts:6` (`reactStrictMode: true`, which runs the effect twice in dev).
- **Problem:** two concurrent POSTs both see no `IN_PROGRESS` attempt and both create one. The page keeps whichever response arrives last, and autosave writes to that attempt. Later, `startAttempt` returns an arbitrary one of the two, because nothing orders the query.
- **Failure scenario:** in `npm run dev` (how the project is demoed), the student opens a quiz, answers 8 questions (autosaved) and closes the tab. On reopening, the server returns the other, empty attempt. All answers look lost, and the real attempt stays orphaned as `IN_PROGRESS` forever. The same race can happen in production on a double navigation or a retry. Reproducing it in a browser is recommended. The logic is verified by reading.
- **Fix:** add a partial unique index (`CREATE UNIQUE INDEX ... ON "QuizAttempt"("quizId","userId") WHERE status='IN_PROGRESS'`) in a migration. Catch `P2002` in `startAttempt` and re-read the existing attempt. Add `orderBy: { updatedAt: 'desc' }` to both `findFirst` calls. On the client, guard the effect with a ref, or abort on unmount.

### H3. Untrusted PDF and DOCX parsing runs in the API process with no time or memory limit (**unverified** impact size)
- **Status:** Fixed in 8dc32b5.
- **Where:** `apps/api/src/documents/extract.ts:61-91` (`unpdf`/pdf.js and `mammoth` run inline on the request thread), `apps/api/src/modules/quizzes/quiz.routes.ts:9-12` (10 MB in-memory upload).
- **Problem:** a 10 MB DOCX is a zip archive. `mammoth` (via JSZip) inflates `word/document.xml` fully into memory, and deflate can expand roughly 1000:1. A crafted PDF can also keep pdf.js busy on the event loop for a long time. Nothing caps decompressed size or wall time.
- **Failure scenario:** one logged-in user uploads a zip-bomb `.docx`. The Node process either spends seconds to minutes on the event loop, so every user's requests stall, or dies with an out-of-memory error, taking the whole API down. The upload limiter allows 30 tries an hour. I did not test the exact memory behaviour of JSZip on a bomb.
- **Fix:** before calling `mammoth`, open the zip with a streaming reader (for example `yauzl`), check `uncompressedSize` of `word/document.xml` (for example under 20 MB), and reject anything larger. Run extraction in a `worker_threads` worker with `resourceLimits` and a timeout (for example 20 s), and return `CORRUPT_FILE` if it trips. Optionally cap PDF pages (for example 300).

---

## Medium

### M1. Open redirect after login through `?next=/\evil.com`
- **Status:** Fixed in 8dc32b5.
- **Where:** `apps/web/src/app/(auth)/login/page.tsx:12-14` (`safeNext` accepts anything that starts with `/` and not `//`), used at `:29` and `:46`.
- **Problem:** `/\evil.com` passes the check. `router.replace` resolves it with `new URL(href, location)`, and the WHATWG URL parser treats `\` as `/`, giving `http://evil.com/`. The App Router then does a full external navigation.
- **Failure scenario:** a classmate shares `https://app/login?next=/%5Cevil.example/login`. The victim signs in, which is real, and lands on a look-alike "session expired, sign in again" page that collects the password. If the victim is already signed in, the effect at `:29` redirects immediately.
- **Fix:** resolve and compare the origin: `const u = new URL(next, location.origin); return u.origin === location.origin ? u.pathname + u.search : '/dashboard'`, or reject any `\` character.

### M2. Long AI calls outlive the proxy timeout, so the UI says "nothing was saved" while the server saves anyway
- **Status:** Fixed in 8dc32b5.
- **Where:** `apps/web/next.config.ts:15-18` (proxy timeout 180 s); `apps/api/src/config/env.ts:28-29` (`AI_TIMEOUT_MS` 120 s, one validation retry); `apps/api/src/ai/anthropic-provider.ts:22` (`maxRetries: 2`); `apps/api/src/ai/structured.ts:49` (up to 2 provider calls); `apps/api/src/modules/quizzes/quiz.generation.ts:127-147` (up to 2 calls); `apps/api/src/modules/quizzes/quiz.service.ts:171` (an LLM call inside submit); `apps/web/src/app/(app)/roadmaps/new/page.tsx:246`.
- **Problem:** one roadmap or quiz generation can take longer than 180 s (2 attempts, each with SDK retries). The proxy returns 502/504, but Express keeps running: nothing checks `req.aborted` or the socket, so the roadmap or quiz is still committed.
- **Failure scenario:** the student sees "The roadmap could not be generated. ... Nothing was saved", clicks Try again, and ends up with two roadmaps (and two paid generations). The same pattern can produce duplicate quizzes.
- **Fix:** keep the total server budget below the proxy timeout (for example, an overall `AbortSignal.timeout(150_000)` passed through to the providers, with `maxRetries: 0` on the second attempt). Pass an `AbortController` tied to `req.on('close')` into `ai.complete`, and skip the DB write if the client has gone. Change the UI text to "If this keeps happening, check your roadmaps list before retrying."

### M3. The seed script promotes any existing account with `ADMIN_EMAIL` to admin without resetting its password
- **Status:** Fixed in 8dc32b5.
- **Where:** `apps/api/prisma/seed.ts:33-36` (`upsert ... update: { role: 'ADMIN', isActive: true }`).
- **Failure scenario:** the app is deployed and opened before `db:seed` runs. Someone registers with the address that will later be `ADMIN_EMAIL`, choosing their own password. Running the seed then makes that account an administrator, and the password set in `.env` is ignored.
- **Fix:** in `update`, also set `passwordHash`. Or refuse to promote an existing non-admin account and print a warning.

### M4. Every filter change re-runs recommendations, and usually triggers a paid LLM call
- **Status:** Fixed in 28fb9f9. `/projects/recommendations` cannot skip the AI fallback, so the page now ranks once without filters and applies domain/difficulty filters on the client. AI runs only on Recommend or Generate more ideas; a filter with no matches shows an empty state with "Generate ideas for this filter". Filters that match projects ranked below the top 12 are not shown (the API returns only the top results).
- **Where:** `apps/web/src/app/(app)/projects/page.tsx:177-180` (`applyFilters` calls `recommend(next)`), `apps/api/src/modules/projects/recommendation.service.ts:105-116` (an LLM fallback whenever fewer than `RECOMMEND_MIN_RESULTS` = 5 relevant projects), `apps/api/src/modules/projects/project.routes.ts:9` (counted against `aiLimiter`).
- **Problem:** a domain or difficulty filter narrows the catalog, so fewer than 5 relevant results is the normal case. Each dropdown change becomes a 10-30 s LLM generation that also writes AI_GENERATED project rows. While a request is in flight, the next filter change is silently dropped (`inFlight` at `:112`), so the visible filter no longer matches the results.
- **Failure scenario:** a student tries 6 domains and 3 difficulties in a row. That is about 9 LLM calls, about 9 × 3 stored idea rows, and roughly a quarter of the hourly AI limit used on browsing.
- **Fix:** apply filters on the client to the already-ranked list, or call a non-AI ranking endpoint for filters and trigger AI ideas only from "Generate more ideas". At minimum, queue the latest filter instead of dropping it.

### M5. Short-answer grading rewards keyword stuffing (no precision term)
- **Status:** Fixed in 8dc32b5.
- **Where:** `apps/api/src/modules/quizzes/grading.ts:62-69` (`keywordCoverage` = hits / expected), `:84-88` (combined = 0.5·coverage + 0.5·similarity; ≥ 0.70 is marked correct with no LLM check).
- **Problem:** coverage only checks that the model answer's terms appear somewhere in the response. Answer length and irrelevant content are never penalised. The LLM re-check only runs for the 0.40-0.70 "partial" band, so a stuffed answer that reaches ≥ 0.70 is never looked at.
- **Failure scenario:** a student pastes a paragraph of their notes (up to 2000 characters) into every short-answer box. Coverage is about 1.0 and calibrated similarity is moderate, so many answers score "correct" with full marks. The exact similarity values are **unverified**. Scores in history and on the dashboard become meaningless.
- **Fix:** add a precision factor (the share of the response's content stems that belong to the model answer or excerpt), or use F1 instead of recall. Cap effective length (for example, words beyond 3× the model answer length count against the score), or send long answers to the LLM rubric regardless of the heuristic score.

### M6. Notes in non-Latin scripts cannot produce a quiz, and non-Latin model answers would accept any answer
- **Status:** Fixed in 8f51874 (Unicode-aware normalisation, exact-match shortcut skipped on empty text, unit tests added).
- **Where:** `apps/api/src/nlp/text.ts:16-23` (`normalizeText` removes everything outside `[a-z0-9+#.\s-]`), `apps/api/src/modules/quizzes/quiz.generation.ts:13-21` (`isGrounded` uses it), `apps/api/src/modules/quizzes/grading.ts:81` (exact-match check), `apps/api/src/nlp/keywords.ts:12-14`.
- **Problem:** a Hindi, Marathi, Tamil or similar document passes upload validation (`measureText` counts `\p{L}`). But every excerpt normalises to an empty string, so `isGrounded` is always false. Every question is excluded, and the user sees "The AI service could not produce enough valid questions". Key concepts are also empty. In grading, `normalizeText(answer) === normalizeText(model)` is `'' === ''` for any two non-Latin strings, so any non-empty answer would be marked correct.
- **Failure scenario:** a student uploads notes in Hindi. Upload succeeds, generation always fails with a misleading AI error, and they retry several times, using AI quota.
- **Fix:** use Unicode-aware normalisation (`/[^\p{L}\p{N}+#.\s-]/gu`) and lower-case with `toLocaleLowerCase`. In grading, skip the exact-match shortcut when the normalised strings are empty. Until that lands, reject non-Latin documents at upload with an honest "English-only for now" message (PRODUCT.md already says English only).

### M7. Two dialogs on one page share `id="dialog-title"`, so screen readers announce the wrong title
- **Status:** Fixed in 8dc32b5.
- **Where:** `apps/web/src/components/ui/dialog.tsx:56,64` (hard-coded id). Closed `<dialog>` elements stay in the DOM, and these pages render two: `roadmaps/[id]/page.tsx:328-350`, `quizzes/page.tsx:432-455`, `admin/page.tsx:293,309`.
- **Failure scenario:** on a roadmap page, a screen-reader user opens "Rename roadmap" and hears "Delete this roadmap?", because `aria-labelledby` resolves to the first element with that id.
- **Fix:** `const titleId = useId();` and use it for both `aria-labelledby` and the `<h2 id>`.

### M8. The mobile navigation drawer claims `aria-modal` but has no focus management or Escape
- **Status:** Fixed in 8dc32b5.
- **Where:** `apps/web/src/components/layout/app-shell.tsx:163-177`.
- **Problem:** focus is not moved into the drawer, not trapped, and not returned to the menu button. Escape does not close it, and the backdrop `div` is mouse-only.
- **Failure scenario:** a keyboard user on a phone-width layout opens the menu and tabs through the page content behind the overlay, with no way to close it except finding the X button.
- **Fix:** render the drawer with a native `<dialog>` and `showModal()`, as `ConfirmDialog` already does. That gives focus trap, Escape and top-layer for free.

---

## Low

| # | Where | Problem / scenario | Fix | Status |
|---|---|---|---|---|
| L1 | `apps/api/src/middleware/security.ts:20` | `originCheck` trusts `X-Forwarded-Host` even when `TRUST_PROXY=false`. A non-browser client can send a matching Origin and X-Forwarded-Host. Not exploitable as CSRF (browsers cannot set the header without a failing preflight), but it weakens the defence-in-depth claim. | Read `x-forwarded-host` only when `env.TRUST_PROXY`. | Fixed in 8f51874 |
| L2 | `apps/api/src/middleware/error-handler.ts:36-45`, `auth.service.ts:12-16` | Unique or record-not-found Prisma errors (`P2002`, `P2025`) become a generic 500. Example: two concurrent registrations with the same email, or a delete racing another delete. | Map `P2002` to 409 and `P2025` to 404 in the error handler. | Fixed in 8f51874 |
| L3 | `apps/api/src/ai/prompts.ts:202` | The grading prompt wraps the student response in `<<<...>>>`. A student can type `>>>` followed by fake "ITEM" text to steer the grader. Only affects their own self-assessment score. | JSON-encode responses (`JSON.stringify(it.response)`) and strip `<<<`/`>>>` from the response. | Fixed in 8f51874 |
| L4 | `apps/web/src/app/(app)/roadmaps/new/page.tsx:56,203`, `quizzes/page.tsx:27,364` | The progress "stages" ("Ordering topics by prerequisites", "Checking every answer against the text") just advance every 5-7 s on a timer. That conflicts with the product's own "honest AI" principle. | Show one neutral line ("Generating... 23 s") or label the list "Typical steps". | Fixed in 28fb9f9 ("What happens now", all steps neutral, "Working… 23 s") |
| L5 | `apps/web/src/app/(app)/projects/page.tsx` (Previous projects hint, around line 267), `apps/api/src/ai/prompts.ts:93`, `recommendation/scoring.ts` | The hint says previous projects "helps avoid recommending something you have already built", but catalog ranking ignores the field. Only the LLM prompt uses it. | Reword the hint ("used when AI suggests new ideas") or down-rank catalog titles that are similar to it. | Fixed in 28fb9f9 (hint reworded) |
| L6 | `apps/web/src/components/ui/field.tsx:135-147`, `tag-input.tsx:202-217` | `role="radio"` buttons have no roving `tabindex` and no arrow-key handling, which breaks the ARIA radiogroup pattern (every option is a separate tab stop and arrows do nothing). | Use native `<input type="radio">` styled with `peer`, or add arrow-key handling with `tabIndex={active ? 0 : -1}`. | Fixed in 28fb9f9 (also the filter on `quizzes/attempts/[id]`) |
| L7 | `apps/web/src/app/(app)/quizzes/page.tsx:251-270` | `role="listbox"`/`role="option"` wrap real `<button>`s, which is invalid nesting, and the listbox has no arrow keys. | Drop the listbox roles and use a plain list of buttons with `aria-pressed` or `aria-current`. | Fixed in 28fb9f9 |
| L8 | `apps/web/src/components/ui/tag-input.tsx:187` | The SkillEditor's `aria-label="Search or add a skill"` overrides the visible Field label "Technical skills and proficiency". | Remove `ariaLabel` when an `id` with a `<label for>` exists. | Fixed in 28fb9f9 |
| L9 | `apps/web/src/components/ui/tag-input.tsx:90` | At `max` the input becomes `disabled`, so focus is lost and Backspace-to-remove no longer works. | Keep it enabled and block adding in `add()` (it already returns at `max`). | Fixed in 28fb9f9 |
| L10 | `apps/web/src/app/(app)/roadmaps/[id]/page.tsx:46-62` | The optimistic rollback restores the `before` snapshot. If topic A fails after topic B succeeded, B's tick disappears from the UI although the server saved it. | On error, call `reload()` instead of restoring a stale snapshot. | Fixed in 28fb9f9 |
| L11 | `apps/api/src/modules/system/system.routes.ts:12-26`, `nlp/embeddings.ts:33,64` | Public, unthrottled endpoint that runs a DB query on every call and echoes the raw model-load error, which can include local file paths. | Add a light IP limiter, cache for a few seconds, and return a generic `detail`. | Fixed in 8f51874 (120/min per IP) |
| L12 | `apps/api/src/nlp/text.ts:110-111`, `recommendation.service.ts:154-156,209-211` | `jaccard(∅, ∅) = 1`, so two titles made only of short or stop words (for example "AI App" and "An App") count as duplicates and the idea is rejected. | Return 0 when either set is empty, and fall back to exact-title comparison. | Fixed in 8f51874 |
| L13 | `apps/api/prisma/schema.prisma:85` vs `apps/api/src/lib/session.ts:8-10` | The doc comment says "SHA-256 hash" but the code stores an HMAC-SHA256 keyed by `SESSION_SECRET`. | Fix the comment. | Fixed in 8f51874 |
| L14 | `apps/api/src/ai/openai-provider.ts:49-50,65` | The timeout is cleared before the body is read, and a non-JSON 200 (for example an HTML gateway page) throws `SyntaxError`, which becomes a generic 500. | Keep the timer until the body is parsed, and wrap `response.json()` in try/catch that throws `AiError('AI_INVALID_OUTPUT')`. | Fixed in 8f51874 |
| L15 | `apps/api/src/modules/roadmaps/roadmap.service.ts:24-27,46`, `apps/web/src/app/(app)/roadmaps/new/page.tsx:120` | "Regenerate" copies `inputs.sourceProjectId`. If that project was deleted by an admin (the FK goes to null, but the JSON keeps the id), regenerating fails with "The selected project could not be found." | Prefill from `roadmap.sourceProject?.id`, not from the `inputs` JSON. | Server side fixed in 8f51874; web prefill fixed in 28fb9f9 |
| L16 | `apps/api/src/modules/auth/auth.service.ts:59-63` | Changing the password revokes other sessions but keeps the current token. | Issue a new session and set a fresh cookie after a password change. | Fixed in 8f51874 |
| L17 | `apps/web/src/app/(app)/quizzes/[id]/page.tsx:56-73,103-114`, `quiz.service.ts:129-133` | An autosave PUT that is in flight when Submit starts can upsert `response` after submit has read the answers. The stored text can then differ from what was graded (rare; usually the same text). | In `submit`, await any in-flight `flush` first. On the server, check status inside the same transaction as the upsert. | Server side fixed in 8f51874; web flush fixed in 28fb9f9 |
| L18 | `apps/web/next.config.ts:19-30` | No Content-Security-Policy and no HSTS on the web app (the API has helmet, but users load the Next origin). Also **unverified:** whether Next's rewrite proxy enforces its own body limit near the 10 MB `UPLOAD_MAX_MB`. | Add a basic CSP (`default-src 'self'`; allow fonts and inline styles as needed). Test a 9.9 MB upload through the proxy. | CSP and production-only HSTS added in 28fb9f9. Scripts still need `'unsafe-inline'` (no nonces). Still open: the 9.9 MB upload through the proxy has not been tested, since no servers were run |

Also worth noting, informational only: an admin can deactivate or delete other admins (`admin.routes.ts:54-74`). Self-actions are blocked, so at least one admin always remains. The charts (`components/charts.tsx:26,44`) are `role="img"` with only a summary label. Adding a visually hidden data table would help screen-reader users.

**Checked and found correct:** session tokens are 32 random bytes with an HMAC stored in the DB; cookies are HttpOnly and SameSite=Lax; login timing is equalised with a dummy hash; deactivation revokes sessions; answers stay hidden until submit; the double-submit guard (`updateMany ... status: 'IN_PROGRESS'`) is correct; cross-quiz answer IDs are rejected; percent and progress maths are guarded against division by zero (`summarise`, `computeProgress`, `timeFeasibility`, `keywordInterestHit`, `inferLevel`, `calibrate`); no stack traces reach clients; Anthropic and OpenAI errors are mapped to generic messages; the upload limiter runs before multer; and hooks are called before every early return in the pages I read.

---

## Generated-code tells

**Status:** the API, shared-package and docs items below (requirement IDs, honesty comments, banners, design-doc docstrings now in `docs/ALGORITHMS.md`, API strings, `.env.example`, README bold, the `docs/API.md` markers) were fixed in 8f51874. The `apps/web` items, `apps/web/PRODUCT.md` and `docs/TESTING.md` were fixed in 28fb9f9: restating one-line JSDoc removed, `api.ts` error endings varied, the tagline kept only on the landing hero, `TESTING.md` rewritten without test counts and with the new unit-test areas. `PRODUCT.md` keeps the `impeccable:product-schema` marker because the design tool reads it; the hand-off line was already gone and the prose now reads as a team brief.

The code is clean and consistent. The things that make it read as machine-written are mostly in the docs and comments, plus a few uniform patterns. **Keep** all user-facing honesty labels: the mock-mode banner (`app-shell.tsx:180-191`), "Generated by {model}" badges, the AI-idea labels, the "Resources are suggested by the AI model" note (`roadmaps/[id]/page.tsx:324-326`) and the mock generation notes (`quiz.service.ts:40`). They are a product requirement. The point is to change how the developer-facing text is written, not what it says to users.

### Strongest tells (fix first)
1. **`apps/web/PRODUCT.md:3`**: `<!-- impeccable:product-schema 1 -->` is a design-tool or agent marker. **`:5`**: "_no interview round was run (the user asked for an uninterrupted build)_" reads exactly like an AI agent's hand-off note. **Delete the file**, or rewrite it from scratch as your team's product brief with those two lines removed.
2. **`docs/TESTING.md:5`**: "Status at hand-over: **105 API tests + 5 shared-schema tests passing**". **`:17`**: "it **was not run** during development because no API key was available". **`:19`**: "Verified manually during development: ... mobile (390 px) layouts with headless Chrome". "Hand-over", the exact counts and "headless Chrome" are agent-report language. **Rephrase** in your own voice ("We run `npm test` before each commit; the live-AI suite needs a key and we have run it on <date>"). Do not quote test counts you have not re-run yourselves.
3. **`README.md:165`**: "has **not** been run in this environment because no API key was available" ("this environment" is agent phrasing). **Rephrase:** "We haven't run the live suite yet."
4. **`docs/API.md:7,25-29,34,37,48,61,68`**: 🔒 and 🛡 emoji used as table markers. **Replace** them with an `Auth` column (`user` / `admin` / `none`).

### Requirement IDs in source comments
These read like a checklist being ticked off. Keeping them in **tests** is fine and even useful for an SRS traceability matrix. **Delete** them from source:
- `apps/api/src/documents/extract.ts:13` "(REQ-18, REQ-19)" and `:121` "REQ-19: refuse documents ..."
- `apps/api/src/nlp/keywords.ts:4` "(REQ-14)"
- `apps/api/src/modules/roadmaps/roadmap.controller.ts:12` "REQ-5: validation happens before the AI service is invoked; invalid input never reaches it." (the code says this already)
- `apps/web/src/app/(app)/roadmaps/new/page.tsx:167` "// REQ-5: invalid input never reaches the AI service."
- `apps/api/src/modules/admin/admin.routes.ts:9` "SRS 5.5: only an administrator may ..."

If the examiners want traceability, put a REQ-to-file table in `docs/TESTING.md` instead.

### Self-justifying "honesty" comments
Comments that argue with an imagined reviewer are a strong tell. Shorten each one to a neutral fact or delete it:
- `apps/api/src/ai/index.ts:28` "(never a silent fake)" → `/** Returns the configured provider or throws AI_NOT_CONFIGURED. */`
- `apps/api/src/modules/dashboard/dashboard.routes.ts:19` "Every figure is derived from the user's own records; nothing is fabricated." → delete.
- `apps/api/src/modules/system/system.routes.ts:11` "...used by the UI to show honest AI/embedding mode banners." → "Public status for the UI banners."
- `apps/api/src/nlp/embeddings.ts:14` "...and the status endpoint/UI reports that honestly." → drop "honestly".
- `apps/api/src/ai/types.ts:10-12` "used ONLY by the clearly-labelled mock provider" → "Only read by the mock provider."
- `apps/api/src/modules/quizzes/quiz.service.ts:82` "...are NOT included." → lowercase "not". Shouting capitals in comments is a pattern.
- `apps/api/src/server.ts:25` "NOT real AI output" → same.

### Narrating or boilerplate comments
- `apps/api/src/modules/profile/profile.routes.ts:7` "Controllers are small enough to live beside their routes here." → delete.
- `apps/api/src/middleware/error-handler.ts:11` "Express recognises error handlers by their 4-argument signature." → delete, or shorten to `// 4 args = error handler`.
- One-line JSDoc that restates the function name (63 one-line `/** ... */` comments in all, with very even cadence). Delete the ones that add nothing, for example `apps/web/src/lib/hooks.ts:15` "Loads a GET endpoint with loading/error state and a reload function.", `hooks.ts:66` "Warn before leaving the page while there is unsaved work.", `apps/web/src/components/ui/field.tsx:20` "Label + control + hint/error with correct aria wiring.", `field.tsx:73` "Accessible custom checkbox (native input underneath).", `apps/web/src/components/ui/tag-input.tsx:227` "Multi-select chips for a fixed list (e.g. domains).", `apps/web/src/lib/api.ts:3` "Error thrown for any non-2xx API response or network failure.". Keep the ones that explain *why* (for example `roadmap.service.ts:31`, `api.ts:67` about XHR progress).

### Uniform section banners (30 occurrences)
`/* ------------------------------------------------------------------ Roadmap */` and similar appear in `packages/shared/src/schemas.ts:49-51,87-89,123-125,223-225`, `apps/api/src/ai/prompts.ts:5,76,117,174`, `apps/api/src/ai/mock-provider.ts:34,96,158,219`, `apps/api/src/modules/quizzes/quiz.controller.ts:10,35,59` and `quiz.service.ts:110`. In `apps/api/prisma/schema.prisma:61,133,203,253` they are written as `/// ----`, and Prisma treats `///` as a **documentation comment attached to the next model**, so the banner text ends up as the model's doc. **Delete** most of them, or switch to plain `// Roadmaps`. In schema.prisma use `//`, not `///`.

### Design-doc-sized docstrings
These numbered, formula-heavy blocks read like generated design notes: `apps/api/src/modules/quizzes/grading.ts:10-26`, `apps/api/src/recommendation/scoring.ts:4-23`, `apps/api/src/documents/chunk.ts:1-11`, `apps/api/src/nlp/embeddings.ts:5-15`, `apps/api/src/modules/quizzes/quiz.generation.ts:90-96`, `apps/api/src/ai/structured.ts:32-37`. The content is good and belongs in the project report. **Move** the formulas and thresholds to `docs/` (or the report chapter) and leave a 1-2 line pointer in the code, for example `// Scoring formula: see docs/ALGORITHMS.md#short-answers`.

### Copy and prose patterns
- **README bold density:** lines 6-7, 20, 47, 98, 100, 138-140 bold several phrases per sentence. Trim to one emphasis per section. **`README.md:100`** "Nothing is faked." → delete (defensive tone).
- **Spaced hyphens where em dashes were stripped:** user-facing strings such as `grading.ts:82` "Correct - matches the model answer.", `grading.ts:106` "Partially correct - some key ideas are missing.", `server.ts:25` "AI_PROVIDER=mock - responses are ...", `anthropic-provider.ts:63`, `prompts.ts:3`. **Rephrase** with a period or colon: "Correct: matches the model answer."
- **Rule-of-three tagline:** `apps/web/src/app/(auth)/layout.tsx:45` "Plan what to learn. Build what fits. Prove you know it." The same triad appears in `app/layout.tsx` metadata and on the landing hero. It is fine once; use it in one place and write the others plainly.
- **Identical error cadence:** about 20 messages end in "Please try again." or "Please retry." (`errors.ts`, `anthropic-provider.ts:64-84`, `openai-provider.ts:46-76`, `api.ts:96,115,117`). Vary them, or shorten to the fact ("The AI service timed out.") and let the Retry button do the asking.
- **`.env.example:1-5`:** the `=====` banner box and "NEVER commit your real .env file" read like a template. Shorten to `# Copy to .env and fill in. Do not commit .env.`
- There are no emoji or "seamless / unlock / empower / supercharge / journey" words in the app UI. The only marketing-ish word is "tailored", in LLM prompt text (`prompts.ts:48,85`), which is fine because users never see it.
