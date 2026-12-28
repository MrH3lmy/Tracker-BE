export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface ApiErrorMeta {
  code: 'NETWORK_ERROR' | 'HTTP_ERROR' | 'PARSE_ERROR' | 'TIMEOUT_ERROR' | 'ABORT_ERROR';
  message: string;
  details?: string;
}

export type ApiCallOutcome = 'success' | 'network_error' | 'http_error' | 'parse_error';

export interface ApiCallResult<T> {
  status: number;
  latencyMs: number;
  data: T | null;
  request: { method: HttpMethod; url: string; payload?: unknown };
  outcome: ApiCallOutcome;
  ok: boolean;
  error?: ApiErrorMeta;
  rawBody?: string;
  /** Absent when pagination metadata isn't exposed by the server. */
  hasNext?: boolean;
  contentType?: string;
}

export const isQueryError = (result?: ApiCallResult<unknown> | null): boolean => Boolean(result && !result.ok);

interface ApiRequestOptions {
  body?: BodyInit;
  contentType?: string;
  payload?: unknown;
  downloadFileName?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
}

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '';
const API_HISTORY_LIMIT = 50;
const INSPECTOR_BODY_LIMIT = 16_384;
const apiHistory: ApiCallResult<unknown>[] = [];
const apiHistoryListeners = new Set<() => void>();

// --- Auth token handling -----------------------------------------------
// Access token lives only in memory (module-level, not React state) since it
// is short-lived and must never touch localStorage. The refresh token lives
// only in an HttpOnly cookie set by the backend (see AuthController) -
// JavaScript never reads or stores it, so every request that needs it must
// be sent with `credentials: 'include'`. `authContext.tsx` owns the
// React-facing state; this module just holds the access token and lets
// interested parties (authContext) subscribe to "the stored session is no
// longer valid" via the same Set<() => void>-listener pattern used by
// apiHistoryListeners above.
const AUTH_PATH_PREFIX = '/api/v1/auth/';

let accessToken: string | null = null;
let refreshInFlight: Promise<RefreshTokenResponseBody | null> | null = null;
const authFailureListeners = new Set<() => void>();

export function getAccessToken(): string | null {
  return accessToken;
}

export function setAuthTokens(nextAccessToken: string): void {
  accessToken = nextAccessToken;
}

export function clearAuthTokens(): void {
  accessToken = null;
}

export function onAuthFailure(listener: () => void): () => void {
  authFailureListeners.add(listener);
  return () => authFailureListeners.delete(listener);
}

export function notifyAuthFailure(): void {
  authFailureListeners.forEach((listener) => listener());
}

// `user` is typed loosely here (not imported from authContext.ts) to avoid apiClient.ts, a
// low-level module, depending on app-level types; AuthProvider re-types it as AuthUser.
interface RefreshTokenResponseBody {
  accessToken: string;
  user: unknown;
}

// Performs the silent refresh with a plain fetch (not apiRequest) so it never recurses into the
// 401-retry logic below. Concurrent callers - whether triggered by a 401 interceptor or by
// AuthProvider's session-restore-on-load effect - share this single in-flight promise instead of
// each firing their own POST /auth/refresh. That matters beyond avoiding wasted requests: the
// backend now consumes (revokes) a refresh token exactly once (see AuthService#refresh), so two
// independent refresh calls racing on the same cookie would make the loser fail with "Invalid or
// expired refresh token" even though nothing was actually wrong - every caller in this module
// MUST go through this shared promise rather than issuing its own POST /auth/refresh. There's no
// client-side way to check "is there a refresh cookie" before calling (it's HttpOnly), so this
// always attempts the request and treats a non-ok response as "no valid session".
async function refreshAccessToken(): Promise<RefreshTokenResponseBody | null> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const normalizedBaseUrl = API_BASE_URL.endsWith('/') ? API_BASE_URL.slice(0, -1) : API_BASE_URL;
        const response = await fetch(`${normalizedBaseUrl}${AUTH_PATH_PREFIX}refresh`, {
          method: 'POST',
          credentials: 'include',
        });
        if (!response.ok) return null;
        const body = (await response.json()) as RefreshTokenResponseBody;
        setAuthTokens(body.accessToken);
        return body;
      } catch {
        return null;
      } finally {
        refreshInFlight = null;
      }
    })();
  }

  return refreshInFlight;
}

// Exposed so AuthProvider's session-restore-on-load effect shares the same in-flight refresh as
// the 401 interceptor below, instead of issuing an independent POST /auth/refresh with the same
// refresh token (see the comment on refreshAccessToken above).
export async function refreshSession(): Promise<RefreshTokenResponseBody | null> {
  return refreshAccessToken();
}

function recordApiCall<T>(result: ApiCallResult<T>, responseChars = 0, requestBody?: BodyInit): ApiCallResult<T> {
  // Only the development inspector consumes this history. Never keep a second cache
  // of task pages, authentication responses or uploaded files behind the app.
  if (!import.meta.env.DEV || result.request.url.includes(AUTH_PATH_PREFIX)) return result;
  const keepPayload = typeof requestBody === 'string' && requestBody.length <= INSPECTOR_BODY_LIMIT;
  const keepBody = responseChars <= INSPECTOR_BODY_LIMIT;
  apiHistory.unshift({
    ...result,
    request: {
      method: result.request.method,
      url: result.request.url,
      payload: keepPayload ? result.request.payload : undefined,
    },
    data: keepBody ? result.data : '[Large response omitted]',
    rawBody: keepBody ? result.rawBody : undefined,
    error: result.error && { code: result.error.code, message: result.error.message },
  });
  if (apiHistory.length > API_HISTORY_LIMIT) apiHistory.length = API_HISTORY_LIMIT;
  apiHistoryListeners.forEach((listener) => listener());
  return result;
}

export function getApiHistory(): ApiCallResult<unknown>[] {
  return [...apiHistory];
}

export function subscribeToApiHistory(listener: () => void): () => void {
  apiHistoryListeners.add(listener);
  return () => apiHistoryListeners.delete(listener);
}

export function clearApiHistory(): void {
  apiHistory.length = 0;
  apiHistoryListeners.forEach((listener) => listener());
}

function isJsonResponse(contentType: string | null): boolean {
  if (!contentType) return false;
  const normalized = contentType.toLowerCase();
  return normalized.includes('application/json') || normalized.includes('+json');
}

async function readResponseBody(response: Response, downloadFileName?: string): Promise<{ data: unknown; rawBody?: string; parseError?: ApiErrorMeta; contentType?: string }> {
  const contentType = response.headers.get('content-type') ?? undefined;

  if (downloadFileName && response.ok) {
    const blob = await response.blob();
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = downloadFileName;
    link.click();
    URL.revokeObjectURL(link.href);

    return { data: null, contentType };
  }

  if (isJsonResponse(contentType ?? null)) {
    const text = await response.text();
    if (!text) return { data: null, rawBody: text, contentType };

    try {
      return { data: JSON.parse(text), rawBody: text, contentType };
    } catch (error) {
      return {
        data: null,
        rawBody: text,
        contentType,
        parseError: {
          code: 'PARSE_ERROR',
          message: 'Failed to parse JSON response.',
          details: String(error),
        },
      };
    }
  }

  const text = await response.text();
  return { data: text, rawBody: text, contentType };
}

async function apiRequest<T>(method: HttpMethod, path: string, options?: ApiRequestOptions, isRetryAfterRefresh = false): Promise<ApiCallResult<T>> {
  const normalizedBaseUrl = API_BASE_URL.endsWith('/') ? API_BASE_URL.slice(0, -1) : API_BASE_URL;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${normalizedBaseUrl}${normalizedPath}`;
  const startedAt = performance.now();
  const headers: Record<string, string> = {};
  if (options?.contentType) headers['Content-Type'] = options.contentType;
  if (accessToken) headers['Authorization'] = `Bearer ${accessToken}`;

  const timeoutController = options?.timeoutMs ? new AbortController() : undefined;
  const requestController = new AbortController();
  const linkedSignals: AbortSignal[] = [requestController.signal];
  if (timeoutController) linkedSignals.push(timeoutController.signal);
  if (options?.signal) linkedSignals.push(options.signal);

  const mergedController = new AbortController();
  const onAbort = () => mergedController.abort();
  linkedSignals.forEach((signal) => {
    if (signal.aborted) mergedController.abort();
    else signal.addEventListener('abort', onAbort, { once: true });
  });

  const timeoutId = options?.timeoutMs
    ? window.setTimeout(() => timeoutController?.abort(), options.timeoutMs)
    : undefined;

  try {
    const response = await fetch(url, { method, headers, body: options?.body, signal: mergedController.signal, credentials: 'include' });
    const latencyMs = Math.round(performance.now() - startedAt);
    const { data, rawBody, parseError, contentType } = await readResponseBody(response, options?.downloadFileName);

    const hasNext = response.headers.get('X-Has-Next');
    const baseResult: ApiCallResult<T> = {
      status: response.status,
      latencyMs,
      data: data as T | null,
      request: { method, url, payload: options?.payload },
      outcome: response.ok ? 'success' : 'http_error',
      ok: response.ok,
      // Successful JSON is already available as parsed data in the query cache.
      rawBody: response.ok && !parseError ? undefined : rawBody,
      hasNext: hasNext === 'true' ? true : hasNext === 'false' ? false : undefined,
      contentType,
    };

    if (!response.ok) {
      if (response.status === 401 && !isRetryAfterRefresh && !normalizedPath.startsWith(AUTH_PATH_PREFIX)) {
        const refreshed = await refreshAccessToken();
        if (refreshed !== null) {
          return apiRequest<T>(method, path, options, true);
        }
        clearAuthTokens();
        notifyAuthFailure();
      }

      return recordApiCall({
        ...baseResult,
        error: {
          code: 'HTTP_ERROR',
          message: `Request failed with status ${response.status}.`,
          details: rawBody ? rawBody.slice(0, 500) : undefined,
        },
      }, rawBody?.length, options?.body);
    }

    if (parseError) {
      return recordApiCall({
        ...baseResult,
        outcome: 'parse_error',
        ok: false,
        error: parseError,
      }, rawBody?.length, options?.body);
    }

    return recordApiCall(baseResult, rawBody?.length, options?.body);
  } catch (error) {
    const latencyMs = Math.round(performance.now() - startedAt);
    const isAbort = error instanceof DOMException && error.name === 'AbortError';
    const isTimeoutAbort = Boolean(timeoutController?.signal.aborted);

    const networkErrorResult: ApiCallResult<T> = {
      status: 0,
      latencyMs,
      data: null,
      request: { method, url, payload: options?.payload },
      outcome: 'network_error',
      ok: false,
      error: {
        code: isAbort ? (isTimeoutAbort ? 'TIMEOUT_ERROR' : 'ABORT_ERROR') : 'NETWORK_ERROR',
        message: isAbort
          ? (isTimeoutAbort ? 'Request timed out.' : 'Request was aborted.')
          : 'Network request failed.',
        details: String(error),
      },
    };

    return recordApiCall(networkErrorResult);
  } finally {
    if (timeoutId !== undefined) window.clearTimeout(timeoutId);
    linkedSignals.forEach((signal) => signal.removeEventListener('abort', onAbort));
  }
}

const AUTO_PAGINATED_TASK_PATHS = new Set(['/api/v1/tasks', '/api/v1/tasks/archive']);
const TASK_COMPATIBILITY_PAGE_SIZE = 500;

function shouldFetchAllTaskPages(method: HttpMethod, path: string, body: unknown): boolean {
  if (method !== 'GET' || body !== undefined) return false;
  const questionMark = path.indexOf('?');
  const pathname = questionMark >= 0 ? path.slice(0, questionMark) : path;
  const normalizedPathname = pathname.startsWith('/') ? pathname : `/${pathname}`;
  if (!AUTO_PAGINATED_TASK_PATHS.has(normalizedPathname)) return false;

  const params = new URLSearchParams(questionMark >= 0 ? path.slice(questionMark + 1) : '');
  return !params.has('page') && !params.has('size');
}

function withTaskPage(path: string, page: number): string {
  const questionMark = path.indexOf('?');
  const pathname = questionMark >= 0 ? path.slice(0, questionMark) : path;
  const params = new URLSearchParams(questionMark >= 0 ? path.slice(questionMark + 1) : '');
  params.set('page', String(page));
  params.set('size', String(TASK_COMPATIBILITY_PAGE_SIZE));
  return `${pathname}?${params.toString()}`;
}

async function fetchAllTaskPages<T>(path: string, options?: { signal?: AbortSignal; timeoutMs?: number }): Promise<ApiCallResult<T>> {
  const combined: unknown[] = [];
  const pageStarts = new Set<number>();
  let page = 0;
  let totalLatencyMs = 0;

  while (true) {
    const result = await apiRequest<unknown[]>('GET', withTaskPage(path, page), {
      contentType: 'application/json',
      signal: options?.signal,
      timeoutMs: options?.timeoutMs,
    });
    totalLatencyMs += result.latencyMs;

    // Preserve the normal error/refresh behavior. A non-array success is also returned unchanged
    // so mocked/developer endpoints are not converted into an infinite pagination loop.
    if (!result.ok || !Array.isArray(result.data)) {
      return result as unknown as ApiCallResult<T>;
    }

    // A proxy or older endpoint can ignore the page parameter. Don't append the
    // same full page forever, or report a silently truncated list as complete.
    const firstId = (result.data[0] as { id?: number } | undefined)?.id;
    const hasNext = result.hasNext ?? result.data.length >= TASK_COMPATIBILITY_PAGE_SIZE;
    if (firstId == null ? hasNext : pageStarts.has(firstId)) {
      return {
        ...result, ok: false, data: null, outcome: 'parse_error', latencyMs: totalLatencyMs,
        error: { code: 'PARSE_ERROR', message: 'Task pagination made no progress. Refresh the list to try again.' },
      };
    }
    if (firstId != null) pageStarts.add(firstId);
    if (!hasNext && page === 0) return result as unknown as ApiCallResult<T>;
    combined.push(...result.data);
    if (!hasNext) return { ...result, latencyMs: totalLatencyMs, data: combined as T };
    page += 1;
  }
}

export async function apiJson<T>(method: HttpMethod, path: string, body?: unknown, options?: { signal?: AbortSignal; timeoutMs?: number }): Promise<ApiCallResult<T>> {
  // The backend now pages the task-list endpoints. Existing React screens still consume those
  // endpoints as complete arrays, so transparently aggregate every page when the caller did not
  // explicitly request pagination. New clients (including Flutter) can opt into bounded pages by
  // supplying page/size and receive the normal single-page response.
  if (shouldFetchAllTaskPages(method, path, body)) {
    return fetchAllTaskPages<T>(path, options);
  }

  return apiRequest<T>(method, path, {
    body: body === undefined ? undefined : JSON.stringify(body),
    contentType: 'application/json',
    payload: body,
    signal: options?.signal,
    timeoutMs: options?.timeoutMs,
  });
}

export async function apiText<T>(method: HttpMethod, path: string, body?: string, contentType = 'text/plain', options?: { signal?: AbortSignal; timeoutMs?: number }): Promise<ApiCallResult<T>> {
  return apiRequest<T>(method, path, {
    body,
    contentType,
    payload: body,
    signal: options?.signal,
    timeoutMs: options?.timeoutMs,
  });
}

export async function apiFormData<T>(method: HttpMethod, path: string, formData: FormData, options?: { signal?: AbortSignal; timeoutMs?: number }): Promise<ApiCallResult<T>> {
  return apiRequest<T>(method, path, {
    body: formData,
    payload: Object.fromEntries(formData.entries()),
    signal: options?.signal,
    timeoutMs: options?.timeoutMs,
  });
}

export async function apiDownload<T>(method: HttpMethod, path: string, fileName: string, options?: { signal?: AbortSignal; timeoutMs?: number }): Promise<ApiCallResult<T>> {
  return apiRequest<T>(method, path, {
    downloadFileName: fileName,
    signal: options?.signal,
    timeoutMs: options?.timeoutMs,
  });
}
