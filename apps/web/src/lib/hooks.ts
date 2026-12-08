'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { SystemStatusDTO } from '@copilot/shared';
import { api, ApiError } from './api';

export interface Resource<T> {
  data: T | undefined;
  error: ApiError | Error | undefined;
  loading: boolean;
  reload: () => Promise<void>;
  setData: (updater: T | ((prev: T | undefined) => T)) => void;
}

export function useResource<T>(path: string | null): Resource<T> {
  const [data, setDataState] = useState<T>();
  const [error, setError] = useState<ApiError | Error>();
  const [loading, setLoading] = useState(Boolean(path));
  const controller = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    if (!path) return;
    controller.current?.abort();
    const c = new AbortController();
    controller.current = c;
    setLoading(true);
    setError(undefined);
    try {
      const result = await api<T>(path, { signal: c.signal });
      if (!c.signal.aborted) setDataState(result);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError(e as Error);
    } finally {
      if (!c.signal.aborted) setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    void load();
    return () => controller.current?.abort();
  }, [load]);

  const setData = useCallback((updater: T | ((prev: T | undefined) => T)) => {
    setDataState((prev) => (typeof updater === 'function' ? (updater as (p: T | undefined) => T)(prev) : updater));
  }, []);

  return { data, error, loading, reload: load, setData };
}

let statusCache: Promise<SystemStatusDTO> | null = null;

/** Public system status (AI provider mode, embedding mode, limits). Cached per page load. */
export function useSystemStatus() {
  const [status, setStatus] = useState<SystemStatusDTO>();
  useEffect(() => {
    statusCache ??= api<SystemStatusDTO>('/system/status').catch((e) => {
      statusCache = null;
      throw e;
    });
    statusCache.then(setStatus).catch(() => undefined);
  }, []);
  return status;
}

export function useBeforeUnload(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [active]);
}
