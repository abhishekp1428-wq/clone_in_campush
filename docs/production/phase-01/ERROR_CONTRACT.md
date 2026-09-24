# Error contract

Every error response uses **RFC 9457 problem details** with `Content-Type: application/problem+json`:

```json
{
  "type": "urn:campus-crush:problem:validation_failed",
  "title": "Some fields are not valid.",
  "status": 422,
  "code": "validation_failed",
  "detail": "optional explanation",
  "requestId": "3f2a…",
  "fields": { "email": "value is not a valid email address" },
  "retryAfter": 30
}
```

| Member | Always? | Meaning |
|---|---|---|
| `type` | yes | `urn:campus-crush:problem:<code>` |
| `title` | yes | Short human summary (safe to show) |
| `status` | yes | HTTP status |
| `code` | yes | **Stable machine code.** Clients branch on this, never on `title` |
| `detail` | no | Extra explanation |
| `requestId` | yes (inside a request) | Same as the `X-Request-ID` response header; use it to find the logs |
| `fields` | only 422 | Field path → message. Submitted values are never echoed |
| `retryAfter` | only 429/503 when known | Seconds; also sent as the `Retry-After` header |

## Status codes

| Status | Codes (examples) | When | Frontend state |
|---|---|---|---|
| 400 | `malformed_request`, `bad_request` | Body isn't JSON; request can't be understood | Generic error (a client bug) |
| 401 | `unauthenticated`, `session_expired` | No valid session | Re-authentication |
| 403 | `forbidden`, feature codes (e.g. `verification_required`, `no_likes`) | Authenticated but not allowed | Forbidden / specific state |
| 404 | `not_found` | Resource doesn't exist **or the caller may not know it exists** | Not found |
| 405 | `method_not_allowed` | Wrong method | Client bug |
| 409 | `conflict`, feature codes (e.g. `username_taken`, `already_verified`) | State conflict | Conflict / already done |
| 413 | `payload_too_large` | Body above the limit (1 MB default) | Error |
| 422 | `validation_failed`, feature codes (e.g. `domain_not_allowed`, `code_invalid`) | Well-formed but invalid input | Field errors |
| 429 | `rate_limited` | Too many requests | Wait `retryAfter` seconds |
| 500 | `internal_error` | Unexpected failure. **No exception text, class name or stack trace ever**; the details are logged with the request id | Retryable error |
| 503 | `service_unavailable` | A dependency is down | Retryable error |

## Implementation
- `app/core/errors.py`:
  - `AppError` and its constructors (`bad_request`, `unauthorized`, `forbidden`, `not_found`, `conflict`, `unprocessable`, `too_many_requests`, `service_unavailable`);
  - handlers for `AppError`, FastAPI validation errors (JSON decode → 400, schema → 422) and Starlette HTTP errors (404/405/…).
- `RequestContextMiddleware` catches any unhandled exception, logs it with the traceback and request id, and answers `500 internal_error`.
- `BodySizeLimitMiddleware` answers `413` for oversized bodies (declared or chunked).
- Frontend: `ApiError` (`frontend/src/services/api/errors.ts`) exposes `kind` (`http`, `network`, `timeout`, `aborted`), `status`, `code`, `fields`, `requestId`, `retryAfter`, `isUnauthenticated` and `isRetryable`. `describeError()` gives neutral copy for screens without specific wording.
