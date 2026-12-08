/**
 * LIVE tests against the configured AI provider (costs real API credits).
 * They never run in the default `npm test`; they are skipped when AI_PROVIDER is mock/empty
 * or no API key is set.
 */
import { describe, expect, it } from 'vitest';
import { recommendationInputSchema, roadmapInputSchema, aiRoadmapSchema } from '@copilot/shared';

const provider = process.env.AI_PROVIDER;
const hasKey = provider === 'anthropic' ? Boolean(process.env.ANTHROPIC_API_KEY) : provider === 'openai' ? Boolean(process.env.OPENAI_API_KEY) : false;

describe.skipIf(!hasKey)(`live AI provider (${provider ?? 'none'})`, () => {
  it('generates a schema-valid roadmap that fits the time budget', async () => {
    const { generateRoadmapPlan, roadmapIssues } = await import('../../src/modules/roadmaps/roadmap.generation');
    const input = roadmapInputSchema.parse({
      goal: 'Learn SQL for data analysis',
      currentLevel: 'BEGINNER',
      existingSkills: ['Excel'],
      studyHours: 6,
      studyHoursUnit: 'PER_WEEK',
      targetDuration: 4,
      targetDurationUnit: 'WEEKS',
      pace: 'STEADY',
      priorityTopics: ['JOINs'],
    });
    const started = Date.now();
    const result = await generateRoadmapPlan(input);
    console.log(`roadmap generated in ${((Date.now() - started) / 1000).toFixed(1)}s by ${result.provider}/${result.model}; adjustments:`, result.adjustments);
    expect(aiRoadmapSchema.safeParse(result.plan).success).toBe(true);
    expect(roadmapIssues(result.plan, 4, 6)).toEqual([]);
  });

  it('generates relevant project ideas', async () => {
    const { generateMore } = await import('../../src/modules/projects/recommendation.service');
    const { prisma } = await import('../../src/lib/prisma');
    const user = await prisma.user.create({ data: { email: `live-${Date.now()}@example.com`, name: 'Live Test', passwordHash: 'x' } });
    try {
      const prefs = recommendationInputSchema.parse({
        skills: [{ name: 'Python', level: 'INTERMEDIATE' }],
        interests: ['healthcare'],
        preferredDomains: ['AI / Machine Learning'],
        learningObjectives: 'Apply machine learning to a real healthcare problem',
        availableWeeks: 8,
      });
      const out = await generateMore(user.id, prefs, [], 3);
      console.log('accepted:', out.generated.map((g) => `${g.project.title} (${g.score})`), 'rejected:', out.rejected);
      expect(out.generated.length).toBeGreaterThan(0);
    } finally {
      await prisma.user.delete({ where: { id: user.id } });
    }
  });
});
