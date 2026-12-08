import { describe, expect, it } from 'vitest';
import { aiRoadmapSchema, roadmapInputSchema, targetWeeksOf, weeklyHoursOf } from '@copilot/shared';
import { generateStructured, extractJson } from '../../src/ai/structured';
import { normaliseRoadmap, roadmapIssues } from '../../src/modules/roadmaps/roadmap.generation';
import { ScriptedProvider } from '../helpers';

const phase = (weeks: number, hours: number, title = 'Phase') => ({
  title,
  description: 'A phase description long enough.',
  durationWeeks: weeks,
  objectives: ['Understand the basics'],
  milestone: { title: 'Milestone', description: 'Finish the topics.' },
  checkpoint: { type: 'revision', title: 'Revision', description: 'Review your notes.' },
  topics: [{ title: `${title} topic`, description: 'Learn something useful here.', estimatedHours: hours, exercise: null, resources: [] }],
});

const validPlan = { title: 'Plan', summary: 'A summary of the plan.', totalWeeks: 4, phases: [phase(2, 10, 'Alpha'), phase(2, 10, 'Beta')] };

describe('roadmap input validation (REQ-1, REQ-5)', () => {
  it('rejects empty or invalid inputs with field messages', () => {
    const r = roadmapInputSchema.safeParse({ goal: '', currentLevel: 'EXPERT', studyHours: 0, studyHoursUnit: 'PER_WEEK', targetDuration: 0, targetDurationUnit: 'WEEKS', pace: 'STEADY', existingSkills: [] });
    expect(r.success).toBe(false);
    const paths = r.error!.issues.map((i) => i.path.join('.'));
    expect(paths).toEqual(expect.arrayContaining(['goal', 'currentLevel', 'studyHours', 'targetDuration']));
  });

  it('derives weekly hours and target weeks', () => {
    const input = roadmapInputSchema.parse({
      goal: 'Learn React', currentLevel: 'BEGINNER', existingSkills: ['HTML'], studyHours: 2, studyHoursUnit: 'PER_DAY',
      studyDaysPerWeek: 5, targetDuration: 3, targetDurationUnit: 'MONTHS', pace: 'STEADY',
    });
    expect(weeklyHoursOf(input)).toBe(10);
    expect(targetWeeksOf(input)).toBe(13);
  });

  it('rejects durations longer than two years', () => {
    expect(roadmapInputSchema.safeParse({ goal: 'Learn Go', currentLevel: 'BEGINNER', existingSkills: [], studyHours: 5, studyHoursUnit: 'PER_WEEK', targetDuration: 30, targetDurationUnit: 'MONTHS', pace: 'STEADY' }).success).toBe(false);
  });
});

describe('roadmap AI output schema', () => {
  it('accepts a valid plan and normalises enum casing', () => {
    const parsed = aiRoadmapSchema.parse(validPlan);
    expect(parsed.phases[0].checkpoint.type).toBe('REVISION');
  });

  it('rejects plans with fewer than two phases or missing topics', () => {
    expect(aiRoadmapSchema.safeParse({ ...validPlan, phases: [phase(4, 10)] }).success).toBe(false);
    expect(aiRoadmapSchema.safeParse({ ...validPlan, phases: [{ ...phase(2, 10), topics: [] }, phase(2, 10)] }).success).toBe(false);
  });

  it('drops resource URLs that are not https instead of failing', () => {
    const plan: { phases: { topics: { resources: unknown[] }[] }[] } = JSON.parse(JSON.stringify(validPlan));
    plan.phases[0].topics[0].resources = [{ title: 'Docs', type: 'documentation', url: 'http://insecure.example.com' }];
    const parsed = aiRoadmapSchema.parse(plan);
    expect(parsed.phases[0].topics[0].resources[0]).toMatchObject({ type: 'DOCUMENTATION', url: null });
  });
});

describe('time-budget checks and deterministic normalisation', () => {
  it('flags plans that do not fit the duration or the available hours', () => {
    const plan = aiRoadmapSchema.parse({ ...validPlan, phases: [phase(5, 40, 'Alpha'), phase(5, 40, 'Beta')] });
    const issues = roadmapIssues(plan, 4, 5);
    expect(issues.join(' ')).toMatch(/add up to 10 weeks/);
    expect(issues.join(' ')).toMatch(/only has about 20 hours/);
  });

  it('rescales durations and hours and records each adjustment', () => {
    const plan = aiRoadmapSchema.parse({ ...validPlan, phases: [phase(5, 40, 'Alpha'), phase(5, 40, 'Beta')] });
    const { plan: fixed, adjustments } = normaliseRoadmap(plan, 4, 5);
    expect(fixed.phases.reduce((s, p) => s + p.durationWeeks, 0)).toBe(4);
    expect(fixed.phases.reduce((s, p) => s + p.topics.reduce((t, x) => t + x.estimatedHours, 0), 0)).toBeLessThanOrEqual(20);
    expect(adjustments).toHaveLength(2);
    expect(fixed.totalWeeks).toBe(4);
  });
});

describe('structured generation with controlled retry', () => {
  it('extracts JSON from fenced or chatty responses', () => {
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('Here you go: {"a":2} hope that helps')).toEqual({ a: 2 });
  });

  it('retries once with validation feedback and then succeeds', async () => {
    const ai = new ScriptedProvider().enqueue('not json at all', JSON.stringify(validPlan));
    const result = await generateStructured(ai, { task: 'roadmap', system: 's', prompt: 'p' }, aiRoadmapSchema, undefined, 1);
    expect(result.attempts).toBe(2);
    expect(ai.calls).toHaveLength(2);
    expect(ai.calls[1].prompt).toMatch(/could not be accepted/);
  });

  it('raises AI_INVALID_OUTPUT when output stays invalid after retries', async () => {
    const ai = new ScriptedProvider().enqueue('{"title": 1}', '{"title": 2}');
    await expect(generateStructured(ai, { task: 'roadmap', system: 's', prompt: 'p' }, aiRoadmapSchema, undefined, 1)).rejects.toMatchObject({
      code: 'AI_INVALID_OUTPUT',
    });
  });

  it('returns the last valid value with remaining soft issues', async () => {
    const ai = new ScriptedProvider().enqueue(JSON.stringify(validPlan), JSON.stringify(validPlan));
    const result = await generateStructured(ai, { task: 'roadmap', system: 's', prompt: 'p' }, aiRoadmapSchema, () => ['too long'], 1);
    expect(result.remainingIssues).toEqual(['too long']);
  });
});
