import { Prisma } from '@prisma/client';
import type {
  AttemptAnswerDTO,
  AttemptDTO,
  AttemptHistoryItemDTO,
  AttemptResultDTO,
  QuizConfigInput,
  QuizDetailDTO,
  QuizSummaryDTO,
  SaveAnswersInput,
} from '@copilot/shared';
import { AppError, conflict, notFound } from '../../lib/errors';
import { assertClientConnected } from '../../lib/http';
import { prisma } from '../../lib/prisma';
import { getOwnedDocument } from './document.service';
import { applyJudgement, gradeMcq, gradeShortHeuristic, llmJudge, summarise, type GradedAnswer } from './grading';
import { generateQuizQuestions } from './quiz.generation';

const quizSummaryInclude = {
  document: { select: { id: true, fileName: true } },
  questions: { select: { marks: true } },
  attempts: { where: { status: 'SUBMITTED' }, select: { percent: true, submittedAt: true }, orderBy: { submittedAt: 'desc' } },
} satisfies Prisma.QuizInclude;

type QuizWithSummary = Prisma.QuizGetPayload<{ include: typeof quizSummaryInclude }>;

function toQuizSummary(q: QuizWithSummary): QuizSummaryDTO {
  const percents = q.attempts.map((a) => a.percent ?? 0);
  return {
    id: q.id,
    title: q.title,
    difficulty: q.difficulty,
    format: q.format,
    questionCount: q.questions.length,
    totalMarks: q.questions.reduce((s, x) => s + x.marks, 0),
    createdAt: q.createdAt.toISOString(),
    document: q.document,
    attempts: q.attempts.length,
    bestPercent: percents.length ? Math.max(...percents) : null,
    lastPercent: percents.length ? percents[0] : null,
    keyConcepts: q.keyConcepts,
    generationNotes: q.aiProvider === 'mock' ? [...q.generationNotes, 'Generated in development mock mode (not by an AI model).'] : q.generationNotes,
  };
}

export async function createQuiz(userId: string, config: QuizConfigInput, signal?: AbortSignal): Promise<QuizDetailDTO> {
  const doc = await getOwnedDocument(userId, config.documentId);
  const generated = await generateQuizQuestions(doc.text, doc.keyConcepts, config);
  assertClientConnected(signal);
  const quiz = await prisma.quiz.create({
    data: {
      userId,
      documentId: doc.id,
      title: config.title ?? `Quiz: ${doc.fileName.replace(/\.[^.]+$/, '')}`,
      format: config.format,
      difficulty: config.difficulty,
      requestedCount: config.questionCount,
      keyConcepts: generated.keyConcepts,
      generationNotes: generated.notes,
      aiProvider: generated.provider,
      aiModel: generated.model,
      questions: {
        create: generated.questions.map((q, i) => ({
          order: i,
          type: q.type,
          question: q.question,
          options: q.options ?? [],
          correctAnswer: q.correctAnswer,
          explanation: q.explanation,
          sourceExcerpt: q.sourceExcerpt,
          marks: q.marks,
        })),
      },
    },
  });
  return getQuiz(userId, quiz.id);
}

export async function listQuizzes(userId: string): Promise<QuizSummaryDTO[]> {
  const quizzes = await prisma.quiz.findMany({ where: { userId }, include: quizSummaryInclude, orderBy: { createdAt: 'desc' } });
  return quizzes.map(toQuizSummary);
}

/** Quiz for taking: correct answers, explanations and excerpts are not included. */
export async function getQuiz(userId: string, id: string): Promise<QuizDetailDTO> {
  const quiz = await prisma.quiz.findFirst({
    where: { id, userId },
    include: { ...quizSummaryInclude, questions: { orderBy: { order: 'asc' } } },
  });
  if (!quiz) throw notFound('Quiz');
  const inProgress = await prisma.quizAttempt.findFirst({
    where: { quizId: id, userId, status: 'IN_PROGRESS' },
    orderBy: { startedAt: 'asc' },
    select: { id: true },
  });
  return {
    ...toQuizSummary(quiz),
    questions: quiz.questions.map((q) => ({
      id: q.id,
      order: q.order,
      type: q.type,
      question: q.question,
      options: q.type === 'MCQ' ? q.options : null,
      marks: q.marks,
    })),
    inProgressAttemptId: inProgress?.id ?? null,
  };
}

export async function deleteQuiz(userId: string, id: string) {
  const quiz = await prisma.quiz.findFirst({ where: { id, userId }, select: { id: true } });
  if (!quiz) throw notFound('Quiz');
  await prisma.quiz.delete({ where: { id } });
}

// Attempts

export async function startAttempt(userId: string, quizId: string): Promise<AttemptDTO> {
  const quiz = await prisma.quiz.findFirst({ where: { id: quizId, userId }, include: { questions: { select: { marks: true } } } });
  if (!quiz) throw notFound('Quiz');
  const attemptId = await findOrCreateAttempt(userId, quizId, quiz.questions.reduce((s, q) => s + q.marks, 0));
  return getAttempt(userId, attemptId) as Promise<AttemptDTO>;
}

// Serializable so two concurrent starts cannot both create an attempt; the loser retries and resumes.
async function findOrCreateAttempt(userId: string, quizId: string, maxScore: number): Promise<string> {
  for (let tries = 0; ; tries++) {
    try {
      return await prisma.$transaction(
        async (tx) => {
          const existing = await tx.quizAttempt.findFirst({
            where: { quizId, userId, status: 'IN_PROGRESS' },
            orderBy: { startedAt: 'asc' },
            select: { id: true },
          });
          if (existing) return existing.id;
          const created = await tx.quizAttempt.create({ data: { quizId, userId, maxScore }, select: { id: true } });
          return created.id;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (err) {
      if (tries < 3 && err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2034') continue;
      throw err;
    }
  }
}

async function getOwnedAttempt(userId: string, attemptId: string) {
  const attempt = await prisma.quizAttempt.findFirst({ where: { id: attemptId, userId }, include: { answers: true } });
  if (!attempt) throw notFound('Attempt');
  return attempt;
}

export async function saveAnswers(userId: string, attemptId: string, input: SaveAnswersInput): Promise<AttemptDTO> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  if (attempt.status !== 'IN_PROGRESS') throw conflict('This attempt has already been submitted.');
  await upsertResponses(attempt.id, attempt.quizId, input);
  return getAttempt(userId, attemptId) as Promise<AttemptDTO>;
}

async function upsertResponses(attemptId: string, quizId: string, input: SaveAnswersInput) {
  if (!input.answers.length) return;
  const questionIds = new Set(
    (await prisma.quizQuestion.findMany({ where: { quizId }, select: { id: true } })).map((q) => q.id),
  );
  const unknown = input.answers.find((a) => !questionIds.has(a.questionId));
  if (unknown) throw new AppError(400, 'BAD_REQUEST', 'An answer refers to a question that is not part of this quiz.');
  await prisma.$transaction(async (tx) => {
    // Re-checks the status and locks the attempt row, so a save cannot land after a submit commits.
    const open = await tx.quizAttempt.updateMany({ where: { id: attemptId, status: 'IN_PROGRESS' }, data: { updatedAt: new Date() } });
    if (open.count === 0) throw conflict('This attempt has already been submitted.');
    for (const a of input.answers) {
      await tx.quizAnswer.upsert({
        where: { attemptId_questionId: { attemptId, questionId: a.questionId } },
        update: { response: a.response },
        create: { attemptId, questionId: a.questionId, response: a.response },
      });
    }
  });
}

export async function submitAttempt(userId: string, attemptId: string, input: SaveAnswersInput): Promise<AttemptResultDTO> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  if (attempt.status !== 'IN_PROGRESS') throw conflict('This attempt has already been submitted.');
  await upsertResponses(attempt.id, attempt.quizId, input);

  const questions = await prisma.quizQuestion.findMany({ where: { quizId: attempt.quizId }, orderBy: { order: 'asc' } });
  const responses = new Map(
    (await prisma.quizAnswer.findMany({ where: { attemptId } })).map((a) => [a.questionId, a.response] as const),
  );

  const graded = new Map<string, GradedAnswer>();
  for (const q of questions) {
    const response = responses.get(q.id) ?? '';
    graded.set(q.id, q.type === 'MCQ' ? gradeMcq(q, response) : await gradeShortHeuristic(q, response));
  }
  // LLM re-check only for answers the heuristic marked as uncertain.
  const uncertain = questions.filter((q) => graded.get(q.id)?.evaluation.uncertain);
  const judgements = await llmJudge(
    uncertain.map((q) => ({ id: q.id, question: q.question, modelAnswer: q.correctAnswer, sourceExcerpt: q.sourceExcerpt, response: responses.get(q.id) ?? '' })),
  );
  for (const q of uncertain) {
    const j = judgements.get(q.id);
    if (j) graded.set(q.id, applyJudgement(q, graded.get(q.id)!, j));
  }

  const totals = summarise([...graded.values()], attempt.maxScore);
  // Conditional update guards against duplicate submissions racing each other.
  const result = await prisma.$transaction(async (tx) => {
    const updated = await tx.quizAttempt.updateMany({
      where: { id: attemptId, status: 'IN_PROGRESS' },
      data: { status: 'SUBMITTED', submittedAt: new Date(), score: totals.score, percent: totals.percent },
    });
    if (updated.count === 0) throw conflict('This attempt has already been submitted.');
    for (const q of questions) {
      const g = graded.get(q.id)!;
      await tx.quizAnswer.upsert({
        where: { attemptId_questionId: { attemptId, questionId: q.id } },
        // Store the graded text, in case an autosave changed the row while grading ran.
        update: { response: responses.get(q.id) ?? '', isCorrect: g.isCorrect, marksAwarded: g.marksAwarded, feedback: g.feedback, evaluation: g.evaluation },
        create: {
          attemptId,
          questionId: q.id,
          response: responses.get(q.id) ?? '',
          isCorrect: g.isCorrect,
          marksAwarded: g.marksAwarded,
          feedback: g.feedback,
          evaluation: g.evaluation,
        },
      });
    }
    return true;
  });
  if (!result) throw conflict('This attempt has already been submitted.');
  return getAttempt(userId, attemptId) as Promise<AttemptResultDTO>;
}

/** In-progress attempts return only the student's responses; submitted ones include answers and feedback. */
export async function getAttempt(userId: string, attemptId: string): Promise<AttemptDTO | AttemptResultDTO> {
  const attempt = await getOwnedAttempt(userId, attemptId);
  const answers: AttemptAnswerDTO[] = attempt.answers.map((a) => ({
    questionId: a.questionId,
    response: a.response,
    isCorrect: attempt.status === 'SUBMITTED' ? a.isCorrect : null,
    marksAwarded: attempt.status === 'SUBMITTED' ? a.marksAwarded : 0,
    feedback: attempt.status === 'SUBMITTED' ? a.feedback : null,
    evaluation: attempt.status === 'SUBMITTED' ? (a.evaluation as AttemptAnswerDTO['evaluation']) : null,
  }));
  const base: AttemptDTO = {
    id: attempt.id,
    quizId: attempt.quizId,
    status: attempt.status,
    startedAt: attempt.startedAt.toISOString(),
    submittedAt: attempt.submittedAt?.toISOString() ?? null,
    score: attempt.score,
    maxScore: attempt.maxScore,
    percent: attempt.percent,
    answers,
  };
  if (attempt.status !== 'SUBMITTED') return base;

  const quiz = await prisma.quiz.findFirstOrThrow({
    where: { id: attempt.quizId, userId },
    include: { ...quizSummaryInclude, questions: { orderBy: { order: 'asc' } } },
  });
  const byQuestion = new Map(answers.map((a) => [a.questionId, a]));
  const summary = { correct: 0, partial: 0, incorrect: 0, unanswered: 0, byType: {} as Record<string, { correct: number; total: number }> };
  for (const q of quiz.questions) {
    const a = byQuestion.get(q.id);
    const verdict = a?.evaluation?.verdict ?? 'unanswered';
    summary[verdict]++;
    const t = (summary.byType[q.type] ??= { correct: 0, total: 0 });
    t.total++;
    if (verdict === 'correct') t.correct++;
  }
  return {
    ...base,
    quiz: toQuizSummary(quiz),
    questions: quiz.questions.map((q) => ({
      id: q.id,
      order: q.order,
      type: q.type,
      question: q.question,
      options: q.type === 'MCQ' ? q.options : null,
      marks: q.marks,
      correctAnswer: q.correctAnswer,
      explanation: q.explanation,
      sourceExcerpt: q.sourceExcerpt,
    })),
    summary,
  };
}

export async function attemptHistory(userId: string, quizId?: string): Promise<AttemptHistoryItemDTO[]> {
  const attempts = await prisma.quizAttempt.findMany({
    where: { userId, status: 'SUBMITTED', ...(quizId ? { quizId } : {}) },
    include: { quiz: { select: { title: true, document: { select: { fileName: true } } } } },
    orderBy: { submittedAt: 'desc' },
    take: 200,
  });
  return attempts.map((a) => ({
    id: a.id,
    quizId: a.quizId,
    quizTitle: a.quiz.title,
    documentName: a.quiz.document?.fileName ?? null,
    submittedAt: a.submittedAt!.toISOString(),
    score: a.score ?? 0,
    maxScore: a.maxScore,
    percent: a.percent ?? 0,
  }));
}
