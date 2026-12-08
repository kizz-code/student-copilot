import crypto from 'node:crypto';
import type { Prisma } from '@prisma/client';
import type { Response } from 'express';
import { cookieSecure, env } from '../config/env';
import { prisma } from './prisma';

export const SESSION_COOKIE = 'sc_session';

/** Session tokens are random; only an HMAC of the token is stored in the database. */
export function hashToken(token: string): string {
  return crypto.createHmac('sha256', env.SESSION_SECRET).update(token).digest('hex');
}

export async function createSession(userId: string, userAgent?: string, db: Pick<Prisma.TransactionClient, 'session'> = prisma) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + env.SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
  await db.session.create({
    data: { userId, tokenHash: hashToken(token), expiresAt, userAgent: userAgent?.slice(0, 250) },
  });
  return { token, expiresAt };
}

export function setSessionCookie(res: Response, token: string, expiresAt: Date) {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: cookieSecure,
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
  });
}

export function clearSessionCookie(res: Response) {
  res.clearCookie(SESSION_COOKIE, { httpOnly: true, secure: cookieSecure, sameSite: 'lax', path: '/' });
}

export async function purgeExpiredSessions() {
  await prisma.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
}
