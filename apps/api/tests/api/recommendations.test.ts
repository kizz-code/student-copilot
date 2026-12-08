import { afterEach, describe, expect, it } from 'vitest';
import { setAiProviderForTests } from '../../src/ai';
import { AiError } from '../../src/lib/errors';
import { prisma } from '../../src/lib/prisma';
import { registeredAgent, ScriptedProvider } from '../helpers';

const preferences = {
  skills: [
    { name: 'React', level: 'INTERMEDIATE' },
    { name: 'Node.js', level: 'INTERMEDIATE' },
    { name: 'SQL', level: 'INTERMEDIATE' },
    { name: 'JavaScript', level: 'ADVANCED' },
  ],
  interests: ['education', 'collaboration'],
  preferredDomains: ['Web Development'],
  difficulty: 'INTERMEDIATE',
  learningObjectives: 'Build full-stack web applications with real-time features and role-based access',
  availableWeeks: 10,
  projectType: 'Web App',
};

const idea = (title: string, extra: Record<string, unknown> = {}) => ({
  title,
  description: 'A web platform where students collaborate on study notes in real time with role-based access for teachers.',
  domain: 'Web Development',
  difficulty: 'INTERMEDIATE',
  requiredSkills: ['React', 'Node.js', 'SQL'],
  estimatedWeeks: 8,
  learningOutcomes: ['Real-time sync', 'Role-based access control'],
  techStack: ['Next.js', 'Express', 'PostgreSQL'],
  prerequisites: ['JavaScript'],
  extensions: ['Mobile app'],
  projectType: 'Web App',
  whyItFits: 'Uses your React and Node.js skills and matches your interest in education.',
  ...extra,
});

afterEach(() => setAiProviderForTests(null));

describe('content-based recommendations', () => {
  it('returns a ranked list with scores, explanations and skill gaps (REQ-8)', async () => {
    const { agent } = await registeredAgent();
    const res = await agent.post('/api/projects/recommendations').send({ preferences });
    expect(res.status).toBe(200);
    const { recommendations, meta } = res.body.data;
    expect(recommendations.length).toBeGreaterThan(0);
    const scores = recommendations.map((r: { score: number }) => r.score);
    expect([...scores].sort((a, b) => b - a)).toEqual(scores);
    for (const r of recommendations) {
      expect(r.score).toBeGreaterThanOrEqual(meta.threshold);
      expect(r.reasons.length).toBeGreaterThan(0);
      expect(r.origin).toBe('database');
      expect(r.project.source).toBe('CURATED');
      expect(Array.isArray(r.skillGaps)).toBe(true);
    }
    expect(recommendations[0].project.domain).toBe('Web Development');
    expect(meta.similarityMode).toBe('tfidf');
    expect(meta.candidatesConsidered).toBeGreaterThan(40);
  });

  it('applies domain and difficulty filters (REQ-9)', async () => {
    const { agent } = await registeredAgent();
    const res = await agent
      .post('/api/projects/recommendations')
      .send({ preferences: { ...preferences, difficulty: 'ANY' }, filters: { domain: 'Cybersecurity', difficulty: 'INTERMEDIATE' } });
    expect(res.status).toBe(200);
    for (const r of [...res.body.data.recommendations, ...res.body.data.generated]) {
      expect(r.project.domain).toBe('Cybersecurity');
      expect(r.project.difficulty).toBe('INTERMEDIATE');
    }
  });

  it('validates preferences before ranking', async () => {
    const { agent } = await registeredAgent();
    const res = await agent.post('/api/projects/recommendations').send({ preferences: { ...preferences, skills: [], availableWeeks: 0 } });
    expect(res.status).toBe(422);
    expect(Object.keys(res.body.error.details)).toEqual(expect.arrayContaining(['preferences.skills', 'preferences.availableWeeks']));
  });

  it('remembers the last preferences on the profile', async () => {
    const { agent } = await registeredAgent();
    await agent.post('/api/projects/recommendations').send({ preferences });
    const profile = (await agent.get('/api/profile')).body.data.profile;
    expect(profile.lastRecommendationPreferences.learningObjectives).toBe(preferences.learningObjectives);
  });
});

describe('hybrid LLM fallback', () => {
  it('generates AI ideas when the database has too few relevant matches and labels them', async () => {
    const ai = new ScriptedProvider().enqueue(
      JSON.stringify({ ideas: [idea('Collaborative Study Notes Platform'), idea('Peer Code Review Classroom Tool')] }),
    );
    setAiProviderForTests(ai);
    const { agent, user } = await registeredAgent();
    // Blockchain + advanced has very few curated matches for this web-focused profile.
    const res = await agent
      .post('/api/projects/recommendations')
      .send({ preferences: { ...preferences, preferredDomains: ['Blockchain'] }, filters: { domain: 'Web Development', difficulty: 'INTERMEDIATE' } });
    expect(res.status).toBe(200);
    const { meta, generated } = res.body.data;
    expect(meta.relevantCount).toBeLessThan(meta.minResults);
    expect(meta.aiFallbackTriggered).toBe(true);
    expect(ai.calls).toHaveLength(1);
    expect(generated.length).toBeGreaterThan(0);
    for (const g of generated) {
      expect(g.origin).toBe('ai');
      expect(g.project.source).toBe('AI_GENERATED');
    }
    // Stored as unaccepted, owner-scoped ideas.
    const stored = await prisma.project.findMany({ where: { ownerId: user.id } });
    expect(stored.every((p) => p.accepted === false && p.source === 'AI_GENERATED')).toBe(true);
  });

  it('rejects malformed, duplicate and out-of-filter ideas', async () => {
    const ai = new ScriptedProvider().enqueue(
      JSON.stringify({
        ideas: [
          idea('Online Examination System with Proctoring Logs'), // duplicates a curated title
          idea('Too Short', { description: 'short' }), // malformed
          idea('Mobile Flashcards Trainer', { domain: 'Mobile Development' }), // outside filter
          idea('Collaborative Lab Notebook Platform'),
          idea('Collaborative Lab Notebook Platform'), // duplicate within batch
        ],
      }),
    );
    setAiProviderForTests(ai);
    const { agent } = await registeredAgent();
    const res = await agent
      .post('/api/projects/generate-more')
      .send({ preferences, count: 5, excludeTitles: [], filters: { domain: 'Web Development' } });
    expect(res.status).toBe(200);
    const titles = res.body.data.generated.map((g: { project: { title: string } }) => g.project.title);
    expect(titles).toEqual(['Collaborative Lab Notebook Platform']);
    const reasons = res.body.data.rejected.map((r: { reason: string }) => r.reason).join(' | ');
    expect(reasons).toMatch(/Duplicate of "Online Examination System with Proctoring Logs"/);
    expect(reasons).toMatch(/Incomplete or malformed/);
    expect(reasons).toMatch(/Outside the selected domain/);
    expect(reasons).toMatch(/Duplicate of "Collaborative Lab Notebook Platform"/);
  });

  it('keeps database recommendations when the AI fallback fails', async () => {
    setAiProviderForTests(new ScriptedProvider().enqueue(new AiError('AI_UNAVAILABLE', 'The AI service is temporarily unavailable. Please retry.', 503)));
    const { agent } = await registeredAgent();
    const res = await agent
      .post('/api/projects/recommendations')
      .send({ preferences, filters: { domain: 'Web Development' } });
    expect(res.status).toBe(200);
    const { meta, recommendations, generated } = res.body.data;
    if (meta.aiFallbackTriggered) {
      expect(meta.aiFallbackError).toMatch(/temporarily unavailable/);
      expect(generated).toEqual([]);
    }
    expect(recommendations.length).toBeGreaterThan(0);
  });

  it('returns a retryable error from "Generate More Ideas" when the AI fails', async () => {
    setAiProviderForTests(new ScriptedProvider().enqueue(new AiError('AI_RATE_LIMITED', 'busy', 503)));
    const { agent } = await registeredAgent();
    const res = await agent.post('/api/projects/generate-more').send({ preferences });
    expect(res.status).toBe(503);
    expect(res.body.error.retryable).toBe(true);
  });
});

describe('shortlist (REQ-10)', () => {
  it('saves and removes curated projects', async () => {
    const { agent } = await registeredAgent();
    const project = await prisma.project.findFirstOrThrow({ where: { source: 'CURATED' } });
    const saved = await agent.post(`/api/projects/${project.id}/save`).send({ note: 'Pitch to my guide' });
    expect(saved.status).toBe(200);
    expect(saved.body.data.saved[0]).toMatchObject({ note: 'Pitch to my guide', project: { id: project.id } });
    // Saving twice is idempotent.
    expect((await agent.post(`/api/projects/${project.id}/save`).send({})).body.data.saved).toHaveLength(1);
    const removed = await agent.delete(`/api/projects/${project.id}/save`);
    expect(removed.body.data.saved).toHaveLength(0);
    expect((await agent.delete(`/api/projects/${project.id}/save`)).status).toBe(404);
  });

  it('accepts an AI idea when it is saved so it is kept and can be ranked later', async () => {
    setAiProviderForTests(new ScriptedProvider().enqueue(JSON.stringify({ ideas: [idea('Collaborative Debate Practice Platform')] })));
    const { agent } = await registeredAgent();
    const gen = await agent.post('/api/projects/generate-more').send({ preferences, count: 1 });
    const id = gen.body.data.generated[0].project.id;
    await agent.post(`/api/projects/${id}/save`).send({});
    expect((await prisma.project.findUniqueOrThrow({ where: { id } })).accepted).toBe(true);
    const catalog = await agent.get('/api/projects/catalog').query({ domain: 'Web Development' });
    expect(catalog.body.data.projects.map((p: { id: string }) => p.id)).toContain(id);
  });
});
