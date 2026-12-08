# REST API reference

Base URL: `/api` (via the Next.js proxy at `http://localhost:3000/api`, or directly at `http://localhost:4000/api`).

Envelope: success `{"ok": true, "data": …}`; failure `{"ok": false, "error": {"code", "message", "details?": {field: [msg]}, "retryable?": true}}`.

Auth: the `sc_session` HttpOnly cookie, set by register and login. The Auth column in each table says who may call the endpoint: `none` (public), `user` (any signed-in user) or `admin` (administrators only).

Common status codes: 400 bad request · 401 not signed in / session expired · 403 forbidden or cross-origin · 404 not found **or not yours** · 409 conflict · 413 too large · 422 validation (`details` per field) · 429 rate limited · 502 AI output invalid · 503 AI / DB unavailable · 504 AI timeout.

Rate limits: auth 20 / 15 min per IP and email; AI generation 40 / hour per user; uploads 30 / hour per user; `/system/status` 120 / min per IP (the first three are configurable).

## System
| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/system/status` | none | AI provider + mode (`live`/`mock`/`unconfigured`), embedding mode, upload limits, DB health (cached for a few seconds) |
| GET | `/system/health` | none | Liveness |

## Auth
| Method | Path | Auth | Body | Notes |
|---|---|---|---|---|
| POST | `/auth/register` | none | `{name, email, password}` | 201 + cookie. Password ≥ 8 chars with a letter and a number. 409 on duplicate email |
| POST | `/auth/login` | none | `{email, password}` | Generic 401 for bad credentials; 403 if deactivated |
| POST | `/auth/logout` | none | – | Revokes the session server-side |
| GET | `/auth/me` | user | – | `{user}` |
| POST | `/auth/change-password` | user | `{currentPassword, newPassword}` | Revokes every session and sets a fresh cookie for this one |
| DELETE | `/auth/account` | user | `{password, confirm: "DELETE"}` | Permanently deletes all user data |

## Profile
| Method | Path | Auth | Body / notes |
|---|---|---|---|
| GET | `/profile` | user | Profile, skills, last recommendation preferences |
| PUT | `/profile` | user | `{name, institution?, program?, yearOfStudy?, bio?, learningGoals?, weeklyHours?, interests[], preferredDomains[], skills[{name, level}], completeOnboarding?}` |

## Dashboard
| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/dashboard` | user | Stats, active roadmap, recent attempts, score trend, saved projects and weekly activity, all computed from the user's own records |

## Roadmaps
| Method | Path | Auth | Body / notes |
|---|---|---|---|
| POST | `/roadmaps/generate` | user | `{goal, learningArea?, currentLevel, existingSkills[], studyHours, studyHoursUnit: PER_DAY\|PER_WEEK, studyDaysPerWeek?, targetDuration, targetDurationUnit: WEEKS\|MONTHS, pace, priorityTopics[], sourceProjectId?, replaceRoadmapId?}`. Validated before any AI call; the result is saved. `replaceRoadmapId` is deleted only after successful generation. A `sourceProjectId` whose project has since been deleted is ignored |
| GET | `/roadmaps` | user | Summaries with progress |
| GET | `/roadmaps/:id` | user | Phases, topics, milestones, checkpoints, resources, adjustments |
| PATCH | `/roadmaps/:id` | user | `{title}` |
| PATCH | `/roadmaps/:id/topics/:topicId` | user | `{completed: boolean}` |
| PATCH | `/roadmaps/:id/phases/:phaseId/milestone` | user | `{completed: boolean}` |
| DELETE | `/roadmaps/:id` | user | |

## Projects
| Method | Path | Auth | Body / notes |
|---|---|---|---|
| POST | `/projects/recommendations` | user | `{preferences: {skills[{name, level}], interests[], preferredDomains[], difficulty: ANY\|…, learningObjectives?, previousProjects?, availableWeeks, projectType}, filters?: {domain?, difficulty?}}`. Returns `{recommendations[], generated[], meta{candidatesConsidered, relevantCount, threshold, minResults, aiFallbackTriggered, aiFallbackError, rejectedGenerated[], similarityMode, weights}}`. If the AI fails, catalog results are still returned |
| POST | `/projects/generate-more` | user | `{preferences, filters?, excludeTitles[], count (1–6)}` → `{generated[], rejected[]}` |
| GET | `/projects/catalog?domain&difficulty&q` | user | Curated catalog plus your accepted AI ideas |
| GET | `/projects/:id` | user | Curated project, or your own AI idea |
| GET | `/projects/saved` | user | Shortlist |
| POST | `/projects/:id/save` | user | `{note?}`. Idempotent; saving an AI idea accepts (keeps) it |
| DELETE | `/projects/:id/save` | user | |

Each recommendation contains: `project` (title, description, domain, difficulty, requiredSkills, estimatedWeeks, learningOutcomes, techStack, prerequisites, extensions, projectType, source `CURATED|AI_GENERATED`), `score` (0–1), `breakdown`, `reasons[]`, `matchedSkills[]`, `skillGaps[]`, `saved`, `origin`.

## Documents
| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/documents` | user | `multipart/form-data` field `file` (.pdf/.docx/.txt, ≤ `UPLOAD_MAX_MB`). 422 codes: `UNSUPPORTED_FILE`, `CORRUPT_FILE`, `PROTECTED_FILE`, `NO_EXTRACTABLE_TEXT`, `INSUFFICIENT_TEXT`; 413 too large |
| GET | `/documents` · `/documents/:id` | user | Metadata, key concepts, 600-char preview (never the full text) |
| DELETE | `/documents/:id` | user | Quizzes and attempts are kept |

## Quizzes and attempts
| Method | Path | Auth | Body / notes |
|---|---|---|---|
| POST | `/quizzes` | user | `{documentId, questionCount (3–20), format: MCQ\|SHORT_ANSWER\|MIXED, difficulty, title?}` |
| GET | `/quizzes` · `/quizzes/:id` | user | The quiz for taking: no answers, explanations or excerpts |
| DELETE | `/quizzes/:id` | user | |
| POST | `/quizzes/:id/attempts` | user | Starts an attempt or resumes the one in progress |
| PUT | `/attempts/:id/answers` | user | `{answers[{questionId, response}]}` autosave (409 once submitted, including a save that arrives while the submit is committing) |
| POST | `/attempts/:id/submit` | user | `{answers[]}` grades and returns the full result; a second submit gets 409 |
| GET | `/attempts/:id` | user | Result with correct answers, explanations, excerpts, feedback and evaluation method |
| GET | `/attempts?quizId=` | user | Submitted attempt history |

## Admin
| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/admin/overview` | admin | Counts + user list |
| PATCH | `/admin/users/:id` | admin | `{isActive}`; deactivation revokes sessions (not allowed on yourself) |
| DELETE | `/admin/users/:id` | admin | Permanently deletes the user |
| GET · POST | `/admin/projects` | admin | List / add curated projects |
| DELETE | `/admin/projects/:id` | admin | Remove a curated project |
