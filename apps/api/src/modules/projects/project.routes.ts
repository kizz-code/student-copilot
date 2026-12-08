import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import { aiLimiter } from '../../middleware/security';
import * as controller from './project.controller';

export const projectRouter = Router();
projectRouter.use(requireAuth);

projectRouter.post('/recommendations', aiLimiter, controller.recommend);
projectRouter.post('/generate-more', aiLimiter, controller.generateMore);
projectRouter.get('/catalog', controller.catalog);
projectRouter.get('/saved', controller.listSaved);
projectRouter.get('/:id', controller.get);
projectRouter.post('/:id/save', controller.save);
projectRouter.delete('/:id/save', controller.unsave);
