import type { Request, Response } from 'express';
import type { ZodType } from 'zod';
import { AppError, validationError } from './errors';

export function ok<T>(res: Response, data: T, status = 200) {
  return res.status(status).json({ ok: true, data });
}

/** Aborts when the client goes away before the response is sent, e.g. the web proxy timed out. */
export function clientSignal(_req: Request, res: Response): AbortSignal {
  const controller = new AbortController();
  res.on('close', () => {
    if (!res.writableFinished) controller.abort();
  });
  return controller.signal;
}

export function assertClientConnected(signal?: AbortSignal) {
  if (signal?.aborted) throw new AppError(499, 'CLIENT_CLOSED_REQUEST', 'The request was cancelled before it finished, so nothing was saved.');
}

/** Parse untrusted input with a zod schema and turn failures into a 422 with per-field messages. */
export function parse<T>(schema: ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const details: Record<string, string[]> = {};
  for (const issue of result.error.issues) {
    const key = issue.path.length ? issue.path.join('.') : '_';
    (details[key] ??= []).push(issue.message);
  }
  const first = result.error.issues[0];
  throw validationError(first ? first.message : 'Invalid input', details);
}
