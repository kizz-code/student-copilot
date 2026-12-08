import { Router } from 'express';
import multer from 'multer';
import { env } from '../../config/env';
import { requireAuth } from '../../middleware/auth';
import { aiLimiter, uploadLimiter } from '../../middleware/security';
import * as controller from './quiz.controller';

// Files are kept in memory only for the duration of the request - never written to disk.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.UPLOAD_MAX_MB * 1024 * 1024, files: 1, fields: 5 },
});

export const documentRouter = Router();
documentRouter.use(requireAuth);
documentRouter.post('/', uploadLimiter, upload.single('file'), controller.uploadDocument);
documentRouter.get('/', controller.listDocuments);
documentRouter.get('/:id', controller.getDocument);
documentRouter.delete('/:id', controller.deleteDocument);

export const quizRouter = Router();
quizRouter.use(requireAuth);
quizRouter.post('/', aiLimiter, controller.generateQuiz);
quizRouter.get('/', controller.listQuizzes);
quizRouter.get('/:id', controller.getQuiz);
quizRouter.delete('/:id', controller.deleteQuiz);
quizRouter.post('/:id/attempts', controller.startAttempt);

export const attemptRouter = Router();
attemptRouter.use(requireAuth);
attemptRouter.get('/', controller.history);
attemptRouter.get('/:id', controller.getAttempt);
attemptRouter.put('/:id/answers', controller.saveAnswers);
attemptRouter.post('/:id/submit', controller.submitAttempt);
