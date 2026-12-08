import { Router, type Request, type Response } from 'express';
import { adminProjectSchema, adminUserUpdateSchema, type AdminOverviewDTO } from '@copilot/shared';
import { forbidden, notFound } from '../../lib/errors';
import { ok, parse } from '../../lib/http';
import { prisma } from '../../lib/prisma';
import { currentUserId, requireAdmin, requireAuth } from '../../middleware/auth';
import { slugify, toProjectDTO } from '../projects/project.access';

export const adminRouter = Router();
adminRouter.use(requireAuth, requireAdmin);

adminRouter.get('/overview', async (_req: Request, res: Response) => {
  const [users, activeUsers, roadmaps, quizzes, attempts, curatedProjects, aiProjects, userRows] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { isActive: true } }),
    prisma.roadmap.count(),
    prisma.quiz.count(),
    prisma.quizAttempt.count({ where: { status: 'SUBMITTED' } }),
    prisma.project.count({ where: { source: 'CURATED' } }),
    prisma.project.count({ where: { source: 'AI_GENERATED', accepted: true } }),
    prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
      take: 500,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        createdAt: true,
        lastLoginAt: true,
        _count: { select: { roadmaps: true, quizzes: true } },
      },
    }),
  ]);
  const data: AdminOverviewDTO = {
    counts: { users, activeUsers, roadmaps, quizzes, attempts, curatedProjects, aiProjects },
    users: userRows.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      isActive: u.isActive,
      createdAt: u.createdAt.toISOString(),
      lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
      roadmaps: u._count.roadmaps,
      quizzes: u._count.quizzes,
    })),
  };
  ok(res, data);
});

adminRouter.patch('/users/:id', async (req: Request, res: Response) => {
  const { isActive } = parse(adminUserUpdateSchema, req.body);
  const id = String(req.params.id);
  if (id === currentUserId(req)) throw forbidden('You cannot deactivate your own account.');
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) throw notFound('User');
  await prisma.$transaction([
    prisma.user.update({ where: { id }, data: { isActive } }),
    ...(isActive ? [] : [prisma.session.deleteMany({ where: { userId: id } })]),
  ]);
  ok(res, { id, isActive });
});

adminRouter.delete('/users/:id', async (req: Request, res: Response) => {
  const id = String(req.params.id);
  if (id === currentUserId(req)) throw forbidden('You cannot delete your own account from the admin panel.');
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) throw notFound('User');
  await prisma.user.delete({ where: { id } });
  ok(res, { deleted: true });
});

adminRouter.get('/projects', async (_req: Request, res: Response) => {
  const projects = await prisma.project.findMany({ where: { source: 'CURATED' }, orderBy: [{ domain: 'asc' }, { title: 'asc' }] });
  ok(res, { projects: projects.map(toProjectDTO) });
});

adminRouter.post('/projects', async (req: Request, res: Response) => {
  const input = parse(adminProjectSchema, req.body);
  const project = await prisma.project.create({
    data: { ...input, slug: `${slugify(input.title)}-${Date.now().toString(36)}`, source: 'CURATED', ownerId: null, accepted: true },
  });
  ok(res, { project: toProjectDTO(project) }, 201);
});

adminRouter.delete('/projects/:id', async (req: Request, res: Response) => {
  const id = String(req.params.id);
  const project = await prisma.project.findFirst({ where: { id, source: 'CURATED' } });
  if (!project) throw notFound('Project');
  await prisma.project.delete({ where: { id } });
  ok(res, { deleted: true });
});
