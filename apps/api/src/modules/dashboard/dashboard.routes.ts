import { Router, type Request, type Response } from 'express';
import type { DashboardDTO } from '@copilot/shared';
import { ok } from '../../lib/http';
import { prisma } from '../../lib/prisma';
import { currentUserId, requireAuth } from '../../middleware/auth';
import { listSaved } from '../projects/project.service';
import { attemptHistory } from '../quizzes/quiz.service';
import { listRoadmaps } from '../roadmaps/roadmap.service';

const WEEKS = 8;

function weekStart(d: Date) {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = (x.getUTCDay() + 6) % 7; // Monday = 0
  x.setUTCDate(x.getUTCDate() - day);
  return x.toISOString().slice(0, 10);
}

export async function buildDashboard(userId: string): Promise<DashboardDTO> {
  const since = new Date(Date.now() - WEEKS * 7 * 24 * 60 * 60 * 1000);
  const [user, roadmaps, saved, attempts, completedTopics] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true } }),
    listRoadmaps(userId),
    listSaved(userId),
    attemptHistory(userId),
    prisma.roadmapTopic.findMany({
      where: { completed: true, completedAt: { gte: since }, phase: { roadmap: { userId } } },
      select: { completedAt: true },
    }),
  ]);

  const topicsCompleted = roadmaps.reduce((s, r) => s + r.progress.topicsCompleted, 0);
  const activeRoadmap = roadmaps.find((r) => r.progress.percent < 100) ?? roadmaps[0] ?? null;

  const weeks: DashboardDTO['weeklyActivity'] = [];
  for (let i = WEEKS - 1; i >= 0; i--) {
    weeks.push({ week: weekStart(new Date(Date.now() - i * 7 * 24 * 60 * 60 * 1000)), topicsCompleted: 0, quizzesTaken: 0 });
  }
  const index = new Map(weeks.map((w, i) => [w.week, i]));
  for (const t of completedTopics) {
    const i = index.get(weekStart(t.completedAt!));
    if (i !== undefined) weeks[i].topicsCompleted++;
  }
  for (const a of attempts) {
    const i = index.get(weekStart(new Date(a.submittedAt)));
    if (i !== undefined) weeks[i].quizzesTaken++;
  }

  return {
    user: { name: user.name },
    stats: {
      roadmaps: roadmaps.length,
      averageRoadmapProgress: roadmaps.length ? Math.round(roadmaps.reduce((s, r) => s + r.progress.percent, 0) / roadmaps.length) : null,
      topicsCompleted,
      savedProjects: saved.length,
      quizzesTaken: attempts.length,
      averageQuizScore: attempts.length ? Math.round((attempts.reduce((s, a) => s + a.percent, 0) / attempts.length) * 10) / 10 : null,
    },
    activeRoadmap,
    roadmaps: roadmaps.slice(0, 4),
    savedProjects: saved.slice(0, 4),
    recentAttempts: attempts.slice(0, 5),
    scoreTrend: attempts
      .slice(0, 12)
      .reverse()
      .map((a) => ({ date: a.submittedAt, percent: a.percent, quizTitle: a.quizTitle })),
    weeklyActivity: weeks,
  };
}

export const dashboardRouter = Router();
dashboardRouter.get('/', requireAuth, async (req: Request, res: Response) => {
  ok(res, await buildDashboard(currentUserId(req)));
});
