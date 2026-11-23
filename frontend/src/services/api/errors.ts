// The frontend side of the API error contract (see docs/03-engineering/build-phases/phase-01/ERROR_CONTRACT.md).
// Every failed call becomes an ApiError, whatever went wrong: an HTTP problem
// response, the network, a timeout, or the caller cancelling.

export type ApiErrorKind = "http" | "network" | "timeout" | "aborted";

/** RFC 9457 problem body the API returns for every error. */
export interface Problem {
  type: string;
  title: string;
  status: number;
  code: string;
  detail?: string;
  requestId?: string;
  fields?: Record<string, string>;
  retryAfter?: number;
}

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  /** HTTP status, or 0 when no response arrived. */
  readonly status: number;
  /** Stable machine code, e.g. "code_invalid", "no_likes", "network_error". */
  readonly code: string;
  readonly detail: string | undefined;
  readonly fields: Readonly<Record<string, string>>;
  readonly requestId: string | undefined;
  /** Seconds to wait before retrying (429/503), when the server said so. */
  readonly retryAfter: number | undefined;

  constructor(init: {
    kind: ApiErrorKind;
    status: number;
    code: string;
    title: string;
    detail?: string;
    fields?: Record<string, string>;
    requestId?: string;
    retryAfter?: number;
  }) {
    super(init.title);
    this.name = "ApiError";
    this.kind = init.kind;
    this.status = init.status;
    this.code = init.code;
    this.detail = init.detail;
    this.fields = init.fields ?? {};
    this.requestId = init.requestId;
    this.retryAfter = init.retryAfter;
  }

  /** 401: the session is missing or expired. */
  get isUnauthenticated(): boolean {
    return this.status === 401;
  }

  /** Worth retrying later: offline, timed out, rate limited or a server fault. */
  get isRetryable(): boolean {
    return (
      this.kind === "network" ||
      this.kind === "timeout" ||
      this.status === 429 ||
      this.status >= 500
    );
  }
}

export function isApiError(value: unknown): value is ApiError {
  return value instanceof ApiError;
}

function isProblem(value: unknown): value is Problem {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as Problem).code === "string" &&
    typeof (value as Problem).status === "number"
  );
}

/** Builds an ApiError from a failed response, tolerating non-problem bodies. */
export function errorFromResponse(status: number, body: unknown, requestId?: string): ApiError {
  if (isProblem(body)) {
    return new ApiError({
      kind: "http",
      status,
      code: body.code,
      title: body.title,
      detail: body.detail,
      fields: body.fields,
      requestId: body.requestId ?? requestId,
      retryAfter: body.retryAfter,
    });
  }
  // The API answers every error with a problem+json body. A 5xx without one
  // was produced by something standing in front of it — the dev server's proxy,
  // or the load balancer in production — which means the API itself was never
  // reached (not running, restarting, or crashed on boot). That is a different
  // thing to tell a student than "we broke something", and a different thing
  // to look for when debugging.
  return new ApiError({
    kind: "http",
    status,
    code: status >= 500 ? "api_unreachable" : "http_error",
    title: "The request failed.",
    requestId,
  });
}

/**
 * The codes the server sends when it has nothing particular to say — the bare
 * status, from `_STATUS_CODES` in app/core/errors.py. Everything else is a
 * refusal the server wrote words for.
 */
const UNEXPLAINED = new Set([
  "bad_request",
  "unauthenticated",
  "forbidden",
  "not_found",
  "method_not_allowed",
  "not_acceptable",
  "conflict",
  "gone",
  "payload_too_large",
  "unsupported_media_type",
  "rate_limited",
  "service_unavailable",
  "http_error",
  "internal_error",
]);

/** What describeError says when the API can't be reached at all. */
export const UNREACHABLE_MESSAGE = "Campus Crush can't be reached right now. Try again in a moment.";

export function describeError(error: unknown): string {
  if (!isApiError(error)) return "Something went wrong. Try again.";
  switch (error.kind) {
    case "network":
      return "You seem to be offline. Check your connection and try again.";
    case "timeout":
      return "That took too long. Try again.";
    case "aborted":
      return "Cancelled.";
    case "http":
      break;
  }
  if (error.code === "api_unreachable") {
    return UNREACHABLE_MESSAGE;
  }
  // When the server named what happened, say what the server said. Covering it
  // with a line of our own is how a student who was told exactly why their
  // sign-in was refused read "You can't do that." instead — and then had no
  // way to find out.
  if (!UNEXPLAINED.has(error.code) && error.status < 500) {
    return error.detail ? `${error.message} ${error.detail}` : error.message;
  }
  if (error.status === 401) return "Your session has ended. Log in again.";
  if (error.status === 403) return "You can't do that.";
  if (error.status === 404) return "We couldn't find that.";
  if (error.status === 429) return "Slow down a little and try again in a moment.";
  if (error.status >= 500) return "Something went wrong on our side. Try again.";
  return error.message || "Something went wrong. Try again.";
}
