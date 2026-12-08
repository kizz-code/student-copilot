import type { Request, Response } from 'express';
import { z } from 'zod';
import { milestoneProgressSchema, roadmapInputSchema, topicProgressSchema } from '@copilot/shared';
import { clientSignal, ok, parse } from '../../lib/http';
import { currentUserId } from '../../middleware/auth';
import * as roadmaps from './roadmap.service';

const replaceSchema = z.object({ replaceRoadmapId: z.string().min(1).max(64).optional() });
const renameSchema = z.object({ title: z.string().trim().min(3, 'Title must be at least 3 characters').max(160) });

export async function generate(req: Request, res: Response) {
  const input = parse(roadmapInputSchema, req.body);
  const { replaceRoadmapId } = parse(replaceSchema, req.body);
  const signal = clientSignal(req, res);
  const roadmap = await roadmaps.generateAndSave(currentUserId(req), input, replaceRoadmapId, signal);
  ok(res, { roadmap }, 201);
}

export async function list(req: Request, res: Response) {
  ok(res, { roadmaps: await roadmaps.listRoadmaps(currentUserId(req)) });
}

export async function get(req: Request, res: Response) {
  ok(res, { roadmap: await roadmaps.getRoadmap(currentUserId(req), String(req.params.id)) });
}

export async function rename(req: Request, res: Response) {
  const { title } = parse(renameSchema, req.body);
  ok(res, { roadmap: await roadmaps.renameRoadmap(currentUserId(req), String(req.params.id), title) });
}

export async function updateTopic(req: Request, res: Response) {
  const { completed } = parse(topicProgressSchema, req.body);
  ok(res, { roadmap: await roadmaps.setTopicCompleted(currentUserId(req), String(req.params.id), String(req.params.topicId), completed) });
}

export async function updateMilestone(req: Request, res: Response) {
  const { completed } = parse(milestoneProgressSchema, req.body);
  ok(res, {
    roadmap: await roadmaps.setMilestoneCompleted(currentUserId(req), String(req.params.id), String(req.params.phaseId), completed),
  });
}

export async function remove(req: Request, res: Response) {
  await roadmaps.deleteRoadmap(currentUserId(req), String(req.params.id));
  ok(res, { deleted: true });
}
