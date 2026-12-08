import type { SavedProjectDTO } from '@copilot/shared';
import { notFound } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { toProjectDTO, visibleProjectWhere } from './project.access';

export async function getProject(userId: string, id: string) {
  const project = await prisma.project.findFirst({ where: { id, ...visibleProjectWhere(userId) } });
  if (!project) throw notFound('Project');
  const saved = await prisma.savedProject.findUnique({ where: { userId_projectId: { userId, projectId: id } } });
  return { project: toProjectDTO(project), saved: Boolean(saved), aiRationale: project.aiRationale };
}

export async function listSaved(userId: string): Promise<SavedProjectDTO[]> {
  const rows = await prisma.savedProject.findMany({ where: { userId }, include: { project: true }, orderBy: { createdAt: 'desc' } });
  return rows.map((r) => ({ id: r.id, note: r.note, savedAt: r.createdAt.toISOString(), project: toProjectDTO(r.project) }));
}

export async function saveProject(userId: string, projectId: string, note?: string) {
  const project = await prisma.project.findFirst({ where: { id: projectId, ...visibleProjectWhere(userId) } });
  if (!project) throw notFound('Project');
  await prisma.$transaction([
    prisma.savedProject.upsert({
      where: { userId_projectId: { userId, projectId } },
      update: { note: note ?? undefined },
      create: { userId, projectId, note: note ?? null },
    }),
    // Saving an AI idea "accepts" it so it is kept and can be retrieved in future recommendations.
    ...(project.source === 'AI_GENERATED' && project.ownerId === userId && !project.accepted
      ? [prisma.project.update({ where: { id: projectId }, data: { accepted: true } })]
      : []),
  ]);
  return listSaved(userId);
}

export async function unsaveProject(userId: string, projectId: string) {
  const row = await prisma.savedProject.findUnique({ where: { userId_projectId: { userId, projectId } } });
  if (!row) throw notFound('Saved project');
  await prisma.savedProject.delete({ where: { id: row.id } });
  return listSaved(userId);
}

export async function browseCatalog(userId: string, filters: { domain?: string; difficulty?: 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED'; q?: string }) {
  const projects = await prisma.project.findMany({
    where: {
      AND: [
        { OR: [{ source: 'CURATED', ownerId: null }, { ownerId: userId, accepted: true }] },
        filters.domain ? { domain: filters.domain } : {},
        filters.difficulty ? { difficulty: filters.difficulty } : {},
        filters.q
          ? { OR: [{ title: { contains: filters.q, mode: 'insensitive' } }, { description: { contains: filters.q, mode: 'insensitive' } }] }
          : {},
      ],
    },
    orderBy: [{ domain: 'asc' }, { title: 'asc' }],
    take: 200,
  });
  return projects.map(toProjectDTO);
}
