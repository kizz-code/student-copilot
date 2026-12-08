import { afterEach, describe, expect, it } from 'vitest';
import { setAiProviderForTests } from '../../src/ai';
import { prisma } from '../../src/lib/prisma';
import { makeDocx, makeImageOnlyPdf, makeTextPdf } from '../fixtures';
import { NOTES_TEXT, registeredAgent, ScriptedProvider } from '../helpers';

afterEach(() => setAiProviderForTests(null));

type Agent = Awaited<ReturnType<typeof registeredAgent>>['agent'];

async function upload(agent: Agent, name: string, content: Buffer | string) {
  return agent.post('/api/documents').attach('file', Buffer.isBuffer(content) ? content : Buffer.from(content), name);
}

describe('document upload (REQ-13, REQ-18, REQ-19)', () => {
  it('accepts TXT, PDF and DOCX and extracts key concepts without storing the file', async () => {
    const { agent } = await registeredAgent();
    for (const [name, content] of [
      ['notes.txt', NOTES_TEXT],
      ['notes.pdf', await makeTextPdf()],
      ['notes.docx', await makeDocx()],
    ] as const) {
      const res = await upload(agent, name, content);
      expect(res.status, name).toBe(201);
      expect(res.body.data.document.charCount).toBeGreaterThan(300);
      expect(res.body.data.document.keyConcepts.length).toBeGreaterThan(0);
    }
    expect(Object.keys((await agent.get('/api/documents')).body.data.documents[0])).not.toContain('text');
  });

  it('rejects unsupported and corrupt files with clear messages', async () => {
    const { agent } = await registeredAgent();
    const pptx = await upload(agent, 'slides.pptx', 'PK fake');
    expect(pptx.status).toBe(422);
    expect(pptx.body.error.code).toBe('UNSUPPORTED_FILE');
    const fakePdf = await upload(agent, 'notes.pdf', 'definitely not a pdf');
    expect(fakePdf.body.error.code).toBe('CORRUPT_FILE');
  });

  it('notifies the user that image-only PDFs cannot be used (no OCR)', async () => {
    const { agent } = await registeredAgent();
    const res = await upload(agent, 'scan.pdf', await makeImageOnlyPdf());
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('NO_EXTRACTABLE_TEXT');
    expect(res.body.error.message).toMatch(/OCR is not supported/);
  });

  it('enforces the maximum upload size', async () => {
    const { agent } = await registeredAgent();
    const res = await upload(agent, 'big.txt', 'a'.repeat(1.2 * 1024 * 1024));
    expect(res.status).toBe(413);
    expect(res.body.error.message).toMatch(/maximum upload size is 1 MB/);
  });

  it('requires a file', async () => {
    const { agent } = await registeredAgent();
    expect((await agent.post('/api/documents').send({})).status).toBe(400);
  });
});

describe('quiz generation, attempts and scoring (REQ-15 - REQ-17)', () => {
  it('generates a grounded quiz that does not leak answers before submission', async () => {
    const { agent } = await registeredAgent();
    const doc = (await upload(agent, 'notes.txt', NOTES_TEXT)).body.data.document;
    const res = await agent.post('/api/quizzes').send({ documentId: doc.id, questionCount: 5, format: 'MIXED', difficulty: 'BEGINNER' });
    expect(res.status).toBe(201);
    const quiz = res.body.data.quiz;
    expect(quiz.questions.length).toBeGreaterThanOrEqual(3);
    expect(quiz.questions.length).toBeLessThanOrEqual(5);
    expect(new Set(quiz.questions.map((q: { type: string }) => q.type)).size).toBe(2);
    expect(JSON.stringify(quiz.questions)).not.toMatch(/correctAnswer|explanation|sourceExcerpt/);
    expect(quiz.generationNotes.join(' ')).toMatch(/mock mode/);

    const stored = await prisma.quizQuestion.findMany({ where: { quizId: quiz.id } });
    for (const q of stored) expect(NOTES_TEXT).toContain(q.sourceExcerpt);
  });

  it('validates quiz configuration', async () => {
    const { agent } = await registeredAgent();
    const doc = (await upload(agent, 'notes.txt', NOTES_TEXT)).body.data.document;
    const res = await agent.post('/api/quizzes').send({ documentId: doc.id, questionCount: 50, format: 'ESSAY', difficulty: 'BEGINNER' });
    expect(res.status).toBe(422);
    expect(Object.keys(res.body.error.details)).toEqual(expect.arrayContaining(['questionCount', 'format']));
  });

  it('excludes ungrounded questions and retries for the missing ones', async () => {
    const grounded = (i: number) => ({
      type: 'MCQ',
      question: `Grounded question number ${i} about the Calvin cycle?`,
      options: ['Stroma', 'Nucleus', 'Ribosome', 'Cell wall'],
      correctAnswer: 'Stroma',
      explanation: 'The notes state it takes place in the stroma.',
      sourceExcerpt: 'The Calvin cycle takes place in the stroma.',
      marks: 1,
    });
    const invented = { ...grounded(99), question: 'Which planet hosts photosynthesis labs?', sourceExcerpt: 'Mars hosts the largest photosynthesis laboratories in the galaxy.' };
    const ai = new ScriptedProvider().enqueue(
      JSON.stringify({ keyConcepts: ['Calvin cycle'], questions: [grounded(1), invented, grounded(2)] }),
      JSON.stringify({ keyConcepts: [], questions: [grounded(3), grounded(4)] }),
    );
    setAiProviderForTests(ai);
    const { agent } = await registeredAgent();
    const doc = (await upload(agent, 'notes.txt', NOTES_TEXT)).body.data.document;
    const res = await agent.post('/api/quizzes').send({ documentId: doc.id, questionCount: 4, format: 'MCQ', difficulty: 'BEGINNER' });
    expect(res.status).toBe(201);
    expect(ai.calls).toHaveLength(2);
    expect(res.body.data.quiz.questions.map((q: { question: string }) => q.question)).not.toContain(invented.question);
    expect(res.body.data.quiz.questions).toHaveLength(4);
    // The material is sent as delimited data.
    expect(ai.calls[0].prompt).toMatch(/<<<MATERIAL/);
  });

  it('fails clearly when too few valid questions can be produced', async () => {
    setAiProviderForTests(new ScriptedProvider().enqueue('{"questions": []}', 'garbage'));
    const { agent } = await registeredAgent();
    const doc = (await upload(agent, 'notes.txt', NOTES_TEXT)).body.data.document;
    const res = await agent.post('/api/quizzes').send({ documentId: doc.id, questionCount: 5, format: 'MCQ', difficulty: 'BEGINNER' });
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe('AI_INVALID_OUTPUT');
  });

  it('autosaves answers, scores the submission, prevents double submission and records history', async () => {
    const { agent } = await registeredAgent();
    const doc = (await upload(agent, 'notes.txt', NOTES_TEXT)).body.data.document;
    const quiz = (await agent.post('/api/quizzes').send({ documentId: doc.id, questionCount: 4, format: 'MIXED', difficulty: 'BEGINNER' })).body.data.quiz;
    const attempt = (await agent.post(`/api/quizzes/${quiz.id}/attempts`)).body.data.attempt;
    expect(attempt.status).toBe('IN_PROGRESS');
    // Starting again resumes the same attempt.
    expect((await agent.post(`/api/quizzes/${quiz.id}/attempts`)).body.data.attempt.id).toBe(attempt.id);

    const stored = await prisma.quizQuestion.findMany({ where: { quizId: quiz.id }, orderBy: { order: 'asc' } });
    const [first, ...rest] = stored;
    // Autosave the first (correct) answer.
    const save = await agent.put(`/api/attempts/${attempt.id}/answers`).send({ answers: [{ questionId: first.id, response: first.correctAnswer }] });
    expect(save.status).toBe(200);
    expect(save.body.data.attempt.answers[0]).toMatchObject({ response: first.correctAnswer, isCorrect: null });
    expect((await agent.get(`/api/quizzes/${quiz.id}`)).body.data.quiz.inProgressAttemptId).toBe(attempt.id);

    // Submit: remaining answers wrong/blank.
    const submit = await agent
      .post(`/api/attempts/${attempt.id}/submit`)
      .send({ answers: rest.map((q, i) => ({ questionId: q.id, response: i === 0 ? 'completely unrelated answer' : '' })) });
    expect(submit.status).toBe(200);
    const result = submit.body.data.attempt;
    expect(result.status).toBe('SUBMITTED');
    expect(result.score).toBe(first.marks);
    expect(result.maxScore).toBe(stored.reduce((s, q) => s + q.marks, 0));
    expect(result.percent).toBeCloseTo((first.marks / result.maxScore) * 100, 1);
    expect(result.questions[0]).toHaveProperty('correctAnswer');
    expect(result.questions[0]).toHaveProperty('explanation');
    expect(result.summary.correct).toBe(1);
    expect(result.answers.every((a: { feedback: string | null }) => a.feedback)).toBe(true);

    expect((await agent.post(`/api/attempts/${attempt.id}/submit`).send({ answers: [] })).status).toBe(409);
    expect((await agent.put(`/api/attempts/${attempt.id}/answers`).send({ answers: [] })).status).toBe(409);

    const history = await agent.get('/api/attempts');
    expect(history.body.data.attempts[0]).toMatchObject({ id: attempt.id, quizTitle: quiz.title });

    const dashboard = await agent.get('/api/dashboard');
    expect(dashboard.body.data.stats.quizzesTaken).toBe(1);
    expect(dashboard.body.data.recentAttempts).toHaveLength(1);
  });

  it('rejects answers for questions from another quiz', async () => {
    const { agent } = await registeredAgent();
    const doc = (await upload(agent, 'notes.txt', NOTES_TEXT)).body.data.document;
    const quiz = (await agent.post('/api/quizzes').send({ documentId: doc.id, questionCount: 3, format: 'MCQ', difficulty: 'BEGINNER' })).body.data.quiz;
    const attempt = (await agent.post(`/api/quizzes/${quiz.id}/attempts`)).body.data.attempt;
    const res = await agent.put(`/api/attempts/${attempt.id}/answers`).send({ answers: [{ questionId: 'not-a-question', response: 'x' }] });
    expect(res.status).toBe(400);
  });

  it('keeps quizzes and attempt history when the source document is deleted', async () => {
    const { agent } = await registeredAgent();
    const doc = (await upload(agent, 'notes.txt', NOTES_TEXT)).body.data.document;
    const quiz = (await agent.post('/api/quizzes').send({ documentId: doc.id, questionCount: 3, format: 'MCQ', difficulty: 'BEGINNER' })).body.data.quiz;
    expect((await agent.delete(`/api/documents/${doc.id}`)).status).toBe(200);
    const after = await agent.get(`/api/quizzes/${quiz.id}`);
    expect(after.status).toBe(200);
    expect(after.body.data.quiz.document).toBeNull();
  });
});
