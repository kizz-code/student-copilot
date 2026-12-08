import type { NextFunction, Request, Response } from 'express';
import { forbidden, unauthorized } from '../lib/errors';
import { prisma } from '../lib/prisma';
import { clearSessionCookie, hashToken, SESSION_COOKIE } from '../lib/session';

const TOUCH_INTERVAL_MS = 60 * 60 * 1000;

// Identity comes from the server-side session record, never from user ids in the body or query.
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token: unknown = req.cookies?.[SESSION_COOKIE];
  if (typeof token !== 'string' || token.length < 20 || token.length > 200) {
    return next(unauthorized());
  }
  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: { select: { id: true, role: true, isActive: true, name: true, email: true } } },
  });
  if (!session || session.expiresAt < new Date()) {
    if (session) await prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
    clearSessionCookie(res);
    return next(unauthorized('Your session has expired. Sign in again to continue.'));
  }
  if (!session.user.isActive) {
    clearSessionCookie(res);
    return next(forbidden('This account has been deactivated. Contact an administrator.'));
  }
  if (Date.now() - session.lastSeenAt.getTime() > TOUCH_INTERVAL_MS) {
    await prisma.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date() } }).catch(() => undefined);
  }
  req.auth = {
    userId: session.user.id,
    sessionId: session.id,
    role: session.user.role,
    name: session.user.name,
    email: session.user.email,
  };
  next();
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  if (req.auth?.role !== 'ADMIN') return next(forbidden('Administrator access is required.'));
  next();
}

/** Helper for controllers: the authenticated user's id (requireAuth must run first). */
export function currentUserId(req: Request): string {
  if (!req.auth) throw unauthorized();
  return req.auth.userId;
}
