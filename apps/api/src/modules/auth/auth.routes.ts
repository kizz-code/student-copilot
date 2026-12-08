import { Router } from 'express';
import { requireAuth } from '../../middleware/auth';
import { authLimiter } from '../../middleware/security';
import * as controller from './auth.controller';

export const authRouter = Router();

authRouter.post('/register', authLimiter, controller.register);
authRouter.post('/login', authLimiter, controller.login);
authRouter.post('/logout', controller.logout);
authRouter.get('/me', requireAuth, controller.me);
authRouter.post('/change-password', requireAuth, authLimiter, controller.changePassword);
authRouter.delete('/account', requireAuth, authLimiter, controller.deleteAccount);
