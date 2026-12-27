import { aiQuizEnvelopeSchema, aiQuizQuestionSchema, type AiQuizQuestion, type QuizConfigInput } from '@copilot/shared';
import { getAi } from '../../ai';
import { QUIZ_SYSTEM, quizPrompt, type QuizPromptContext } from '../../ai/prompts';
import { extractJson, formatZodIssues } from '../../ai/structured';
import { env } from '../../config/env';
import { selectChunksForBudget, splitIntoChunks } from '../../documents/chunk';
import { AiError } from '../../lib/errors';
import { normalizeText, shingles, tokenize } from '../../nlp/text';

export const GROUNDING_THRESHOLD = 0.6;

// Grounding check: see docs/ALGORITHMS.md#grounding.
export function isGrounded(excerpt: string, sourceShingles: Set<string>, normalizedSource: string): boolean {
  const norm = normalizeText(excerpt);
  if (norm.length >= 12 && normalizedSource.includes(norm)) return true;
  const ex = shingles(excerpt);
  if (!ex.size) return false;
  let hit = 0;
  for (const s of ex) if (sourceShingles.has(s)) hit++;
  return hit / ex.size >= GROUNDING_THRESHOLD;
}

export interface QuizValidationOutcome {
  valid: AiQuizQuestion[];
  excluded: { question: string; reason: string }[];
  keyConcepts: string[];
}

// Each question is validated on its own so one bad question does not sink the whole quiz.
export function validateQuizQuestions(
  rawItems: unknown[],
  format: QuizConfigInput['format'],
  sourceText: string,
  existing: AiQuizQuestion[] = [],
): QuizValidationOutcome {
  const sourceShingles = shingles(sourceText);
  const normalizedSource = normalizeText(sourceText);
  const seen = new Set(existing.map((q) => normalizeText(q.question)));
  const valid: AiQuizQuestion[] = [];
  const excluded: { question: string; reason: string }[] = [];

  for (const item of rawItems) {
    const label = typeof item === 'object' && item && 'question' in item ? String((item as { question: unknown }).question).slice(0, 140) : '(malformed)';
    const parsed = aiQuizQuestionSchema.safeParse(item);
    if (!parsed.success) {
      excluded.push({ question: label, reason: `Malformed: ${formatZodIssues(parsed.error.issues, 2).join('; ')}` });
      continue;
    }
    const q = parsed.data;
    if (format !== 'MIXED' && q.type !== format) {
      excluded.push({ question: label, reason: `Wrong question type (${q.type})` });
      continue;
    }
    if (q.type === 'SHORT_ANSWER' && tokenize(q.correctAnswer).length > 60) {
      excluded.push({ question: label, reason: 'Model answer is too long for a short-answer question' });
      continue;
    }
    if (!isGrounded(q.sourceExcerpt, sourceShingles, normalizedSource)) {
      excluded.push({ question: label, reason: 'Source excerpt was not found in the uploaded material (possible unsupported content)' });
      continue;
    }
    const key = normalizeText(q.question);
    if (seen.has(key)) {
      excluded.push({ question: label, reason: 'Duplicate question' });
      continue;
    }
    seen.add(key);
    valid.push(
      q.type === 'MCQ'
        ? {
            ...q,
            marks: 1,
            // Normalise the stored answer to the option's exact spelling.
            correctAnswer: q.options!.find((o) => o.toLowerCase() === q.correctAnswer.toLowerCase())!,
          }
        : { ...q, options: null, marks: 2 },
    );
  }
  return { valid, excluded, keyConcepts: [] };
}

export interface GeneratedQuiz {
  questions: AiQuizQuestion[];
  keyConcepts: string[];
  notes: string[];
  provider: string;
  model: string;
}

// Over-asks, validates each question and retries once for the shortfall.
// See docs/ALGORITHMS.md#quiz-generation.
export async function generateQuizQuestions(text: string, docKeyConcepts: string[], config: QuizConfigInput): Promise<GeneratedQuiz> {
  const ai = getAi();
  const chunks = splitIntoChunks(text, env.QUIZ_CHUNK_CHARS);
  const { selected, truncated } = selectChunksForBudget(chunks, env.QUIZ_MAX_SOURCE_CHARS);
  const sourceText = selected.map((c) => c.text).join('\n\n');
  const notes: string[] = [];
  if (truncated) {
    notes.push(
      `This document is long, so questions were generated from ${selected.length} of ${chunks.length} sections sampled evenly across it.`,
    );
  }

  const ask = async (count: number, avoid: AiQuizQuestion[]) => {
    const ctx: QuizPromptContext = {
      sections: selected,
      count,
      format: config.format,
      difficulty: config.difficulty,
      keyConcepts: docKeyConcepts,
      avoidQuestions: avoid.map((q) => q.question),
    };
    const raw = await ai.complete({ task: 'quiz', system: QUIZ_SYSTEM, prompt: quizPrompt(ctx), mockContext: ctx, maxTokens: 32_000 });
    try {
      return aiQuizEnvelopeSchema.parse(extractJson(raw));
    } catch {
      return null;
    }
  };

  const requestCount = Math.min(config.questionCount + Math.ceil(config.questionCount * 0.25), config.questionCount + 5);
  const first = await ask(requestCount, []);
  let valid: AiQuizQuestion[] = [];
  let excluded: { question: string; reason: string }[] = [];
  let keyConcepts: string[] = docKeyConcepts;
  if (first) {
    const outcome = validateQuizQuestions(first.questions, config.format, sourceText);
    valid = outcome.valid;
    excluded = outcome.excluded;
    if (first.keyConcepts.length) keyConcepts = first.keyConcepts;
  }

  const minimumQuestions = Math.min(3, config.questionCount);

  // Controlled retry for the missing questions.
  if (valid.length < config.questionCount) {
    const missing = config.questionCount - valid.length;
    const second = await ask(missing + 2, valid).catch((error: unknown) => {
      // A failed retry must not discard a quiz that is already usable.
      if (!(error instanceof AiError) || valid.length < minimumQuestions) throw error;
      console.warn(`[quiz] retry failed (${error.code}); keeping ${valid.length} valid question(s)`);
      return null;
    });
    if (second) {
      const outcome = validateQuizQuestions(second.questions, config.format, sourceText, valid);
      valid = [...valid, ...outcome.valid];
      excluded = [...excluded, ...outcome.excluded];
    }
  }

  if (excluded.length) {
    console.warn(`[quiz] excluded ${excluded.length} invalid question(s): ${excluded.slice(0, 3).map((e) => e.reason).join(' | ')}`);
  }
  if (valid.length < minimumQuestions) {
    throw new AiError(
      'AI_INVALID_OUTPUT',
      'The AI service could not produce enough valid questions grounded in this document. Material with more explanatory text usually works better.',
    );
  }
  const questions = orderForFormat(valid, config.format).slice(0, config.questionCount);
  if (questions.length < config.questionCount) {
    notes.push(
      `Only ${questions.length} of the ${config.questionCount} requested questions passed validation; ${excluded.length} invalid or unsupported question(s) were excluded.`,
    );
  } else if (excluded.length) {
    notes.push(`${excluded.length} generated question(s) failed validation and were replaced or excluded.`);
  }
  return { questions, keyConcepts: keyConcepts.slice(0, 12), notes, provider: ai.name, model: ai.model };
}

function orderForFormat(questions: AiQuizQuestion[], format: QuizConfigInput['format']) {
  if (format !== 'MIXED') return questions;
  // Interleave so a truncated mixed quiz still contains both types.
  const mcq = questions.filter((q) => q.type === 'MCQ');
  const short = questions.filter((q) => q.type === 'SHORT_ANSWER');
  const out: AiQuizQuestion[] = [];
  while (mcq.length || short.length) {
    if (mcq.length) out.push(mcq.shift()!);
    if (mcq.length) out.push(mcq.shift()!);
    if (short.length) out.push(short.shift()!);
  }
  return out;
}
