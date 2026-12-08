import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import { aiLimiter } from '../../middleware/security';
import * as controller from './roadmap.controller';

export const roadmapRouter = Router();
roadmapRouter.use(requireAuth);

roadmapRouter.post('/generate', aiLimiter, controller.generate);
roadmapRouter.get('/', controller.list);
roadmapRouter.get('/:id', controller.get);
roadmapRouter.patch('/:id', controller.rename);
roadmapRouter.patch('/:id/topics/:topicId', controller.updateTopic);
roadmapRouter.patch('/:id/phases/:phaseId/milestone', controller.updateMilestone);
roadmapRouter.delete('/:id', controller.remove);
