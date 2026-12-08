import { Router, type Request, type Response } from 'express';
import { profileUpdateSchema } from '@copilot/shared';
import { ok, parse } from '../../lib/http';
import { currentUserId, requireAuth } from '../../middleware/auth';
import * as profile from './profile.service';

async function getProfile(req: Request, res: Response) {
  ok(res, { profile: await profile.getProfile(currentUserId(req)) });
}

async function updateProfile(req: Request, res: Response) {
  const input = parse(profileUpdateSchema, req.body);
  ok(res, { profile: await profile.updateProfile(currentUserId(req), input) });
}

export const profileRouter = Router();
profileRouter.use(requireAuth);
profileRouter.get('/', getProfile);
profileRouter.put('/', updateProfile);
