/**
 * Thin fetch wrapper around the Lumen API (docs/API.md v1).
 * - `{ data }` envelope unwrapping
 * - `{ error: { code, message, details } }` -> ApiError
 * - CSRF header for write requests
 * - 401 broadcast so the auth layer can bounce to /login
 */

const API_BASE = '/api';

let csrfToken: string | null = null;

export function setCsrfToken(token: string | null): void {
  csrfToken = token;
}

export function getCsrfToken(): string | null {
  return csrfToken;
}

export const UNAUTHORIZED_EVENT = 'lumen:unauthorized';

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface RequestOptions {
  method?: string;
  body?: unknown;
  signal?: AbortSignal;
  /** Do not broadcast the 401 event (used by auth endpoints). */
  skipAuthEvent?: boolean;
}

function fallbackMessage(status: number): string {
  if (status === 401) return '登录状态已失效，请重新登录。';
  if (status === 403) return '没有权限执行此操作。';
  if (status === 404) return '请求的资源不存在。';
  if (status === 429) return '操作过于频繁，请稍后再试。';
  if (status >= 500) return '服务暂时不可用，请稍后重试。';
  return `请求失败（HTTP ${status}）`;
}

async function parseError(res: Response): Promise<ApiError> {
  let code = 'INTERNAL';
  let message = '';
  let details: unknown;
  try {
    const json = (await res.json()) as {
      error?: { code?: string; message?: string; details?: unknown };
    };
    if (json && json.error) {
      code = json.error.code || code;
      message = json.error.message || '';
      details = json.error.details;
    }
  } catch {
    /* non-JSON error body */
  }
  if (!message) message = fallbackMessage(res.status);
  return new ApiError(res.status, code, message, details);
}

export function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}

export function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  if (isAbortError(err)) return new ApiError(0, 'ABORTED', '请求已取消');
  return new ApiError(0, 'UNKNOWN', '发生未知错误，请稍后重试。');
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return '发生未知错误，请稍后重试。';
}

/** True when the backend reports any of the given business codes (top-level or details.code). */
export function hasErrorCode(err: unknown, ...codes: string[]): boolean {
  if (!(err instanceof ApiError)) return false;
  if (codes.includes(err.code)) return true;
  const details = err.details as { code?: string; errorCode?: string } | undefined;
  if (details?.code && codes.includes(details.code)) return true;
  if (details?.errorCode && codes.includes(details.errorCode)) return true;
  return false;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();
  const headers: Record<string, string> = { Accept: 'application/json' };
  let body: BodyInit | undefined;
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }
  if (method !== 'GET' && method !== 'HEAD' && csrfToken) {
    headers['X-CSRF-Token'] = csrfToken;
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body,
      credentials: 'same-origin',
      signal: options.signal,
    });
  } catch (err) {
    if (isAbortError(err)) throw err;
    throw new ApiError(0, 'NETWORK_ERROR', '无法连接控制台服务，请确认服务已启动后重试。');
  }

  if (!res.ok) {
    const error = await parseError(res);
    if (res.status === 401 && !options.skipAuthEvent) {
      window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT, { detail: { path } }));
    }
    throw error;
  }

  if (res.status === 204) return undefined as T;

  let json: { data?: T };
  try {
    json = (await res.json()) as { data?: T };
  } catch {
    throw new ApiError(res.status, 'BAD_RESPONSE', '服务返回了无法解析的数据，请稍后重试。');
  }
  return json.data as T;
}

type ExtraOptions = Omit<RequestOptions, 'method' | 'body'>;

export const api = {
  get: <T>(path: string, options?: ExtraOptions): Promise<T> =>
    apiRequest<T>(path, { ...options, method: 'GET' }),
  post: <T>(path: string, body?: unknown, options?: ExtraOptions): Promise<T> =>
    apiRequest<T>(path, { ...options, method: 'POST', body }),
  patch: <T>(path: string, body?: unknown, options?: ExtraOptions): Promise<T> =>
    apiRequest<T>(path, { ...options, method: 'PATCH', body }),
  delete: <T>(path: string, options?: ExtraOptions): Promise<T> =>
    apiRequest<T>(path, { ...options, method: 'DELETE' }),
};

function parseFilename(disposition: string | null): string | null {
  if (!disposition) return null;
  // RFC 5987: filename*=UTF-8''...
  const star = /filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/i.exec(disposition);
  if (star && star[1]) {
    try {
      return decodeURIComponent(star[1].trim().replace(/^"|"$/g, ''));
    } catch {
      /* fall through */
    }
  }
  const plain = /filename\s*=\s*"?([^";]+)"?/i.exec(disposition);
  if (plain && plain[1]) {
    try {
      return decodeURIComponent(plain[1].trim());
    } catch {
      return plain[1].trim();
    }
  }
  return null;
}

/**
 * Download a file stream (LDIF / CSV). Uses the server-provided filename when present.
 * Throws ApiError (with parsed JSON error) on failure.
 */
export async function downloadFile(path: string, fallbackName: string): Promise<string> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method: 'GET',
      credentials: 'same-origin',
      headers: { Accept: '*/*' },
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', '无法连接控制台服务，请确认服务已启动后重试。');
  }
  if (!res.ok) {
    const error = await parseError(res);
    if (res.status === 401) {
      window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
    }
    throw error;
  }
  const blob = await res.blob();
  if (blob.size === 0) {
    throw new ApiError(200, 'EMPTY_EXPORT', '导出内容为空，请稍后重试。');
  }
  const filename = parseFilename(res.headers.get('Content-Disposition')) ?? fallbackName;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  return filename;
}
