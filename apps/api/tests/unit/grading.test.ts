import { describe, expect, it } from 'vitest';
import { applyJudgement, gradeMcq, gradeShortHeuristic, keywordCoverage, keywordPrecision, summarise } from '../../src/modules/quizzes/grading';

const mcq = { id: 'q1', type: 'MCQ' as const, question: 'Where does the Calvin cycle occur?', correctAnswer: 'Stroma', sourceExcerpt: 'x', marks: 1 };
const short = {
  id: 'q2',
  type: 'SHORT_ANSWER' as const,
  question: 'What do the light-dependent reactions produce?',
  correctAnswer: 'They produce ATP and NADPH and release oxygen',
  sourceExcerpt: 'x',
  marks: 2,
};

describe('MCQ grading', () => {
  it('awards full marks for the exact option (case-insensitive) and zero otherwise', () => {
    expect(gradeMcq(mcq, 'stroma')).toMatchObject({ isCorrect: true, marksAwarded: 1 });
    expect(gradeMcq(mcq, 'Nucleus')).toMatchObject({ isCorrect: false, marksAwarded: 0 });
    expect(gradeMcq(mcq, '')).toMatchObject({ isCorrect: false, marksAwarded: 0, evaluation: { verdict: 'unanswered' } });
  });
});

describe('short-answer heuristic grading (TF-IDF mode)', () => {
  it('marks exact answers correct', async () => {
    const g = await gradeShortHeuristic(short, 'They produce ATP and NADPH and release oxygen');
    expect(g).toMatchObject({ isCorrect: true, marksAwarded: 2, evaluation: { method: 'exact', verdict: 'correct' } });
  });

  it('marks paraphrases with all key terms correct', async () => {
    const g = await gradeShortHeuristic(short, 'ATP and NADPH are produced, and oxygen is released');
    expect(g.evaluation.verdict).toBe('correct');
    expect(g.marksAwarded).toBe(2);
  });

  it('marks incomplete answers as partial and flags them as uncertain', async () => {
    const g = await gradeShortHeuristic(short, 'they produce ATP');
    expect(g.evaluation.verdict).toBe('partial');
    expect(g.evaluation.uncertain).toBe(true);
    expect(g.marksAwarded).toBe(1);
  });

  it('marks unrelated answers incorrect and empty answers unanswered', async () => {
    expect((await gradeShortHeuristic(short, 'The mitochondria is the powerhouse')).evaluation.verdict).toBe('incorrect');
    expect((await gradeShortHeuristic(short, '   ')).evaluation.verdict).toBe('unanswered');
  });

  it('computes keyword coverage on stemmed content words', () => {
    expect(keywordCoverage('produces atp', 'They produce ATP and NADPH')).toBeCloseTo(2 / 3, 5);
  });

  it('computes keyword precision as the share of response terms found in the reference', () => {
    expect(keywordPrecision('ATP and glucose', 'They produce ATP and NADPH')).toBeCloseTo(1 / 2, 5);
    expect(keywordPrecision('', 'They produce ATP')).toBe(0);
  });

  it('sends keyword-stuffed answers to review instead of marking them correct', async () => {
    // Full coverage and enough similarity to pass 0.70, but most terms are unrelated.
    const stuffed = 'ATP, NADPH, oxygen, produce, release, chloroplast, thylakoid, grana, stroma, rubisco, carbon, chlorophyll, pigment, glucose, calvin, proton, membrane';
    const g = await gradeShortHeuristic(short, stuffed);
    expect(g.evaluation).toMatchObject({ verdict: 'partial', uncertain: true, keywordCoverage: 1 });
    expect(g.marksAwarded).toBe(1);
  });

  it('marks a pasted paragraph that only contains the answer in passing incorrect', async () => {
    const pasted =
      'Chloroplasts contain thylakoid membranes stacked into grana, surrounded by stroma where enzymes like rubisco fix carbon dioxide. ' +
      'Photosystems absorb light with chlorophyll pigments, carotenoids broaden the spectrum, the electron transport chain pumps protons, ' +
      'and the Calvin cycle builds glucose. They produce ATP and NADPH and release oxygen.';
    expect((await gradeShortHeuristic(short, pasted)).evaluation).toMatchObject({ verdict: 'incorrect', keywordCoverage: 1 });
  });

  it('does not treat two different non-Latin answers as an exact match (M6)', async () => {
    const hindi = { ...short, correctAnswer: 'माइटोकॉन्ड्रिया कोशिका का ऊर्जा केंद्र है' };
    const g = await gradeShortHeuristic(hindi, 'केंद्रक में डीएनए होता है');
    expect(g.evaluation.method).toBe('heuristic');
    expect(g.isCorrect).toBe(false);
    expect((await gradeShortHeuristic(hindi, 'माइटोकॉन्ड्रिया कोशिका का ऊर्जा केंद्र है')).evaluation).toMatchObject({ method: 'exact', verdict: 'correct' });
  });

  it('never treats symbol-only answers as an exact match', async () => {
    const g = await gradeShortHeuristic({ ...short, correctAnswer: '!!!' }, '???');
    expect(g.evaluation.method).toBe('heuristic');
    expect(g.isCorrect).toBe(false);
  });

  it('lets an LLM rubric verdict override an uncertain heuristic verdict', async () => {
    const g = await gradeShortHeuristic(short, 'they produce ATP');
    const j = applyJudgement(short, g, { verdict: 'correct', reason: 'Captures the key idea.' });
    expect(j).toMatchObject({ isCorrect: true, marksAwarded: 2, evaluation: { method: 'heuristic+llm', uncertain: false } });
  });
});

describe('score calculation', () => {
  it('sums awarded marks and computes the percentage', () => {
    expect(summarise([{ marksAwarded: 1 }, { marksAwarded: 0 }, { marksAwarded: 1.5 }], 4)).toEqual({ score: 2.5, maxScore: 4, percent: 62.5 });
    expect(summarise([], 0)).toEqual({ score: 0, maxScore: 0, percent: 0 });
  });
});
