# Phase 4 API

JSON uses camelCase. Errors follow the Phase 1 problem contract (`application/problem+json` with a stable `code`). The machine-readable contract is `backend/openapi/openapi.json`, which CI checks is current.

All `POST`s require a trusted `Origin` (or, failing that, `Referer`), otherwise 403 `origin_missing` or `origin_not_allowed`. The session travels in the `cc_session` cookie; clients send requests with `credentials: "include"`.

## `POST /v1/auth/email/start`

Emails a one-time code.

```json
{ "email": "student@mitsgwl.ac.in" }
```

**200**, the same shape whether or not the account exists:

```json
{
  "challengeId": "0192f7a0-…",
  "email": "student@mitsgwl.ac.in",
  "expiresAt": "2026-09-24T10:10:00Z",
  "resendAvailableAt": "2026-09-24T10:00:30Z",
  "expiresInSeconds": 600,
  "resendAfterSeconds": 30
}
```

| Status | `code` | When |
|---|---|---|
| 422 | `invalid_email`, `validation_failed` | Not an email address |
| 429 | `rate_limited` (+ `Retry-After`) | Too many codes for this email, or from this IP |
| 503 | `email_unavailable` | The email provider failed; nothing was stored |

## `POST /v1/auth/email/resend`

Sends a new code for the same challenge. Allowed after the cooldown, including once the code has expired.

```json
{ "challengeId": "0192f7a0-…" }
```

Returns **200** with the challenge shape above.

| Status | `code` | When |
|---|---|---|
| 410 | `code_expired` | Unknown, used or superseded challenge |
| 429 | `resend_too_soon` (+ `Retry-After`) | Within the cooldown |
| 429 | `resend_limit_reached` | Five emails already sent for this challenge |
| 429 | `code_attempts_exhausted` | Locked by wrong codes: call `start` again |
| 429 | `rate_limited` | Per-IP limit |
| 503 | `email_unavailable` | Provider failure |

## `POST /v1/auth/email/verify`

Checks the code, signs the student in and sets the cookie.

```json
{ "challengeId": "0192f7a0-…", "code": "042317" }
```

**200**, plus `Set-Cookie: cc_session=…; HttpOnly; SameSite=lax; Path=/; Max-Age=2592000` (and `Secure` when deployed):

```json
{ "user": { "id": "0192f7a0-…", "email": "student@mitsgwl.ac.in", "createdAt": "…" }, "isNewUser": true }
```

| Status | `code` | When |
|---|---|---|
| 422 | `code_invalid` | Wrong code; `detail` is "N attempts left." |
| 422 | `validation_failed` | The code isn't exactly 6 digits |
| 410 | `code_expired` | Expired, used, superseded or unknown |
| 429 | `code_attempts_exhausted` | Five wrong codes |
| 429 | `rate_limited` | Per-IP verification limit |
| 403 | `account_suspended`, `account_deleted` | The account can't sign in |

## `POST /v1/auth/google`

```json
{ "credential": "<Google ID token>" }
```

Returns **200** with the `verify` result shape and the cookie.

| Status | `code` | When |
|---|---|---|
| 404 | `google_sign_in_unavailable` | `GOOGLE_CLIENT_ID` isn't configured |
| 422 | `google_token_invalid` | Bad signature, audience, issuer or expiry, or a malformed token |
| 422 | `google_email_unverified` | Google says the email isn't verified |
| 409 | `account_identity_mismatch` | The Google account is linked to another email, or the email to another Google account |
| 503 | `google_unavailable` | Google's signing keys couldn't be fetched |
| 429 | `rate_limited` | Per-IP limit |

## `GET /v1/auth/session`

Always **200**. The app calls it at start-up.

```json
{ "authenticated": true, "user": { "id": "…", "email": "…", "createdAt": "…" } }
```

When nobody is signed in: `{ "authenticated": false, "user": null }`.

## `POST /v1/auth/logout`

**204**. Revokes this browser's session (when there is one) and clears the cookie.

## `GET /v1/me`

**200** `{ "id", "email", "createdAt" }`. Returns **401** `unauthenticated` without a cookie, or `session_expired` when the cookie's session is expired, revoked, unknown or belongs to a suspended account. The frontend signs the student out on any 401.

## `GET /v1/meta/client-config`

Public runtime configuration:

```json
{ "googleClientId": "….apps.googleusercontent.com", "otp": { "codeLength": 6, "resendCooldownSeconds": 30 } }
```

`googleClientId` is `null` when Google sign-in is off.
