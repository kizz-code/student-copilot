import { afterEach, describe, expect, it } from 'vitest';
import { setAiProviderForTests } from '../../src/ai';
import { AiError } from '../../src/lib/errors';
import { prisma } from '../../src/lib/prisma';
import { registeredAgent, ScriptedProvider } from '../helpers';

const input = {
  goal: 'Become job-ready in full-stack web development',
  learningArea: 'Web Development',
  currentLevel: 'BEGINNER',
  existingSkills: ['HTML', 'CSS'],
  studyHours: 2,
  studyHoursUnit: 'PER_DAY',
  studyDaysPerWeek: 5,
  targetDuration: 8,
  targetDurationUnit: 'WEEKS',
  pace: 'STEADY',
  priorityTopics: ['React', 'REST APIs'],
};

afterEach(() => setAiProviderForTests(null));

describe('roadmap generation', () => {
  it('validates input and does NOT call the AI service on invalid input (REQ-5)', async () => {
    const ai = new ScriptedProvider();
    setAiProviderForTests(ai);
    const { agent } = await registeredAgent();
    const res = await agent.post('/api/roadmaps/generate').send({ ...input, goal: '', studyHours: -1 });
    expect(res.status).toBe(422);
    expect(res.body.error.details).toHaveProperty('goal');
    expect(ai.calls).toHaveLength(0);
  });

  it('generates, validates and persists a roadmap tailored to the inputs', async () => {
    const ai = new ScriptedProvider();
    setAiProviderForTests(ai);
    const { agent } = await registeredAgent();
    const res = await agent.post('/api/roadmaps/generate').send(input);
    expect(res.status).toBe(201);
    const roadmap = res.body.data.roadmap;
    expect(roadmap.weeklyHours).toBe(10);
    expect(roadmap.totalWeeks).toBe(8);
    expect(roadmap.phases.length).toBeGreaterThanOrEqual(2);
    const weeks = roadmap.phases.reduce((s: number, p: { durationWeeks: number }) => s + p.durationWeeks, 0);
    expect(Math.abs(weeks - 8) / 8).toBeLessThanOrEqual(0.15);
    expect(roadmap.progress).toMatchObject({ percent: 0, topicsCompleted: 0 });
    // The prompt carried the student's real constraints.
    expect(ai.calls[0].prompt).toMatch(/10 hours per week/);
    expect(ai.calls[0].prompt).toMatch(/Target completion: 8 weeks/);
    expect(ai.calls[0].prompt).toMatch(/React, REST APIs/);

    const list = await agent.get('/api/roadmaps');
    expect(list.body.data.roadmaps.map((r: { id: string }) => r.id)).toContain(roadmap.id);
  });

  it('tracks topic and milestone completion and overall progress (REQ-4)', async () => {
    const { agent } = await registeredAgent();
    const roadmap = (await agent.post('/api/roadmaps/generate').send(input)).body.data.roadmap;
    const phase = roadmap.phases[0];
    const topic = phase.topics[0];
    const units = roadmap.progress.topicsTotal + roadmap.progress.milestonesTotal;

    const t = await agent.patch(`/api/roadmaps/${roadmap.id}/topics/${topic.id}`).send({ completed: true });
    expect(t.status).toBe(200);
    expect(t.body.data.roadmap.progress.topicsCompleted).toBe(1);
    expect(t.body.data.roadmap.progress.percent).toBe(Math.round((1 / units) * 100));

    const m = await agent.patch(`/api/roadmaps/${roadmap.id}/phases/${phase.id}/milestone`).send({ completed: true });
    expect(m.body.data.roadmap.progress.milestonesCompleted).toBe(1);

    const undo = await agent.patch(`/api/roadmaps/${roadmap.id}/topics/${topic.id}`).send({ completed: false });
    expect(undo.body.data.roadmap.progress.topicsCompleted).toBe(0);
    expect((await agent.patch(`/api/roadmaps/${roadmap.id}/topics/${topic.id}`).send({ completed: 'yes' })).status).toBe(422);
  });

  it('shows an error with retry information and saves nothing when the AI service fails (REQ-6)', async () => {
    setAiProviderForTests(new ScriptedProvider().enqueue(new AiError('AI_UNAVAILABLE', 'The AI service is temporarily unavailable. Please retry.', 503)));
    const { agent, user } = await registeredAgent();
    const res = await agent.post('/api/roadmaps/generate').send(input);
    expect(res.status).toBe(503);
    expect(res.body.error).toMatchObject({ code: 'AI_UNAVAILABLE', retryable: true });
    expect(await prisma.roadmap.count({ where: { userId: user.id } })).toBe(0);
  });

  it('retries once on malformed AI output, then reports invalid output instead of showing fake results', async () => {
    const ai = new ScriptedProvider().enqueue('{"title":"x"}', 'still not a roadmap');
    setAiProviderForTests(ai);
    const { agent } = await registeredAgent();
    const res = await agent.post('/api/roadmaps/generate').send(input);
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe('AI_INVALID_OUTPUT');
    expect(ai.calls).toHaveLength(2);
  });

  it('replaces an existing roadmap only after the new one is generated, and deletes with ownership checks', async () => {
    const { agent } = await registeredAgent();
    const first = (await agent.post('/api/roadmaps/generate').send(input)).body.data.roadmap;
    const second = await agent.post('/api/roadmaps/generate').send({ ...input, replaceRoadmapId: first.id });
    expect(second.status).toBe(201);
    expect((await agent.get(`/api/roadmaps/${first.id}`)).status).toBe(404);
    expect((await agent.delete(`/api/roadmaps/${second.body.data.roadmap.id}`)).status).toBe(200);
    expect((await agent.get('/api/roadmaps')).body.data.roadmaps).toHaveLength(0);
  });

  it('reports a clear 503 when no AI provider is configured', async () => {
    setAiProviderForTests(null);
    const { agent } = await registeredAgent();
    // With AI_PROVIDER=mock in tests the provider exists; simulate "unconfigured" with a provider that throws the same error.
    setAiProviderForTests(new ScriptedProvider().enqueue(new AiError('AI_NOT_CONFIGURED', 'AI generation is not configured on this server.', 503)));
    const res = await agent.post('/api/roadmaps/generate').send(input);
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('AI_NOT_CONFIGURED');
  });
});
