import { z } from 'zod';
import type { AttemptAnswerDTO } from '@copilot/shared';
import { aiStatus, getAi } from '../../ai';
import { GRADING_SYSTEM, gradingPrompt, type GradingItem } from '../../ai/prompts';
import { extractJson } from '../../ai/structured';
import { env } from '../../config/env';
import { pairSimilarity, calibrate } from '../../nlp/embeddings';
import { contentStems, normalizeText, round } from '../../nlp/text';

// Short-answer scoring, thresholds and the LLM re-check: see docs/ALGORITHMS.md#short-answer-grading.

export const CORRECT_THRESHOLD = 0.7;
export const PARTIAL_THRESHOLD = 0.4;
export const MIN_PRECISION = 0.5;
export const IRRELEVANT_PRECISION = 0.2;

type Evaluation = NonNullable<AttemptAnswerDTO['evaluation']>;

export interface GradedAnswer {
  isCorrect: boolean | null;
  marksAwarded: number;
  feedback: string;
  evaluation: Evaluation;
}

export interface GradableQuestion {
  id: string;
  type: 'MCQ' | 'SHORT_ANSWER';
  question: string;
  correctAnswer: string;
  sourceExcerpt: string;
  marks: number;
}

export function gradeMcq(q: GradableQuestion, response: string): GradedAnswer {
  if (!response.trim()) {
    return { isCorrect: false, marksAwarded: 0, feedback: 'Not answered.', evaluation: { method: 'exact', verdict: 'unanswered', uncertain: false } };
  }
  const correct = response.trim().toLowerCase() === q.correctAnswer.trim().toLowerCase();
  return {
    isCorrect: correct,
    marksAwarded: correct ? q.marks : 0,
    feedback: correct ? 'Correct.' : `Incorrect. The correct answer is "${q.correctAnswer}".`,
    evaluation: { method: 'exact', verdict: correct ? 'correct' : 'incorrect', uncertain: false },
  };
}

export function keywordCoverage(response: string, modelAnswer: string): number {
  const expected = new Set(contentStems(modelAnswer));
  if (!expected.size) return 0;
  const got = new Set(contentStems(response));
  let hit = 0;
  for (const t of expected) if (got.has(t)) hit++;
  return hit / expected.size;
}

/** Share of the response's distinct content terms that also appear in the reference text. */
export function keywordPrecision(response: string, reference: string): number {
  const got = new Set(contentStems(response));
  if (!got.size) return 0;
  const allowed = new Set(contentStems(reference));
  let hit = 0;
  for (const t of got) if (allowed.has(t)) hit++;
  return hit / got.size;
}

function isPadded(response: string, modelAnswer: string): boolean {
  const responseTerms = new Set(contentStems(response)).size;
  const modelTerms = new Set(contentStems(modelAnswer)).size;
  return responseTerms > Math.max(3 * modelTerms, 15);
}

export async function gradeShortHeuristic(q: GradableQuestion, response: string): Promise<GradedAnswer> {
  const answer = response.trim();
  if (!answer) {
    return {
      isCorrect: false,
      marksAwarded: 0,
      feedback: `Not answered. Model answer: "${q.correctAnswer}".`,
      evaluation: { method: 'heuristic', verdict: 'unanswered', uncertain: false },
    };
  }
  const normalized = normalizeText(answer);
  // An empty normalised string (only symbols, say) must not count as an exact match.
  if (normalized && normalized === normalizeText(q.correctAnswer)) {
    return { isCorrect: true, marksAwarded: q.marks, feedback: 'Correct: matches the model answer.', evaluation: { method: 'exact', verdict: 'correct', uncertain: false } };
  }
  const coverage = keywordCoverage(answer, q.correctAnswer);
  const sim = await pairSimilarity(answer, q.correctAnswer);
  const similarity = sim.mode === 'sentence-transformer' ? calibrate('sentence-transformer', sim.raw) : sim.raw;
  const combined = 0.5 * coverage + 0.5 * similarity;
  const precision = keywordPrecision(answer, `${q.question} ${q.correctAnswer} ${q.sourceExcerpt}`);
  let verdict: 'correct' | 'partial' | 'incorrect' =
    combined >= CORRECT_THRESHOLD ? 'correct' : combined >= PARTIAL_THRESHOLD ? 'partial' : 'incorrect';
  const padded = isPadded(answer, q.correctAnswer);
  if (padded && precision < IRRELEVANT_PRECISION) verdict = 'incorrect';
  else if (verdict === 'correct' && (padded || precision < MIN_PRECISION)) verdict = 'partial';
  return {
    isCorrect: verdict === 'correct',
    marksAwarded: verdict === 'correct' ? q.marks : verdict === 'partial' ? Math.round((q.marks / 2) * 2) / 2 : 0,
    feedback: describe(verdict, q.correctAnswer, coverage, similarity),
    evaluation: {
      method: 'heuristic',
      verdict,
      uncertain: verdict === 'partial',
      keywordCoverage: round(coverage, 2),
      similarity: round(similarity, 2),
    },
  };
}

function describe(verdict: string, modelAnswer: string, coverage: number, similarity: number) {
  const metrics = `Key-term coverage ${Math.round(coverage * 100)}%, similarity ${Math.round(similarity * 100)}%.`;
  if (verdict === 'correct') return `Correct. ${metrics}`;
  if (verdict === 'partial') return `Partially correct. Some key ideas are missing. Compare with the model answer: "${modelAnswer}". ${metrics}`;
  return `Incorrect. Model answer: "${modelAnswer}". ${metrics}`;
}

const gradesSchema = z.object({
  grades: z.array(z.object({ id: z.string(), verdict: z.enum(['correct', 'partial', 'incorrect']), reason: z.string().max(600) })),
});

/** Batch re-check of uncertain short answers with the LLM rubric. Returns a map of id → verdict. */
export async function llmJudge(items: GradingItem[]): Promise<Map<string, { verdict: 'correct' | 'partial' | 'incorrect'; reason: string }>> {
  const out = new Map<string, { verdict: 'correct' | 'partial' | 'incorrect'; reason: string }>();
  if (!items.length || !env.QUIZ_LLM_GRADING || !aiStatus().configured) return out;
  try {
    const ai = getAi();
    const raw = await ai.complete({
      task: 'grade-short-answers',
      system: GRADING_SYSTEM,
      prompt: gradingPrompt(items),
      mockContext: { items },
      maxTokens: 8_000,
    });
    const parsed = gradesSchema.safeParse(extractJson(raw));
    if (!parsed.success) return out;
    const ids = new Set(items.map((i) => i.id));
    for (const g of parsed.data.grades) if (ids.has(g.id)) out.set(g.id, { verdict: g.verdict, reason: g.reason });
  } catch (error) {
    console.warn('[grading] LLM re-check failed; keeping heuristic verdicts:', (error as Error).message);
  }
  return out;
}

export function applyJudgement(q: GradableQuestion, graded: GradedAnswer, judged: { verdict: 'correct' | 'partial' | 'incorrect'; reason: string }): GradedAnswer {
  const marks = judged.verdict === 'correct' ? q.marks : judged.verdict === 'partial' ? Math.round((q.marks / 2) * 2) / 2 : 0;
  return {
    isCorrect: judged.verdict === 'correct',
    marksAwarded: marks,
    feedback: `${judged.reason}${judged.verdict !== 'correct' ? ` Model answer: "${q.correctAnswer}".` : ''}`,
    evaluation: { ...graded.evaluation, method: 'heuristic+llm', verdict: judged.verdict, uncertain: false },
  };
}

export function summarise(scored: { marksAwarded: number }[], maxScore: number) {
  const score = round(scored.reduce((s, a) => s + a.marksAwarded, 0), 2);
  return { score, maxScore, percent: maxScore ? round((score / maxScore) * 100, 1) : 0 };
}
