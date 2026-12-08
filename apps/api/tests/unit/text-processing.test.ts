import { describe, expect, it } from 'vitest';
import { selectChunksForBudget, splitIntoChunks } from '../../src/documents/chunk';
import { extractKeyConcepts } from '../../src/nlp/keywords';
import { tfidfSimilarities } from '../../src/nlp/embeddings';
import { jaccard, normalizeText, shingles, stem } from '../../src/nlp/text';
import { isGrounded, validateQuizQuestions } from '../../src/modules/quizzes/quiz.generation';
import { NOTES_TEXT } from '../helpers';

describe('chunking strategy for long documents', () => {
  const long = Array.from({ length: 60 }, (_, i) => `Paragraph ${i + 1}. ${'Some explanatory sentence about the topic. '.repeat(8)}`).join('\n\n');

  it('splits on paragraph boundaries and never exceeds the chunk size', () => {
    const chunks = splitIntoChunks(long, 1000);
    expect(chunks.length).toBeGreaterThan(5);
    for (const c of chunks) expect(c.text.length).toBeLessThanOrEqual(1000);
    expect(chunks.map((c) => c.index)).toEqual(chunks.map((_, i) => i + 1));
  });

  it('uses everything when the document fits the budget', () => {
    const chunks = splitIntoChunks(NOTES_TEXT, 4000);
    expect(selectChunksForBudget(chunks, 48_000)).toEqual({ selected: chunks, truncated: false });
  });

  it('samples evenly across a long document, keeping first and last sections', () => {
    const chunks = splitIntoChunks(long, 1000);
    const { selected, truncated } = selectChunksForBudget(chunks, 5000);
    expect(truncated).toBe(true);
    expect(selected[0].index).toBe(1);
    expect(selected[selected.length - 1].index).toBe(chunks.length);
    expect(selected.reduce((s, c) => s + c.text.length, 0)).toBeLessThanOrEqual(5000);
  });
});

describe('key concept extraction (REQ-14)', () => {
  it('finds the main concepts of the notes', () => {
    const concepts = extractKeyConcepts(NOTES_TEXT).map((c) => c.toLowerCase());
    expect(concepts.some((c) => c.includes('calvin cycle'))).toBe(true);
    expect(concepts.some((c) => c.includes('photosynthesis'))).toBe(true);
  });

  it('extracts concepts from non-Latin notes and leaves their tokens unstemmed', () => {
    const paragraph = 'प्रकाश संश्लेषण पौधों में होता है। प्रकाश संश्लेषण के लिए क्लोरोफिल आवश्यक है।';
    const concepts = extractKeyConcepts([paragraph, paragraph, paragraph].join('\n\n'));
    expect(concepts).toContain(normalizeText('प्रकाश संश्लेषण'));
    expect(stem('संश्लेषण')).toBe('संश्लेषण');
  });
});

describe('title similarity', () => {
  it('scores two empty token sets as unrelated', () => {
    expect(jaccard(new Set(), new Set())).toBe(0);
    expect(jaccard(new Set(['quiz']), new Set(['quiz']))).toBe(1);
  });
});

describe('TF-IDF cosine similarity fallback', () => {
  it('ranks the topically related document highest', () => {
    const sims = tfidfSimilarities('machine learning models for healthcare predictions', [
      'Predict disease risk with machine learning models trained on patient data',
      'A responsive portfolio website with HTML and CSS',
    ]);
    expect(sims[0]).toBeGreaterThan(sims[1]);
  });
});

describe('quiz grounding validation', () => {
  const sourceShingles = shingles(NOTES_TEXT);
  const norm = normalizeText(NOTES_TEXT);

  it('accepts verbatim excerpts and rejects invented ones', () => {
    expect(isGrounded('The Calvin cycle takes place in the stroma.', sourceShingles, norm)).toBe(true);
    expect(isGrounded('Mitochondria use quantum tunnelling to produce chlorophyll in the nucleus.', sourceShingles, norm)).toBe(false);
  });

  it('grounds excerpts from notes in a non-Latin script (M6)', () => {
    const hindi = [
      'प्रकाश संश्लेषण वह प्रक्रिया है जिसमें पौधे सूर्य के प्रकाश का उपयोग करके भोजन बनाते हैं। यह प्रक्रिया पत्तियों में होती है।',
      'क्लोरोफिल एक हरा वर्णक है जो प्रकाश को अवशोषित करता है।',
    ].join('\n\n');
    const hindiShingles = shingles(hindi);
    const hindiNorm = normalizeText(hindi);
    expect(hindiNorm.length).toBeGreaterThan(50);
    expect(isGrounded('क्लोरोफिल एक हरा वर्णक है जो प्रकाश को अवशोषित करता है।', hindiShingles, hindiNorm)).toBe(true);
    expect(isGrounded('मंगल ग्रह पर पानी की नदियाँ बहती हैं।', hindiShingles, hindiNorm)).toBe(false);
  });

  it('excludes malformed, ungrounded, wrong-type and duplicate questions', () => {
    const good = {
      type: 'MCQ',
      question: 'Where does the Calvin cycle take place?',
      options: ['Stroma', 'Thylakoid membrane', 'Mitochondria', 'Nucleus'],
      correctAnswer: 'stroma',
      explanation: 'The notes say the Calvin cycle takes place in the stroma.',
      sourceExcerpt: 'The Calvin cycle takes place in the stroma.',
      marks: 1,
    };
    const result = validateQuizQuestions(
      [
        good,
        { ...good }, // duplicate
        { ...good, question: 'Which organelle invents chlorophyll quantum states?', sourceExcerpt: 'Chloroplasts perform quantum computing on sunlight photons.' },
        { ...good, question: 'An MCQ with a wrong answer key?', correctAnswer: 'Ribosome' },
        { type: 'SHORT_ANSWER', question: 'What pigment absorbs light?', options: null, correctAnswer: 'Chlorophyll', explanation: 'Chlorophyll absorbs light per the notes.', sourceExcerpt: 'Chlorophyll is the green pigment that absorbs light' },
        { nonsense: true },
      ],
      'MCQ',
      NOTES_TEXT,
    );
    expect(result.valid).toHaveLength(1);
    expect(result.valid[0].correctAnswer).toBe('Stroma'); // normalised to option spelling
    const reasons = result.excluded.map((e) => e.reason).join(' | ');
    expect(reasons).toMatch(/Duplicate/);
    expect(reasons).toMatch(/not found in the uploaded material/);
    expect(reasons).toMatch(/correctAnswer must exactly match one option/);
    expect(reasons).toMatch(/Wrong question type/);
    expect(reasons).toMatch(/Malformed/);
  });
});
