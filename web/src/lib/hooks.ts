import { useCallback, useEffect, useRef, useState } from 'react';
import { api, isAbortError, toApiError, type ApiError } from './api';
import type { HealthResponse } from './types';

export interface AsyncData<T> {
  data: T | null;
  loading: boolean;
  error: ApiError | null;
  reload: () => void;
}

/**
 * Small data-fetching hook: aborts stale requests, keeps previous data while reloading,
 * and retries on `reload()` or when `key` changes.
 */
export function useAsyncData<T>(
  loader: (signal: AbortSignal) => Promise<T>,
  key: string,
): AsyncData<T> {
  const loaderRef = useRef(loader);
  loaderRef.current = loader;
  const [tick, setTick] = useState(0);
  const [state, setState] = useState<{ data: T | null; loading: boolean; error: ApiError | null }>({
    data: null,
    loading: true,
    error: null,
  });

  useEffect(() => {
    const controller = new AbortController();
    let alive = true;
    setState((prev) => ({ data: prev.data, loading: true, error: null }));
    loaderRef
      .current(controller.signal)
      .then((data) => {
        if (!alive) return;
        setState({ data, loading: false, error: null });
      })
      .catch((err: unknown) => {
        if (!alive || isAbortError(err)) return;
        setState((prev) => ({ data: prev.data, loading: false, error: toApiError(err) }));
      });
    return () => {
      alive = false;
      controller.abort();
    };
  }, [key, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { ...state, reload };
}

export function useDebouncedValue<T>(value: T, delay = 250): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export type HealthStatus = 'loading' | 'online' | 'offline';

export interface HealthState {
  status: HealthStatus;
  latencyMs: number | null;
  health: HealthResponse | null;
  refresh: () => void;
}

/** Polls the public /api/health endpoint. */
export function useHealth(intervalMs = 20000): HealthState {
  const [state, setState] = useState<{
    status: HealthStatus;
    latencyMs: number | null;
    health: HealthResponse | null;
  }>({ status: 'loading', latencyMs: null, health: null });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    const controller = new AbortController();
    const probe = async () => {
      try {
        const health = await api.get<HealthResponse>('/health', {
          signal: controller.signal,
          skipAuthEvent: true,
        });
        if (!alive) return;
        const online = health?.ldap?.ok === true;
        setState({
          status: online ? 'online' : 'offline',
          latencyMs: online ? (health.ldap.latencyMs ?? null) : null,
          health,
        });
      } catch (err) {
        if (!alive || isAbortError(err)) return;
        setState((prev) => ({ status: 'offline', latencyMs: null, health: prev.health }));
      }
    };
    void probe();
    const timer = window.setInterval(() => {
      void probe();
    }, intervalMs);
    return () => {
      alive = false;
      controller.abort();
      window.clearInterval(timer);
    };
  }, [intervalMs, tick]);

  const refresh = useCallback(() => {
    setState((prev) => ({ ...prev, status: prev.status === 'offline' ? 'loading' : prev.status }));
    setTick((t) => t + 1);
  }, []);

  return { ...state, refresh };
}

/** Sets the document title for the current page. */
export function useDocumentTitle(title?: string): void {
  useEffect(() => {
    document.title = title ? `${title} · Lumen` : 'Lumen · LDAP 目录管理台';
  }, [title]);
}

/** Syncs a local state value with an external URL param (one-way when the param changes). */
export function useParamInput(param: string): [string, (value: string) => void] {
  const [value, setValue] = useState(param);
  useEffect(() => {
    setValue(param);
  }, [param]);
  return [value, setValue];
}

export function useMountedRef(): { current: boolean } {
  const ref = useRef(true);
  useEffect(() => {
    ref.current = true;
    return () => {
      ref.current = false;
    };
  }, []);
  return ref;
}
