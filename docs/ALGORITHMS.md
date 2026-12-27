# Algorithms

This file collects the formulas and thresholds behind the non-AI parts of Student Co-Pilot. The code keeps a short pointer to the matching section here. Every threshold named below is a constant in the code or a setting in `.env`, so check the source before quoting a number in the report.

## Text normalisation

Source: `apps/api/src/nlp/text.ts`.

All matching works on normalised text. The text is lower-cased and put in Unicode NFKD form. Latin accents are then removed, so "café" and "cafe" match. Every character that is not a letter, a combining mark, a digit, a space or one of `+ # . -` becomes a space. Letters and marks from any script are kept, which means Hindi, Marathi or Tamil notes normalise to real words instead of an empty string. Keeping `+`, `#` and `.` preserves tokens such as `c++`, `c#` and `node.js`.

Tokens are the space-separated pieces with leading and trailing dots or hyphens removed. Content tokens drop English stop words and single characters (single digits stay).

Stemming is a light English suffix stripper ("produces", "produced" and "producing" all become "produc"). It only touches tokens made of plain `a-z` letters, so tokens in other scripts pass through unchanged.

## Key concepts

Source: `apps/api/src/nlp/keywords.ts`.

Key concepts are found locally, without an AI call, so the student can see them before generating a quiz. The document is split into paragraphs and then sentences. Every candidate word (at least 3 characters, not a stop word, containing a letter) and every pair of adjacent candidates is counted, along with the number of paragraphs it appears in.

Each term gets the score

```
score = count × (2.2 if it is a two-word term, else 1) × (1 + 0.25 × min(paragraphs, 6)) × (1.15 if longer than 5 characters, else 1)
```

Single words need at least 3 occurrences and pairs at least 2. The highest-scoring terms are taken in order, skipping any word already covered by a chosen pair and the reverse, up to 12 concepts.

## Long documents

Source: `apps/api/src/documents/chunk.ts`.

The text is split into chunks of about `QUIZ_CHUNK_CHARS` characters (4,000 by default). Splits fall on paragraph boundaries first and sentence boundaries second, so no chunk cuts a sentence in half. Only a single sentence longer than the chunk size is cut by length.

If the whole document fits within `QUIZ_MAX_SOURCE_CHARS` (48,000 by default), every chunk is used. Otherwise the code works out how many average-sized chunks fit the budget and picks that many at even spacing across the document, always including the first and the last. This keeps the prompt within the model's limits and the latency target while still covering the beginning, middle and end of the material. The student is told how many sections were used.

## Quiz generation

Source: `apps/api/src/modules/quizzes/quiz.generation.ts`.

Questions are generated only from the selected chunks. The model is asked for about 25% more questions than requested (at most 5 extra). Each question is then checked on its own:

1. it must match the question schema;
2. its type must match the requested format, unless the format is mixed;
3. a short-answer model answer must be at most 60 words;
4. its source excerpt must be grounded in the document (next section);
5. it must not repeat an earlier question (compared after normalisation).

Questions that fail are excluded, not the whole quiz. If fewer than the requested number survive, one more request asks for the missing number plus two, listing the questions already kept so they are not repeated. If that second request itself fails (for example, the AI service is rate limited), the quiz is still created from the questions already kept, as long as they meet the minimum below. Fewer than 3 valid questions (or fewer than requested, when fewer than 3 were requested) is reported as an AI error. For mixed quizzes the result is interleaved two multiple-choice questions to one short-answer question, so a truncated quiz still has both types.

## Grounding

Source: `isGrounded` in `apps/api/src/modules/quizzes/quiz.generation.ts`.

An excerpt counts as grounded when either:

- its normalised form is at least 12 characters long and appears verbatim in the normalised document, or
- at least 60% (`GROUNDING_THRESHOLD`) of its word 3-grams also occur in the document.

An excerpt shorter than three words is treated as a single shingle. An excerpt that normalises to nothing is never grounded.

## Short-answer grading

Source: `apps/api/src/modules/quizzes/grading.ts`.

1. An empty response is unanswered and scores 0.
2. A response whose normalised text equals the normalised model answer is correct. This shortcut is skipped when the normalised text is empty, so two answers made only of symbols never match each other.
3. Otherwise two signals are combined:
   - keyword coverage: the share of the model answer's distinct content stems that appear in the response;
   - similarity: the calibrated sentence-transformer cosine between response and model answer, or the raw bag-of-words cosine on content stems when the model is not loaded.

   `combined = 0.5 × coverage + 0.5 × similarity`. At 0.70 or more the answer is correct (full marks). From 0.40 up to 0.70 it is partial (half marks, rounded to the nearest 0.5) and flagged as uncertain. Below 0.40 it is incorrect.
4. A precision guard stops keyword stuffing. Precision is the share of the response's distinct content stems that appear in the question, the model answer or the source excerpt. A response is padded when it has more than `max(3 × model-answer terms, 15)` distinct content stems. A padded response with precision below 0.2 is incorrect. A response that would be correct but is padded or has precision below 0.5 is lowered to partial, which sends it to the LLM re-check.
5. Uncertain answers are re-checked by the LLM with an explicit rubric when a provider is configured and `QUIZ_LLM_GRADING=true`. The LLM verdict replaces the heuristic one. If the call fails, the heuristic verdict stands and stays flagged as uncertain so the student can review it. Student responses are sent to the model as JSON strings.

Multiple-choice answers are a case-insensitive exact match with the stored option.

## Semantic similarity

Source: `apps/api/src/nlp/embeddings.ts`.

The main method is the pretrained sentence transformer all-MiniLM-L6-v2, an ONNX export run locally in Node with `@huggingface/transformers`. Texts are embedded with mean pooling and L2 normalisation into 384-dimensional vectors and compared by cosine similarity. The model is downloaded once from the Hugging Face Hub and cached in `EMBEDDINGS_CACHE_DIR`. Project embeddings are cached in the database.

If the model is disabled or cannot be loaded, TF-IDF vectors with cosine similarity are used instead, and `/api/system/status` reports which method is active. TF-IDF is computed over the query plus the documents being compared: term weight is `1 + ln(count)` and inverse document frequency is `ln((1 + n) / (1 + df)) + 1`.

### Calibration

Raw cosine values have a different useful range for each method. MiniLM cosine for related but not identical texts usually lies between 0.15 and 0.60, and TF-IDF cosine between 0 and 0.35. Values are rescaled linearly from that range into 0 to 1 and clamped.

## Project recommendation score

Source: `apps/api/src/recommendation/scoring.ts`.

Each project gets a content-based score against the student's profile:

```
score = Σ wᵢ · cᵢ / Σ wᵢ
```

Every component cᵢ lies in 0 to 1, so the score does too. The default weights come from `.env`: skills 0.30, domain and interests 0.20, difficulty 0.15, objectives 0.25, time 0.10.

- Skill match: the average credit over the project's required skills. A skill the student has earns 0.6 at Beginner, 0.85 at Intermediate and 1.0 at Advanced. A closely related skill (for example TypeScript for JavaScript) earns 0.4. A project with no listed skills scores a neutral 0.5.
- Domain and interests: a preferred-domain match (1 or 0) blended 60/40 with an interest match, which is the larger of keyword hits and semantic similarity. When the student gave neither domains nor interests this is a neutral 0.5.
- Difficulty fit: 1 for the requested level, 0.5 one level away, 0.1 two levels away. With "Any", the target level is inferred from the average level of the student's skills.
- Objective alignment: the calibrated semantic similarity between the student's objectives and interests and the project text.
- Time feasibility: 1 when the estimate fits the available weeks, falling linearly to 0 at twice the available time.

A matching preferred project type adds 0.05, capped at 1.

## Structured output

Source: `apps/api/src/ai/structured.ts`.

Every AI response goes through the same loop: call the provider, pull the JSON object out of the reply (code fences and stray prose are tolerated), validate it against the schema and run optional semantic checks such as the roadmap's time budget. If anything fails, the request is sent again with the list of problems appended, up to `AI_VALIDATION_RETRIES` extra attempts (1 by default).

A schema failure on the last attempt raises `AI_INVALID_OUTPUT`. If the schema passed but semantic checks still fail, the last valid value is returned together with the remaining issues, and the caller decides what to do. For roadmaps that means deterministic corrections, each recorded and shown to the student.

## Roadmap templates and resources

The Synopsis describes the roadmap module as a large language model "guided by curated topic templates". `apps/api/src/modules/roadmaps/curriculum.ts` holds those templates and a list of learning resources.

1. **Area detection.** The goal, preferred learning area, priority topics and source project are matched against each area's phrases (web, DSA, Python, ML, databases, Java, C++, CS fundamentals, mobile, DevOps, security).
2. **Template in the prompt.** For up to two detected areas, the reference syllabus (topic: subtopics) is added to the prompt. The model chooses, orders and trims topics to the student's level and hours, and writes 3–5 concrete subtopics per topic. It is told not to write links.
3. **Deterministic clean-up.** Phase weeks are rescaled to the target duration. Topic hours are scaled down when they exceed the student's capacity, and scaled up to about 85 % of it when the plan uses less than 60 %. Every change is recorded and shown on the roadmap. A topic with fewer than three subtopics is topped up from the template entry it overlaps most.
4. **Resources.** For each topic, curated resources in the detected areas are scored by tag matches: 3 for a match in the topic title, 1 for a match in a subtopic. A DSA topic always gets Striver's A2Z sheet, the best concept reference, and LeetCode, GeeksforGeeks and Code360 for practice. A model-suggested link is kept only if it points at a trusted learning site, and it is marked as unchecked in the UI.

With a local model (`AI_PROVIDER=ollama`), budget problems are corrected in step 3 instead of with a second model call, because a retry would double the wait.
