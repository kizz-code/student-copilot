import type { Request, Response } from 'express';
import { z } from 'zod';
import { changePasswordSchema, loginSchema, registerSchema } from '@copilot/shared';
import { currentUserId } from '../../middleware/auth';
import { ok, parse } from '../../lib/http';
import { clearSessionCookie, SESSION_COOKIE, setSessionCookie } from '../../lib/session';
import * as auth from './auth.service';

export async function register(req: Request, res: Response) {
  const input = parse(registerSchema, req.body);
  const { user, session } = await auth.register(input, req.get('user-agent'));
  setSessionCookie(res, session.token, session.expiresAt);
  ok(res, { user }, 201);
}

export async function login(req: Request, res: Response) {
  const input = parse(loginSchema, req.body);
  const { user, session } = await auth.login(input, req.get('user-agent'));
  setSessionCookie(res, session.token, session.expiresAt);
  ok(res, { user });
}

export async function logout(req: Request, res: Response) {
  // Works even when the session already expired, so the cookie is always cleared.
  const token: unknown = req.cookies?.[SESSION_COOKIE];
  if (typeof token === 'string' && token.length <= 200) await auth.logoutByToken(token);
  clearSessionCookie(res);
  ok(res, { loggedOut: true });
}

export async function me(req: Request, res: Response) {
  ok(res, { user: await auth.getMe(currentUserId(req)) });
}

export async function changePassword(req: Request, res: Response) {
  const input = parse(changePasswordSchema, req.body);
  const session = await auth.changePassword(currentUserId(req), input, req.get('user-agent'));
  setSessionCookie(res, session.token, session.expiresAt);
  ok(res, { changed: true });
}

const deleteAccountSchema = z.object({
  password: z.string().min(1, 'Enter your password to confirm').max(128),
  confirm: z.literal('DELETE', { message: 'Type DELETE to confirm' }),
});

export async function deleteAccount(req: Request, res: Response) {
  const input = parse(deleteAccountSchema, req.body);
  await auth.deleteAccount(currentUserId(req), input.password);
  clearSessionCookie(res);
  ok(res, { deleted: true });
}
