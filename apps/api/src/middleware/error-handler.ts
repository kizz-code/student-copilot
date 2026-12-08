import type { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import multer from 'multer';
import { env } from '../config/env';
import { AppError } from '../lib/errors';

export function notFoundHandler(_req: Request, res: Response) {
  res.status(404).json({ ok: false, error: { code: 'NOT_FOUND', message: 'The requested endpoint does not exist.' } });
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    return res.status(err.status).json({
      ok: false,
      error: { code: err.code, message: err.message, details: err.details, retryable: err.retryable || undefined },
    });
  }
  if (err instanceof multer.MulterError) {
    const message =
      err.code === 'LIMIT_FILE_SIZE'
        ? `The file is too large. The maximum upload size is ${env.UPLOAD_MAX_MB} MB.`
        : 'The upload could not be processed. Send a single PDF, DOCX or TXT file in the "file" field.';
    return res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ ok: false, error: { code: 'UPLOAD_ERROR', message } });
  }
  // Malformed or oversized JSON bodies from express.json()
  if (typeof err === 'object' && err && 'type' in err) {
    const type = (err as { type?: string }).type;
    if (type === 'entity.parse.failed') {
      return res.status(400).json({ ok: false, error: { code: 'BAD_REQUEST', message: 'The request body is not valid JSON.' } });
    }
    if (type === 'entity.too.large') {
      return res.status(413).json({ ok: false, error: { code: 'PAYLOAD_TOO_LARGE', message: 'The request body is too large.' } });
    }
  }
  if (err instanceof Prisma.PrismaClientInitializationError || isConnectionError(err)) {
    console.error('[db] connection error:', (err as Error).message);
    return res.status(503).json({
      ok: false,
      error: { code: 'DATABASE_UNAVAILABLE', message: 'The database is temporarily unavailable. Try again shortly.', retryable: true },
    });
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
    return res.status(409).json({ ok: false, error: { code: 'CONFLICT', message: 'That record already exists.' } });
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') {
    return res.status(404).json({ ok: false, error: { code: 'NOT_FOUND', message: 'That record no longer exists.' } });
  }
  // Unknown errors: log details server-side, return a generic message (no stack traces to clients).
  console.error(`[error] ${req.method} ${req.originalUrl}:`, err);
  return res.status(500).json({ ok: false, error: { code: 'INTERNAL_ERROR', message: 'Something went wrong on our side.' } });
}

function isConnectionError(err: unknown) {
  return err instanceof Prisma.PrismaClientKnownRequestError && ['P1001', 'P1002', 'P1017', 'P2024'].includes(err.code);
}
