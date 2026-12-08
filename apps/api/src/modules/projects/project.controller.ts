import type { Request, Response } from 'express';
import { z } from 'zod';
import { DIFFICULTIES, PROJECT_DOMAINS, generateMoreSchema, recommendationRequestSchema, saveProjectSchema } from '@copilot/shared';
import { ok, parse } from '../../lib/http';
import { currentUserId } from '../../middleware/auth';
import * as projects from './project.service';
import * as recommender from './recommendation.service';

const catalogQuery = z.object({
  domain: z.enum(PROJECT_DOMAINS).optional(),
  difficulty: z.enum(DIFFICULTIES).optional(),
  q: z.string().trim().max(100).optional(),
});

export async function recommend(req: Request, res: Response) {
  const request = parse(recommendationRequestSchema, req.body);
  ok(res, await recommender.recommend(currentUserId(req), request));
}

export async function generateMore(req: Request, res: Response) {
  const input = parse(generateMoreSchema, req.body);
  ok(res, await recommender.generateMore(currentUserId(req), input.preferences, input.excludeTitles, input.count, input.filters));
}

export async function catalog(req: Request, res: Response) {
  const filters = parse(catalogQuery, req.query);
  ok(res, { projects: await projects.browseCatalog(currentUserId(req), filters) });
}

export async function get(req: Request, res: Response) {
  ok(res, await projects.getProject(currentUserId(req), String(req.params.id)));
}

export async function listSaved(req: Request, res: Response) {
  ok(res, { saved: await projects.listSaved(currentUserId(req)) });
}

export async function save(req: Request, res: Response) {
  const { note } = parse(saveProjectSchema, req.body ?? {});
  ok(res, { saved: await projects.saveProject(currentUserId(req), String(req.params.id), note) });
}

export async function unsave(req: Request, res: Response) {
  ok(res, { saved: await projects.unsaveProject(currentUserId(req), String(req.params.id)) });
}
