# Phase 6 API

Both endpoints:

- require a session **and** a verified college membership (401, or 403 `college_verification_required`);
- require the trusted `Origin` (403);
- send `Cache-Control: no-store`.

## `POST /v1/verification/liveness/sessions`

**201**:

```json
{
  "id": "0192f7a0-…",
  "provider": "aws_rekognition",
  "providerSessionId": "3f1c2a7e-9b0d-4c1e-8f5a-2d6b7c8e9f01",
  "region": "ap-south-1",
  "credentials": {
    "accessKeyId": "ASIA…",
    "secretAccessKey": "…",
    "sessionToken": "…",
    "expiration": "2026-09-25T10:15:00Z"
  },
  "expiresAt": "2026-09-25T10:03:00Z",
  "expiresInSeconds": 180
}
```

- The `credentials` can only call `rekognition:StartFaceLivenessSession`, and last 15 minutes. They are `null` for `local_dev`.
- The camera check must start before `expiresAt`.

| Status | `code` | When |
|---|---|---|
| 409 | `already_human_verified` | Nothing to do |
| 429 | `rate_limited` (+ `Retry-After`) | `LIVENESS_ATTEMPT_LIMIT` checks per window, per student |
| 503 | `liveness_unavailable` | Rekognition or STS failed; nothing was stored |

## `POST /v1/verification/liveness/sessions/{id}/result`

The server asks the provider; the request has no body. **200**:

```json
{ "status": "succeeded", "reason": null, "humanVerified": true }
```

- `status` is `succeeded`, `failed` or `expired`.
- `reason` is `low_confidence`, `provider_failed`, `expired` or `abandoned`.
- The first decision is final: asking again returns the same answer.

| Status | `code` | When |
|---|---|---|
| 404 | `liveness_session_not_found` | Unknown, another student's, or from another provider |
| 409 | `liveness_in_progress` (+ `Retry-After: 1`) | The provider hasn't finished; ask again |
| 503 | `liveness_unavailable` | Provider error; the session stays open, so ask again |

## Changed

- `SessionUser` and `GET /v1/me` gain `humanVerified: boolean`.
- Any problem response with `retryAfter` now also carries the `Retry-After` header.
