export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: Record<string, string[]>,
    public readonly retryable = false,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const badRequest = (message: string, details?: Record<string, string[]>) => new AppError(400, 'BAD_REQUEST', message, details);
export const validationError = (message: string, details?: Record<string, string[]>) =>
  new AppError(422, 'VALIDATION_ERROR', message, details);
export const unauthorized = (message = 'Please sign in to continue.') => new AppError(401, 'UNAUTHORIZED', message);
export const forbidden = (message = 'You do not have permission to do that.') => new AppError(403, 'FORBIDDEN', message);
export const notFound = (what = 'Resource') => new AppError(404, 'NOT_FOUND', `${what} not found.`);
export const conflict = (message: string) => new AppError(409, 'CONFLICT', message);

export class AiError extends AppError {
  constructor(code: 'AI_UNAVAILABLE' | 'AI_INVALID_OUTPUT' | 'AI_RATE_LIMITED' | 'AI_NOT_CONFIGURED' | 'AI_REFUSED', message: string, status = 502) {
    super(status, code, message, undefined, code !== 'AI_NOT_CONFIGURED');
    this.name = 'AiError';
  }
}
