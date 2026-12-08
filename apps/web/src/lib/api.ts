import type { ApiResponse } from '@copilot/shared';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: Record<string, string[]>,
    public readonly retryable = false,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /** First validation message for a field (dot path), if any. */
  field(name: string): string | undefined {
    return this.details?.[name]?.[0];
  }
}

type Options = { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown; signal?: AbortSignal };

const UNAUTHORIZED_EVENT = 'copilot:unauthorized';

export function onUnauthorized(handler: () => void) {
  window.addEventListener(UNAUTHORIZED_EVENT, handler);
  return () => window.removeEventListener(UNAUTHORIZED_EVENT, handler);
}

export async function api<T>(path: string, { method = 'GET', body, signal }: Options = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      signal,
      credentials: 'same-origin',
      headers: body !== undefined ? { 'content-type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error;
    throw new ApiError(0, 'NETWORK_ERROR', 'Could not reach the server. Check your internet connection.', undefined, true);
  }
  return handle<T>(res, path);
}

async function handle<T>(res: Response, path: string): Promise<T> {
  let payload: ApiResponse<T> | null = null;
  try {
    payload = (await res.json()) as ApiResponse<T>;
  } catch {
    // Non-JSON responses (e.g. proxy errors) are handled below.
  }
  if (res.ok && payload?.ok) return payload.data;
  if (res.status === 401 && !path.startsWith('/auth/')) window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
  if (payload && !payload.ok) {
    const e = payload.error;
    throw new ApiError(res.status, e.code, e.message, e.details, Boolean(e.retryable));
  }
  if (res.status === 504 || res.status === 502) {
    throw new ApiError(res.status, 'GATEWAY_ERROR', 'The server took too long to respond.', undefined, true);
  }
  throw new ApiError(res.status, 'UNKNOWN', 'The server returned an unexpected response.', undefined, true);
}

/** Multipart upload with progress (XMLHttpRequest exposes upload progress; fetch does not). */
export function uploadFile<T>(path: string, file: File, onProgress: (fraction: number) => void, signal?: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api${path}`);
    xhr.withCredentials = true;
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onerror = () => reject(new ApiError(0, 'NETWORK_ERROR', 'The upload failed because of a network error.', undefined, true));
    xhr.onabort = () => reject(new DOMException('Upload cancelled', 'AbortError'));
    xhr.onload = () => {
      const res = new Response(xhr.responseText, { status: xhr.status, headers: { 'content-type': 'application/json' } });
      handle<T>(res, path).then(resolve, reject);
    };
    signal?.addEventListener('abort', () => xhr.abort());
    const form = new FormData();
    form.append('file', file);
    xhr.send(form);
  });
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.name !== 'AbortError') return error.message;
  return 'Something went wrong.';
}
