# Product

<!-- impeccable:product-schema 1 -->

Our product brief. The facts here come from our Synopsis and SRS v1.0.

## Platform

web

## Users

College and university students (primary) doing self-directed learning: planning what to study for a course, semester or career goal; choosing a minor/major academic project; revising from their own notes before exams. Basic computer literacy, on laptops and phones. Secondary: an administrator who manages accounts and the curated project catalog. Guests can only read about the platform.

## Product Purpose

Students usually juggle three separate tools for this. We put them in one place: a learning roadmap with milestones, project ideas matched to the student's skills and interests, and quizzes generated only from the notes they upload. We count it a success if students spend less time planning, pick projects that suit them, and can test themselves on their own course material.

## Positioning

The three capabilities share one student profile and link to each other (a recommended project becomes a roadmap; a roadmap checkpoint becomes a quiz on your own notes). Recommendations are explainable (scored, with reasons and skill gaps), and quizzes never use outside facts.

## Capabilities and Constraints

- Roadmaps: LLM-generated, schema-validated, persisted, with topic/milestone progress.
- Projects: content-based ranking over a curated sample catalog + all-MiniLM-L6-v2 semantic similarity, with LLM fallback ideas clearly labelled AI-generated.
- Quizzes: PDF/DOCX/TXT upload, text extraction, no OCR (image-only PDFs are refused with a clear message), MCQ + short answer, autosaved attempts, scored results and history.
- No placement-related features.

## Evidence on Hand

No real users, testimonials, metrics or customer logos exist. The curated project catalog is sample data written by the team. Dashboard numbers must come only from the student's own records.

## Product Principles

1. Honest AI: never present template, cached or mock output as AI generation; say when AI is unavailable; don't show fake progress while it works.
2. Explain every recommendation and every score.
3. The student's material and data are theirs alone.
4. Usability over feature-richness (SRS 5.4).

## Accessibility & Inclusion

Responsive on desktop, tablet and mobile browsers; accessible labelled forms, keyboard navigation and readable contrast (brief requirement). English only in v1.
