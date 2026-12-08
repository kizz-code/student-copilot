import type { NextFunction, Request, Response } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { env, isTest } from '../config/env';
import { forbidden } from '../lib/errors';

const allowedOrigins = new Set(
  env.WEB_ORIGIN.split(',')
    .map((o) => o.trim())
    .filter(Boolean),
);

/**
 * CSRF defence in depth (on top of SameSite=Lax cookies): state-changing requests that
 * carry an Origin header must come from the configured web origin.
 */
export function originCheck(req: Request, _res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (!origin) return next();
  const forwardedHost = env.TRUST_PROXY ? req.get('x-forwarded-host') : undefined;
  const host = forwardedHost ?? req.get('host');
  const sameHost = host ? origin.replace(/^https?:\/\//, '') === host : false;
  if (allowedOrigins.has(origin) || sameHost) return next();
  next(forbidden('Cross-origin request blocked.'));
}

const limiterMessage = (message: string) => ({ ok: false, error: { code: 'RATE_LIMITED', message, retryable: true } });

/** Per-user key when signed in, otherwise per-IP. */
const userOrIpKey = (req: Request) => req.auth?.userId ?? ipKeyGenerator(req.ip ?? '0.0.0.0');

/**
 * Behind the Next.js proxy every request shares one IP, and the proxy passes client-sent
 * X-Forwarded-For through unchanged, so the IP alone is neither per-client nor trustworthy.
 * Signed-in routes use the user; sign-in and register use IP plus the email being tried.
 */
const authKey = (req: Request) => {
  if (req.auth?.userId) return `user:${req.auth.userId}`;
  const ip = ipKeyGenerator(req.ip ?? '0.0.0.0');
  const email: unknown = req.body?.email;
  return typeof email === 'string' && email.trim() ? `${ip}|${email.trim().toLowerCase().slice(0, 254)}` : ip;
};

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.RATE_LIMIT_AUTH_PER_15MIN,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: authKey,
  skip: () => isTest,
  message: limiterMessage('Too many sign-in attempts. Wait a few minutes before trying again.'),
});

export const aiLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: env.RATE_LIMIT_AI_PER_HOUR,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: userOrIpKey,
  skip: () => isTest,
  message: limiterMessage('You have reached the hourly limit for AI generations. It resets within the hour.'),
});

// Per IP. Generous because behind the web proxy every client can share one address.
export const statusLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req: Request) => ipKeyGenerator(req.ip ?? '0.0.0.0'),
  skip: () => isTest,
  message: limiterMessage('Too many status requests from this address.'),
});

export const uploadLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: env.RATE_LIMIT_UPLOAD_PER_HOUR,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: userOrIpKey,
  skip: () => isTest,
  message: limiterMessage('You have reached the hourly upload limit. It resets within the hour.'),
});
