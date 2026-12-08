import type { Request, Response } from 'express';
import { z } from 'zod';
import { quizConfigSchema, saveAnswersSchema } from '@copilot/shared';
import { badRequest } from '../../lib/errors';
import { clientSignal, ok, parse } from '../../lib/http';
import { currentUserId } from '../../middleware/auth';
import * as documents from './document.service';
import * as quizzes from './quiz.service';

// Documents

export async function uploadDocument(req: Request, res: Response) {
  const file = req.file;
  if (!file) throw badRequest('Choose a PDF, DOCX or TXT file to upload (form field "file").');
  // Multer decodes the original filename as latin1; restore UTF-8 names.
  const fileName = Buffer.from(file.originalname, 'latin1').toString('utf8');
  const document = await documents.createDocument(currentUserId(req), fileName, file.buffer);
  ok(res, { document }, 201);
}

export async function listDocuments(req: Request, res: Response) {
  ok(res, { documents: await documents.listDocuments(currentUserId(req)) });
}

export async function getDocument(req: Request, res: Response) {
  const doc = await documents.getOwnedDocument(currentUserId(req), String(req.params.id));
  ok(res, { document: documents.toDocumentDTO(doc, 0) });
}

export async function deleteDocument(req: Request, res: Response) {
  await documents.deleteDocument(currentUserId(req), String(req.params.id));
  ok(res, { deleted: true });
}

// Quizzes

export async function generateQuiz(req: Request, res: Response) {
  const config = parse(quizConfigSchema, req.body);
  const signal = clientSignal(req, res);
  ok(res, { quiz: await quizzes.createQuiz(currentUserId(req), config, signal) }, 201);
}

export async function listQuizzes(req: Request, res: Response) {
  ok(res, { quizzes: await quizzes.listQuizzes(currentUserId(req)) });
}

export async function getQuiz(req: Request, res: Response) {
  ok(res, { quiz: await quizzes.getQuiz(currentUserId(req), String(req.params.id)) });
}

export async function deleteQuiz(req: Request, res: Response) {
  await quizzes.deleteQuiz(currentUserId(req), String(req.params.id));
  ok(res, { deleted: true });
}

export async function startAttempt(req: Request, res: Response) {
  ok(res, { attempt: await quizzes.startAttempt(currentUserId(req), String(req.params.id)) }, 201);
}

// Attempts

export async function getAttempt(req: Request, res: Response) {
  ok(res, { attempt: await quizzes.getAttempt(currentUserId(req), String(req.params.id)) });
}

export async function saveAnswers(req: Request, res: Response) {
  const input = parse(saveAnswersSchema, req.body);
  ok(res, { attempt: await quizzes.saveAnswers(currentUserId(req), String(req.params.id), input) });
}

export async function submitAttempt(req: Request, res: Response) {
  const input = parse(saveAnswersSchema, req.body ?? { answers: [] });
  ok(res, { attempt: await quizzes.submitAttempt(currentUserId(req), String(req.params.id), input) });
}

const historyQuery = z.object({ quizId: z.string().max(64).optional() });

export async function history(req: Request, res: Response) {
  const { quizId } = parse(historyQuery, req.query);
  ok(res, { attempts: await quizzes.attemptHistory(currentUserId(req), quizId) });
}
