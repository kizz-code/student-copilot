import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { errorHandler, notFoundHandler } from './middleware/error-handler';
import { originCheck } from './middleware/security';
import { adminRouter } from './modules/admin/admin.routes';
import { authRouter } from './modules/auth/auth.routes';
import { dashboardRouter } from './modules/dashboard/dashboard.routes';
import { profileRouter } from './modules/profile/profile.routes';
import { projectRouter } from './modules/projects/project.routes';
import { attemptRouter, documentRouter, quizRouter } from './modules/quizzes/quiz.routes';
import { roadmapRouter } from './modules/roadmaps/roadmap.routes';
import { systemRouter } from './modules/system/system.routes';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  if (env.TRUST_PROXY) app.set('trust proxy', 1);

  app.use(helmet());
  app.use(
    cors({
      origin: env.WEB_ORIGIN.split(',').map((o) => o.trim()),
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '200kb' }));
  app.use(cookieParser());
  app.use(originCheck);

  const api = express.Router();
  api.use('/system', systemRouter);
  api.use('/auth', authRouter);
  api.use('/profile', profileRouter);
  api.use('/dashboard', dashboardRouter);
  api.use('/roadmaps', roadmapRouter);
  api.use('/projects', projectRouter);
  api.use('/documents', documentRouter);
  api.use('/quizzes', quizRouter);
  api.use('/attempts', attemptRouter);
  api.use('/admin', adminRouter);
  app.use('/api', api);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
