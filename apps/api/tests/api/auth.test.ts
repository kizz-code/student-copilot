import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { prisma } from '../../src/lib/prisma';
import { app, registeredAgent, uniqueEmail } from '../helpers';

describe('registration and login', () => {
  it('registers a user, hashes the password and sets an httpOnly session cookie', async () => {
    const email = uniqueEmail();
    const res = await request(app).post('/api/auth/register').send({ name: 'Asha', email, password: 'Password123' });
    expect(res.status).toBe(201);
    expect(res.body.data.user).toMatchObject({ email, name: 'Asha', role: 'STUDENT', onboardingCompleted: false });
    const cookie = res.headers['set-cookie'][0];
    expect(cookie).toMatch(/sc_session=/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);

    const stored = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(stored.passwordHash).not.toContain('Password123');
    expect(stored.passwordHash).toMatch(/^\$2[aby]\$12\$/);
    // Only a hash of the session token is stored.
    const session = await prisma.session.findFirstOrThrow({ where: { userId: stored.id } });
    expect(cookie).not.toContain(session.tokenHash);
  });

  it('validates registration input', async () => {
    const res = await request(app).post('/api/auth/register').send({ name: 'A', email: 'not-an-email', password: 'short' });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(Object.keys(res.body.error.details)).toEqual(expect.arrayContaining(['name', 'email', 'password']));
  });

  it('rejects duplicate emails (case-insensitive)', async () => {
    const email = uniqueEmail();
    await request(app).post('/api/auth/register').send({ name: 'One', email, password: 'Password123' });
    const res = await request(app).post('/api/auth/register').send({ name: 'Two', email: email.toUpperCase(), password: 'Password123' });
    expect(res.status).toBe(409);
  });

  it('logs in with correct credentials and rejects wrong ones with a generic message', async () => {
    const { email } = await registeredAgent();
    const good = await request(app).post('/api/auth/login').send({ email, password: 'Password123' });
    expect(good.status).toBe(200);
    const bad = await request(app).post('/api/auth/login').send({ email, password: 'WrongPass999' });
    expect(bad.status).toBe(401);
    const unknown = await request(app).post('/api/auth/login').send({ email: uniqueEmail('nobody'), password: 'WrongPass999' });
    expect(unknown.status).toBe(401);
    expect(unknown.body.error.message).toBe(bad.body.error.message);
  });

  it('returns the current user and logs out (session invalidated server-side)', async () => {
    const { agent } = await registeredAgent();
    expect((await agent.get('/api/auth/me')).status).toBe(200);
    const out = await agent.post('/api/auth/logout');
    expect(out.status).toBe(200);
    expect((await agent.get('/api/auth/me')).status).toBe(401);
  });

  it('rejects expired sessions', async () => {
    const { agent, user } = await registeredAgent();
    await prisma.session.updateMany({ where: { userId: user.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const res = await agent.get('/api/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.error.message).toMatch(/expired/);
  });

  it('blocks deactivated accounts', async () => {
    const { agent, user, email } = await registeredAgent();
    await prisma.user.update({ where: { id: user.id }, data: { isActive: false } });
    expect((await agent.get('/api/auth/me')).status).toBe(403);
    expect((await request(app).post('/api/auth/login').send({ email, password: 'Password123' })).status).toBe(403);
  });

  it('changes the password after verifying the current one', async () => {
    const { agent, email } = await registeredAgent();
    const wrong = await agent.post('/api/auth/change-password').send({ currentPassword: 'nope', newPassword: 'NewPassword456' });
    expect(wrong.status).toBe(400);
    const ok = await agent.post('/api/auth/change-password').send({ currentPassword: 'Password123', newPassword: 'NewPassword456' });
    expect(ok.status).toBe(200);
    expect((await request(app).post('/api/auth/login').send({ email, password: 'NewPassword456' })).status).toBe(200);
  });

  it('deletes the account only with password confirmation', async () => {
    const { agent, user } = await registeredAgent();
    expect((await agent.delete('/api/auth/account').send({ password: 'Password123', confirm: 'nope' })).status).toBe(422);
    expect((await agent.delete('/api/auth/account').send({ password: 'Password123', confirm: 'DELETE' })).status).toBe(200);
    expect(await prisma.user.findUnique({ where: { id: user.id } })).toBeNull();
  });
});

describe('protected routes', () => {
  it.each([
    ['get', '/api/dashboard'],
    ['get', '/api/profile'],
    ['get', '/api/roadmaps'],
    ['post', '/api/roadmaps/generate'],
    ['post', '/api/projects/recommendations'],
    ['get', '/api/projects/saved'],
    ['post', '/api/documents'],
    ['get', '/api/quizzes'],
    ['get', '/api/attempts'],
    ['get', '/api/admin/overview'],
  ] as const)('%s %s requires authentication', async (method, path) => {
    const res = await request(app)[method](path);
    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ ok: false, error: { code: 'UNAUTHORIZED' } });
  });

  it('rejects tampered session cookies', async () => {
    const res = await request(app).get('/api/auth/me').set('Cookie', 'sc_session=forged-token-value-that-is-long-enough');
    expect(res.status).toBe(401);
  });

  it('blocks cross-origin state-changing requests', async () => {
    const res = await request(app).post('/api/auth/login').set('Origin', 'https://evil.example').send({ email: 'a@b.co', password: 'x' });
    expect(res.status).toBe(403);
  });

  it('returns 404 JSON for unknown endpoints and 400 for malformed JSON', async () => {
    expect((await request(app).get('/api/does-not-exist')).status).toBe(404);
    const bad = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{"email":');
    expect(bad.status).toBe(400);
    expect(bad.body.error.message).toMatch(/not valid JSON/);
  });

  it('exposes an honest system status without secrets', async () => {
    const res = await request(app).get('/api/system/status');
    expect(res.status).toBe(200);
    expect(res.body.data.ai).toMatchObject({ provider: 'mock', mode: 'mock' });
    expect(res.body.data.embeddings).toMatchObject({ mode: 'tfidf', status: 'disabled' });
    expect(JSON.stringify(res.body)).not.toMatch(/secret|api_key|password/i);
  });
});

describe('profile', () => {
  it('saves onboarding details and skills', async () => {
    const { agent } = await registeredAgent();
    const res = await agent.put('/api/profile').send({
      name: 'Ravi Kumar',
      institution: 'IET DAVV',
      yearOfStudy: 3,
      interests: ['healthcare', 'Healthcare', 'education'],
      preferredDomains: ['AI / Machine Learning'],
      skills: [
        { name: 'Python', level: 'INTERMEDIATE' },
        { name: 'SQL', level: 'BEGINNER' },
      ],
      completeOnboarding: true,
    });
    expect(res.status).toBe(200);
    expect(res.body.data.profile).toMatchObject({ name: 'Ravi Kumar', onboardingCompleted: true, interests: ['healthcare', 'education'] });
    expect(res.body.data.profile.skills).toHaveLength(2);
    expect((await agent.get('/api/auth/me')).body.data.user.onboardingCompleted).toBe(true);
  });

  it('rejects unknown domains', async () => {
    const { agent } = await registeredAgent();
    const res = await agent.put('/api/profile').send({ name: 'Ravi', interests: [], preferredDomains: ['Astrology'], skills: [] });
    expect(res.status).toBe(422);
  });
});
