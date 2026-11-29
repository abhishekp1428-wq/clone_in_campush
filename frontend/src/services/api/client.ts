// The one HTTP client every production service uses. It handles the base URL,
// cookies, request ids, JSON, timeouts, retries and the error contract, so no
// service or screen ever calls fetch directly.
import { ApiError, errorFromResponse } from "./errors";

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface RequestOptions {
  body?: unknown;
  signal?: AbortSignal;
  /** Makes a non-GET request safe to retry; the server replays the first result. */
  idempotencyKey?: string;
  /** Default 15 s. */
  timeoutMs?: number;
  /** Extra attempts after a retryable failure. GET defaults to 2, others to 0. */
  retries?: number;
}

type UnauthorizedListener = (error: ApiError) => void;

const DEFAULT_TIMEOUT_MS = 15_000;
const RETRY_BASE_DELAY_MS = 300;
const listeners = new Set<UnauthorizedListener>();

/** Called whenever the API answers 401: the session module signs the student out. */
export function onUnauthorized(listener: UnauthorizedListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function apiOrigin(): string {
  return (import.meta.env.VITE_API_ORIGIN ?? "").replace(/\/+$/, "");
}

export function newRequestId(): string {
  return crypto.randomUUID().replace(/-/g, "");
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function readBody(response: Response): Promise<unknown> {
  if (response.status === 204) return undefined;
  const text = await response.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

async function attempt<T>(method: HttpMethod, path: string, options: RequestOptions): Promise<T> {
  const requestId = newRequestId();
  const headers: Record<string, string> = {
    Accept: "application/json, application/problem+json",
    "X-Request-ID": requestId,
  };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.idempotencyKey) headers["Idempotency-Key"] = options.idempotencyKey;

  // One signal for fetch that fires on the timeout or the caller's cancel.
  // (AbortSignal.any isn't available on older iOS Safari.)
  const timeout = new AbortController();
  const controller = new AbortController();
  const timer = setTimeout(() => {
    timeout.abort();
    controller.abort();
  }, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const forwardAbort = () => controller.abort();
  if (options.signal?.aborted) controller.abort();
  options.signal?.addEventListener("abort", forwardAbort, { once: true });
  const signal = controller.signal;

  let response: Response;
  try {
    response = await fetch(`${apiOrigin()}${path}`, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      credentials: "include",
      signal,
    });
  } catch (cause) {
    if (options.signal?.aborted) {
      throw new ApiError({ kind: "aborted", status: 0, code: "aborted", title: "Cancelled.", requestId });
    }
    if (timeout.signal.aborted) {
      throw new ApiError({ kind: "timeout", status: 0, code: "timeout", title: "The request timed out.", requestId });
    }
    void cause;
    throw new ApiError({ kind: "network", status: 0, code: "network_error", title: "Network error.", requestId });
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", forwardAbort);
  }

  const body = await readBody(response);
  if (!response.ok) {
    const error = errorFromResponse(response.status, body, response.headers.get("X-Request-ID") ?? requestId);
    if (error.isUnauthenticated) listeners.forEach((listener) => listener(error));
    throw error;
  }
  return body as T;
}

/** Performs one API call, retrying transient failures when that is safe. */
export async function apiRequest<T>(
  method: HttpMethod,
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const safeToRetry = method === "GET" || Boolean(options.idempotencyKey);
  const retries = options.retries ?? (method === "GET" ? 2 : 0);
  for (let tryNumber = 0; ; tryNumber++) {
    try {
      return await attempt<T>(method, path, options);
    } catch (error) {
      const retryable = error instanceof ApiError && error.isRetryable && error.kind !== "aborted";
      if (!retryable || !safeToRetry || tryNumber >= retries) throw error;
      const hinted = error.retryAfter ? error.retryAfter * 1000 : 0;
      await sleep(Math.max(hinted, RETRY_BASE_DELAY_MS * 2 ** tryNumber));
    }
  }
}

export const api = {
  get: <T>(path: string, options?: RequestOptions) => apiRequest<T>("GET", path, options),
  post: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    apiRequest<T>("POST", path, { ...options, body }),
  put: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    apiRequest<T>("PUT", path, { ...options, body }),
  patch: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    apiRequest<T>("PATCH", path, { ...options, body }),
  delete: <T>(path: string, options?: RequestOptions) => apiRequest<T>("DELETE", path, options),
};
