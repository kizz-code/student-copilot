import { afterEach, describe, expect, it } from 'vitest';
import { setAiProviderForTests } from '../../src/ai';
import type { AiProvider } from '../../src/ai/types';
import { AiError } from '../../src/lib/errors';
import { generateQuizQuestions } from '../../src/modules/quizzes/quiz.generation';

const FACTS = [
  'A stack removes the most recently added element first.',
  'A queue removes the earliest added element first.',
  'A binary search tree keeps smaller keys in the left subtree.',
  'A hash table maps each key to a bucket using a hash function.',
];
const SOURCE = FACTS.join(' ');
const CONFIG = { documentId: 'doc', title: undefined, questionCount: 5, format: 'SHORT_ANSWER', difficulty: 'BEGINNER' } as const;

const questions = (count: number) =>
  FACTS.slice(0, count).map((fact, i) => ({
    type: 'SHORT_ANSWER',
    question: `What does fact number ${i + 1} say?`,
    options: null,
    correctAnswer: fact,
    explanation: 'The material states this directly.',
    sourceExcerpt: fact,
    marks: 2,
  }));

/** Answers the first call with `count` valid questions and fails the retry. */
function failOnRetry(count: number, error: Error) {
  let calls = 0;
  const provider: AiProvider = {
    name: 'scripted',
    model: 'scripted',
    isMock: true,
    complete: async () => {
      calls++;
      if (calls > 1) throw error;
      return JSON.stringify({ keyConcepts: ['Stack'], questions: questions(count) });
    },
  };
  setAiProviderForTests(provider);
  return () => calls;
}

afterEach(() => setAiProviderForTests(null));

describe('quiz generation when the retry request fails', () => {
  const rateLimited = new AiError('AI_RATE_LIMITED', 'The AI service is busy right now.', 503);

  it('keeps the valid questions from the first request', async () => {
    const calls = failOnRetry(4, rateLimited);
    const quiz = await generateQuizQuestions(SOURCE, [], CONFIG);

    expect(calls()).toBe(2);
    expect(quiz.questions).toHaveLength(4);
    expect(quiz.notes.join(' ')).toMatch(/Only 4 of the 5 requested questions/);
  });

  it('reports the original AI error when too few questions are left for a quiz', async () => {
    failOnRetry(2, rateLimited);
    await expect(generateQuizQuestions(SOURCE, [], CONFIG)).rejects.toBe(rateLimited);
  });

  it('does not hide errors that did not come from the AI service', async () => {
    const bug = new TypeError('unexpected');
    failOnRetry(4, bug);
    await expect(generateQuizQuestions(SOURCE, [], CONFIG)).rejects.toBe(bug);
  });
});
