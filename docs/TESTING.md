# Testing

## Automated (run with `npm test`)

The automated tests use the mock AI provider (or a scripted fake that returns crafted, malformed or failing responses) and a real PostgreSQL test database: an embedded PostgreSQL 17 that starts on port 5434, or whatever `TEST_DATABASE_URL` points to. We run `npm test` before each commit; run it yourself to see the current results.

| Area | File | Covers |
|---|---|---|
| Auth & protected routes | `apps/api/tests/api/auth.test.ts` | register/login/logout/me, bcrypt hashing, hashed session tokens, cookie flags, duplicate email, generic login errors, expired and forged sessions, deactivated users, change password, account deletion with confirmation, 401 on every protected route, CSRF origin check, malformed JSON, status endpoint leaks no secrets, profile validation |
| Data isolation | `tests/api/isolation.test.ts` | another student cannot read, modify or delete roadmaps, documents, quizzes, attempts, saved projects or private AI ideas; body `userId` is ignored; admin-only endpoints; deactivation revokes sessions |
| Roadmaps | `tests/api/roadmaps.test.ts`, `tests/unit/roadmap-ai.test.ts` | REQ-5 (invalid input never reaches the AI), generation + persistence, prompt carries constraints, topic/milestone progress (REQ-4), AI failure → retryable error and nothing saved (REQ-6), malformed output → controlled retry → 502, replace-after-success, AI_NOT_CONFIGURED, schema validation, time-budget checks and deterministic normalisation |
| Recommendations | `tests/api/recommendations.test.ts`, `tests/unit/scoring.test.ts` | ranked results with reasons and skill gaps (REQ-8), domain/difficulty filters (REQ-9), validation, hybrid fallback, rejection of malformed/duplicate/out-of-filter ideas, AI failure keeps catalog results, save/remove (REQ-10), saving accepts AI ideas; scoring formula, weights, aliases, related skills, time and difficulty components |
| Documents & quizzes | `tests/api/quizzes.test.ts`, `tests/unit/documents.test.ts`, `tests/unit/text-processing.test.ts` | PDF/DOCX/TXT extraction, unsupported and corrupt files (REQ-18), image-only PDFs (REQ-19), size limit, DOCX size bounds (archives that inflate past the limit are rejected, normal ones pass), key concepts (REQ-14), chunking strategy, grounding check, grounding and key concepts for notes in non-Latin scripts, exclusion of ungrounded questions + retry, too-few-valid-questions error, answers hidden before submission, autosave, scoring, double-submit protection, history, cross-quiz answer rejection |
| Grading | `tests/unit/grading.test.ts` | MCQ grading, short-answer heuristic (exact / paraphrase / partial-uncertain / incorrect / unanswered), keyword precision, keyword-stuffed answers sent to review instead of marked correct, no false exact match between different non-Latin answers, LLM rubric override, score calculation |
| Shared schemas | `packages/shared/src/schemas.test.ts` | required-field messages, normalisation, MCQ validation, domain validation |

**Live AI (opt-in, separate):** `npm run test:live-ai -w @copilot/api` generates a real roadmap and real project ideas with the provider in `.env`. It skips itself when no key is set. We have not run it yet because we do not have a key; run it before a demo with a real provider.

**Checked by hand:** production builds of the API and web app; the full flow through the Next.js proxy (register → onboarding → recommendations → save → roadmap from project → topic progress → upload → quiz → submit → results); the all-MiniLM-L6-v2 model loading locally (related text scored much higher than unrelated text); and phone-width layouts. Repeat these with the checklist below when something in that path changes.

## Manual testing checklist

**Setup**
- [ ] `/api/system/status` shows the expected AI mode and `sentence-transformer` embeddings once the model has loaded
- [ ] With `AI_PROVIDER=mock` a mock-mode banner appears on every app page

**Accounts**
- [ ] Register with an invalid email/short password → field errors; a valid registration lands on onboarding
- [ ] Complete onboarding (skills with levels, interests, domains) → dashboard shows empty states and zero stats
- [ ] Sign out, then open `/dashboard` → redirected to sign-in; sign in again → returns to the page
- [ ] Wrong password → generic error; change password in Settings → other sessions are signed out

**Module 1: Roadmaps**
- [ ] Submit an empty roadmap form → validation messages, no request is sent
- [ ] Generate (e.g. 2 h/day × 5 days, 8 weeks) → "What happens now" with an elapsed-seconds counter, then a timeline; phase weeks add up to about 8
- [ ] Expand/collapse phases; tick topics and milestones → progress bar and counts update and persist on reload
- [ ] Rename; Regenerate with "Replace old" → confirmation dialog, old roadmap removed only after success
- [ ] Delete → confirmation dialog → removed from list and dashboard
- [ ] Stop the AI (bad key) → error with **Try again**, inputs kept, nothing saved

**Module 2: Projects**
- [ ] Recommend → ranked cards with score, reasons, required skills (green = have, amber = gap), "More detail" breakdown
- [ ] Change the domain/difficulty filters → the ranked list narrows straight away with no new request (check the network tab); a filter with no matches offers **Generate ideas for this filter**
- [ ] With narrow preferences the AI section explains the fallback; AI cards are violet and labelled "AI-generated idea · not verified"
- [ ] **Generate more ideas** adds new, non-duplicate ideas; any rejected suggestions are listed with reasons
- [ ] Save/unsave → shortlist page updates; removing asks for confirmation
- [ ] **Create learning roadmap** → generator pre-filled with the project's gaps and prerequisites → generate → roadmap notes the project
- [ ] Impossible preferences → "No suitable project found" with suggestions (REQ-11)

**Module 3: Quizzes**
- [ ] Drag-and-drop and file picker both upload; progress shown; key concepts and preview appear
- [ ] Upload `.pptx`, a renamed non-PDF, a file over the limit, and a scanned PDF → specific error each time (no OCR claim)
- [ ] Generate MCQ, short-answer and mixed quizzes at different difficulties
- [ ] Take the quiz: navigator, previous/next, arrow keys, "Answers saved" indicator; reload mid-quiz → answers restored
- [ ] Submit with blanks → confirmation shows the unanswered count; results show score, verdict counts, correct answers, explanations, source excerpts and feedback
- [ ] Retry → new attempt; history lists both with dates and scores; dashboard stats and charts update
- [ ] Delete a document → its quizzes and history remain

**Admin**
- [ ] Sign in as the seeded admin → `/admin` shows counts and users; deactivate a student (they are signed out); add and remove a curated project
- [ ] A student opening `/admin` sees "Administrator access required"; the API returns 403

**Responsive and accessibility**
- [ ] Check 390 px, 768 px and 1440 px widths: no horizontal scrolling, the drawer menu works on mobile
- [ ] Keyboard only: skip link, focus rings, dialogs trap focus and close with Esc, radio groups and checkboxes are operable
