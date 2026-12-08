import { describe, expect, it } from 'vitest';
import { prisma } from '../../src/lib/prisma';
import { NOTES_TEXT, registeredAgent } from '../helpers';

const roadmapInput = {
  goal: 'Learn data analysis with Python',
  currentLevel: 'BEGINNER',
  existingSkills: ['Excel'],
  studyHours: 6,
  studyHoursUnit: 'PER_WEEK',
  targetDuration: 6,
  targetDurationUnit: 'WEEKS',
  pace: 'RELAXED',
  priorityTopics: [],
};

describe('user data isolation (SRS 5.3 / 5.5)', () => {
  it("prevents one student from reading or modifying another student's data", async () => {
    const alice = await registeredAgent('Alice');
    const bob = await registeredAgent('Bob');

    // Alice creates data in every module.
    const roadmap = (await alice.agent.post('/api/roadmaps/generate').send(roadmapInput)).body.data.roadmap;
    const doc = (await alice.agent.post('/api/documents').attach('file', Buffer.from(NOTES_TEXT), 'notes.txt')).body.data.document;
    const quiz = (await alice.agent.post('/api/quizzes').send({ documentId: doc.id, questionCount: 3, format: 'MCQ', difficulty: 'BEGINNER' })).body.data.quiz;
    const attempt = (await alice.agent.post(`/api/quizzes/${quiz.id}/attempts`)).body.data.attempt;
    const project = await prisma.project.findFirstOrThrow({ where: { source: 'CURATED' } });
    await alice.agent.post(`/api/projects/${project.id}/save`).send({});

    // Bob cannot see any of it...
    expect((await bob.agent.get(`/api/roadmaps/${roadmap.id}`)).status).toBe(404);
    expect((await bob.agent.get(`/api/documents/${doc.id}`)).status).toBe(404);
    expect((await bob.agent.get(`/api/quizzes/${quiz.id}`)).status).toBe(404);
    expect((await bob.agent.get(`/api/attempts/${attempt.id}`)).status).toBe(404);
    expect((await bob.agent.get('/api/roadmaps')).body.data.roadmaps).toHaveLength(0);
    expect((await bob.agent.get('/api/documents')).body.data.documents).toHaveLength(0);
    expect((await bob.agent.get('/api/quizzes')).body.data.quizzes).toHaveLength(0);
    expect((await bob.agent.get('/api/projects/saved')).body.data.saved).toHaveLength(0);

    // ...nor change or delete it.
    const topicId = roadmap.phases[0].topics[0].id;
    expect((await bob.agent.patch(`/api/roadmaps/${roadmap.id}/topics/${topicId}`).send({ completed: true })).status).toBe(404);
    expect((await bob.agent.delete(`/api/roadmaps/${roadmap.id}`)).status).toBe(404);
    expect((await bob.agent.delete(`/api/documents/${doc.id}`)).status).toBe(404);
    expect((await bob.agent.post('/api/quizzes').send({ documentId: doc.id, questionCount: 3, format: 'MCQ', difficulty: 'BEGINNER' })).status).toBe(404);
    expect((await bob.agent.post(`/api/quizzes/${quiz.id}/attempts`)).status).toBe(404);
    expect((await bob.agent.post(`/api/attempts/${attempt.id}/submit`).send({ answers: [] })).status).toBe(404);
    expect((await bob.agent.delete(`/api/quizzes/${quiz.id}`)).status).toBe(404);

    // A user id in the body is ignored - identity comes only from the session.
    const spoof = await bob.agent.post('/api/roadmaps/generate').send({ ...roadmapInput, userId: alice.user.id });
    expect(spoof.status).toBe(201);
    expect(await prisma.roadmap.count({ where: { userId: alice.user.id } })).toBe(1);

    // Alice's data is intact.
    expect((await alice.agent.get(`/api/roadmaps/${roadmap.id}`)).body.data.roadmap.progress.topicsCompleted).toBe(0);
  });

  it("hides one student's AI-generated ideas from other students", async () => {
    const alice = await registeredAgent('Alice');
    const bob = await registeredAgent('Bob');
    const private_ = await prisma.project.create({
      data: {
        slug: `private-idea-${Date.now()}`,
        title: 'Alice Private Idea',
        description: 'Generated for Alice only.',
        domain: 'Web Development',
        difficulty: 'BEGINNER',
        requiredSkills: ['HTML'],
        estimatedWeeks: 2,
        learningOutcomes: ['x'],
        techStack: ['HTML'],
        prerequisites: [],
        extensions: [],
        projectType: 'Web App',
        source: 'AI_GENERATED',
        ownerId: alice.user.id,
        accepted: true,
      },
    });
    expect((await alice.agent.get(`/api/projects/${private_.id}`)).status).toBe(200);
    expect((await bob.agent.get(`/api/projects/${private_.id}`)).status).toBe(404);
    expect((await bob.agent.post(`/api/projects/${private_.id}/save`).send({})).status).toBe(404);
  });

  it('restricts admin endpoints to administrators', async () => {
    const student = await registeredAgent();
    expect((await student.agent.get('/api/admin/overview')).status).toBe(403);

    const admin = await registeredAgent('Admin');
    await prisma.user.update({ where: { id: admin.user.id }, data: { role: 'ADMIN' } });
    const overview = await admin.agent.get('/api/admin/overview');
    expect(overview.status).toBe(200);
    expect(overview.body.data.counts.users).toBeGreaterThan(1);
    expect(JSON.stringify(overview.body)).not.toMatch(/passwordHash/);

    // Deactivating a student ends their sessions.
    expect((await admin.agent.patch(`/api/admin/users/${student.user.id}`).send({ isActive: false })).status).toBe(200);
    expect((await student.agent.get('/api/auth/me')).status).toBe(401);
    expect((await admin.agent.patch(`/api/admin/users/${admin.user.id}`).send({ isActive: false })).status).toBe(403);
  });
});
