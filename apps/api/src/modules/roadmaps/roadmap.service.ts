import type { Prisma } from '@prisma/client';
import {
  roadmapInputSchema,
  type RoadmapDetailDTO,
  type RoadmapInput,
  type RoadmapProgressDTO,
  type RoadmapResourceDTO,
  type RoadmapSummaryDTO,
} from '@copilot/shared';
import { badRequest, notFound } from '../../lib/errors';
import { assertClientConnected } from '../../lib/http';
import { prisma } from '../../lib/prisma';
import { visibleProjectWhere } from '../projects/project.access';
import { generateRoadmapPlan } from './roadmap.generation';

const roadmapInclude = {
  phases: { orderBy: { order: 'asc' }, include: { topics: { orderBy: { order: 'asc' } } } },
  sourceProject: { select: { id: true, title: true } },
} satisfies Prisma.RoadmapInclude;

type RoadmapWithPhases = Prisma.RoadmapGetPayload<{ include: typeof roadmapInclude }>;

export async function generateAndSave(
  userId: string,
  requested: RoadmapInput,
  replaceRoadmapId?: string,
  signal?: AbortSignal,
): Promise<RoadmapDetailDTO> {
  let input = requested;
  let sourceProjectTitle: string | undefined;
  if (input.sourceProjectId) {
    const project = await prisma.project.findFirst({ where: { id: input.sourceProjectId, ...visibleProjectWhere(userId) }, select: { title: true } });
    if (project) {
      sourceProjectTitle = project.title;
    } else if (await prisma.project.count({ where: { id: input.sourceProjectId } })) {
      throw badRequest('The selected project could not be found.');
    } else {
      // The project was deleted after an earlier roadmap copied its id; plan without it.
      input = { ...input, sourceProjectId: undefined };
    }
  }
  if (replaceRoadmapId) await getOwnedRoadmapOrThrow(userId, replaceRoadmapId);

  // Generation happens before any write, so a failed AI call never removes existing data.
  const generated = await generateRoadmapPlan(input, sourceProjectTitle);
  const { plan } = generated;
  assertClientConnected(signal);

  const created = await prisma.$transaction(async (tx) => {
    const roadmap = await tx.roadmap.create({
      data: {
        userId,
        title: plan.title,
        goal: input.goal,
        summary: plan.summary,
        currentLevel: input.currentLevel,
        pace: input.pace,
        weeklyHours: generated.weeklyHours,
        totalWeeks: generated.targetWeeks,
        inputs: input as unknown as Prisma.InputJsonValue,
        adjustments: generated.adjustments,
        aiProvider: generated.provider,
        aiModel: generated.model,
        sourceProjectId: input.sourceProjectId ?? null,
        phases: {
          create: plan.phases.map((phase, i) => ({
            order: i,
            title: phase.title,
            description: phase.description,
            durationWeeks: phase.durationWeeks,
            objectives: phase.objectives,
            milestoneTitle: phase.milestone.title,
            milestoneDescription: phase.milestone.description,
            checkpointType: phase.checkpoint.type,
            checkpointTitle: phase.checkpoint.title,
            checkpointDescription: phase.checkpoint.description,
            topics: {
              create: phase.topics.map((topic, j) => ({
                order: j,
                title: topic.title,
                description: topic.description,
                estimatedHours: topic.estimatedHours,
                subtopics: topic.subtopics,
                exercise: topic.exercise ?? null,
                resources: topic.resources.map((r) => ({ title: r.title, type: r.type, url: r.url ?? null, curated: r.curated })),
              })),
            },
          })),
        },
      },
      include: roadmapInclude,
    });
    if (replaceRoadmapId) await tx.roadmap.delete({ where: { id: replaceRoadmapId } });
    return roadmap;
  });
  return toDetailDTO(created);
}

export async function listRoadmaps(userId: string): Promise<RoadmapSummaryDTO[]> {
  const roadmaps = await prisma.roadmap.findMany({ where: { userId }, include: roadmapInclude, orderBy: { updatedAt: 'desc' } });
  return roadmaps.map(toSummaryDTO);
}

export async function getRoadmap(userId: string, id: string): Promise<RoadmapDetailDTO> {
  return toDetailDTO(await getOwnedRoadmapOrThrow(userId, id));
}

export async function renameRoadmap(userId: string, id: string, title: string) {
  await getOwnedRoadmapOrThrow(userId, id);
  await prisma.roadmap.update({ where: { id }, data: { title } });
  return getRoadmap(userId, id);
}

export async function setTopicCompleted(userId: string, roadmapId: string, topicId: string, completed: boolean) {
  const topic = await prisma.roadmapTopic.findFirst({ where: { id: topicId, phase: { roadmapId, roadmap: { userId } } }, select: { id: true } });
  if (!topic) throw notFound('Topic');
  await prisma.$transaction([
    prisma.roadmapTopic.update({ where: { id: topicId }, data: { completed, completedAt: completed ? new Date() : null } }),
    prisma.roadmap.update({ where: { id: roadmapId }, data: { updatedAt: new Date() } }),
  ]);
  return getRoadmap(userId, roadmapId);
}

export async function setMilestoneCompleted(userId: string, roadmapId: string, phaseId: string, completed: boolean) {
  const phase = await prisma.roadmapPhase.findFirst({ where: { id: phaseId, roadmapId, roadmap: { userId } }, select: { id: true } });
  if (!phase) throw notFound('Milestone');
  await prisma.$transaction([
    prisma.roadmapPhase.update({ where: { id: phaseId }, data: { milestoneCompleted: completed, milestoneCompletedAt: completed ? new Date() : null } }),
    prisma.roadmap.update({ where: { id: roadmapId }, data: { updatedAt: new Date() } }),
  ]);
  return getRoadmap(userId, roadmapId);
}

export async function deleteRoadmap(userId: string, id: string) {
  await getOwnedRoadmapOrThrow(userId, id);
  await prisma.roadmap.delete({ where: { id } });
}

async function getOwnedRoadmapOrThrow(userId: string, id: string) {
  const roadmap = await prisma.roadmap.findFirst({ where: { id, userId }, include: roadmapInclude });
  if (!roadmap) throw notFound('Roadmap');
  return roadmap;
}

export function computeProgress(phases: RoadmapWithPhases['phases']): RoadmapProgressDTO {
  const topics = phases.flatMap((p) => p.topics);
  const topicsCompleted = topics.filter((t) => t.completed).length;
  const milestonesCompleted = phases.filter((p) => p.milestoneCompleted).length;
  const hoursTotal = topics.reduce((s, t) => s + t.estimatedHours, 0);
  const hoursCompleted = topics.filter((t) => t.completed).reduce((s, t) => s + t.estimatedHours, 0);
  // Overall progress counts every topic and every milestone as one unit of work.
  const units = topics.length + phases.length;
  const done = topicsCompleted + milestonesCompleted;
  return {
    topicsTotal: topics.length,
    topicsCompleted,
    milestonesTotal: phases.length,
    milestonesCompleted,
    hoursTotal: Math.round(hoursTotal * 10) / 10,
    hoursCompleted: Math.round(hoursCompleted * 10) / 10,
    percent: units ? Math.round((done / units) * 100) : 0,
  };
}

export function toSummaryDTO(r: RoadmapWithPhases): RoadmapSummaryDTO {
  return {
    id: r.id,
    title: r.title,
    goal: r.goal,
    summary: r.summary,
    totalWeeks: r.totalWeeks,
    weeklyHours: r.weeklyHours,
    currentLevel: r.currentLevel,
    pace: r.pace,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    progress: computeProgress(r.phases),
    sourceProject: r.sourceProject,
    aiModel: r.aiProvider === 'mock' ? 'mock (development mode)' : r.aiModel,
  };
}

function toDetailDTO(r: RoadmapWithPhases): RoadmapDetailDTO {
  const inputs = roadmapInputSchema.safeParse(r.inputs);
  return {
    ...toSummaryDTO(r),
    inputs: inputs.success ? inputs.data : (r.inputs as unknown as RoadmapInput),
    adjustments: r.adjustments,
    phases: r.phases.map((p) => ({
      id: p.id,
      order: p.order,
      title: p.title,
      description: p.description,
      durationWeeks: p.durationWeeks,
      objectives: p.objectives,
      milestoneTitle: p.milestoneTitle,
      milestoneDescription: p.milestoneDescription,
      milestoneCompleted: p.milestoneCompleted,
      checkpointType: p.checkpointType,
      checkpointTitle: p.checkpointTitle,
      checkpointDescription: p.checkpointDescription,
      topics: p.topics.map((t) => ({
        id: t.id,
        order: t.order,
        title: t.title,
        description: t.description,
        estimatedHours: t.estimatedHours,
        subtopics: (Array.isArray(t.subtopics) ? t.subtopics : []) as string[],
        exercise: t.exercise,
        resources: (Array.isArray(t.resources) ? t.resources : []) as unknown as RoadmapResourceDTO[],
        completed: t.completed,
        completedAt: t.completedAt?.toISOString() ?? null,
      })),
    })),
  };
}
