# Phase 4 security

## Threats and controls

| Threat | Control | Test |
|---|---|---|
| Guessing a code | 10⁶ codes from a CSPRNG. 5 wrong tries per challenge, counted across resends; the row is locked while checking, so parallel guesses can't exceed the cap. Per-IP verification limit. Starting over is capped per email (5 per 15 min), so at most about 25 guesses per 15 minutes per address | `test_wrong_codes_count_down_then_lock_the_challenge`, `test_resend_does_not_reset_wrong_attempts`, `test_a_locked_challenge_cannot_be_resent`, `test_verification_attempts_are_limited_per_ip` |
| Replaying a code | Single use (`consumed_at`); a newer request invalidates older codes; 10-minute TTL | `test_a_code_works_only_once`, `test_a_new_code_request_invalidates_the_previous_code`, `test_expired_codes_are_refused` |
| Database leak revealing codes or sessions | Codes are stored as HMAC-SHA256 with `AUTH_SECRET`; session tokens as SHA-256 (256-bit random); IPs as HMAC | `test_codes_are_stored_only_as_keyed_hashes`, session tests |
| Email bombing and enumeration | Per-email and per-IP limits on start and resend; resend cooldown and a per-challenge cap; the "send code" response is identical for new and existing accounts | `test_code_requests_are_limited_per_email`, `…_per_ip`, `test_start_responds_the_same_for_new_and_existing_accounts` |
| Session theft through script | `HttpOnly` cookie (the page's JavaScript can't read it), `Secure` when deployed (a `false` value is refused by config) | E2E checks `document.cookie`; `test_cookie_is_secure_when_deployed` |
| CSRF | `SameSite=Lax`, plus a server-side trusted-`Origin`/`Referer` check on every state-changing request; CORS allows only the configured origins, with credentials | `test_origin.py` (missing, foreign and look-alike origins; Referer fallback; preflight) |
| Stolen or forged Google tokens | google-auth verifies the signature against Google's keys, `aud`, `iss` and `exp`; `email_verified` is required | `test_google.py`: wrong audience, issuer, expiry, signing key; garbage tokens |
| Account takeover through Google | A Google `sub` can't move to another email, and an email can't gain a second Google `sub` | `test_a_google_account_cannot_move_to_another_email`, `test_an_email_cannot_be_taken_over_by_another_google_account` |
| Session outliving the account | Suspended or deleted users resolve to no session; logout revokes server-side at once | `test_suspending_an_account_ends_its_sessions`, `test_logout_revokes_the_session_and_clears_the_cookie`, E2E cookie replay after logout |
| Secrets or codes in logs | Codes, tokens and emails are never logged; the log processor redacts sensitive keys (`otp`, `token`, `cookie`, …) | `test_codes_and_tokens_never_reach_the_logs` (DEBUG level, wrong and right codes) |
| Trusting the frontend | The frontend never decides who is signed in: the session comes from `/v1/auth/session`, and any 401 signs the student out. The browser's domain check is only a hint (the server check arrives in Phase 5) | `session.test.tsx`, E2E |
| Data from the mock era handed to a new user | Prototype localStorage (the unowned app state and "accounts") is deleted at start-up. Saved state is keyed by server user id and only loaded for that id | `persistence.test.ts`, `session.test.tsx` ("never another's") |

## Found and fixed in this phase

1. **Client-chosen IP (rate-limit bypass).**
   - *Problem:* the Docker image ran Uvicorn with `--forwarded-allow-ips "*"`. With `*`, Uvicorn takes the **left-most** `X-Forwarded-For` entry, which the client writes, so rotating a fake header would dodge every per-IP limit.
   - *Fix:* the image now trusts only `FORWARDED_ALLOW_IPS`: `127.0.0.1` by default, and the VPC CIDR in deployments (MW-014). Uvicorn then walks the header from the right and returns the address the load balancer appended.
   - *Tests:* `tests/foundation/test_proxy_headers.py` covers the behaviour and forbids `*` in the Dockerfile.
2. **Unhandled Google errors (500).**
   - *Problem:* an ID token from the wrong issuer raises `GoogleAuthError`, which is not a `ValueError`, so it would have reached the generic 500 handler.
   - *Fix:* it now answers 422, and a certificate-fetch failure answers 503.
   - *Tests:* the wrong-issuer and outage tests.

## Accepted and tracked

- **`react-router-dom` 6.x advisories** (GHSA-wrjc-x8rr-h8h6, open redirect via backslash paths in `<Link>`/`navigate`; GHSA-337j-9hxr-rhxg, SSR hydration).
  - *Why it's accepted for now:* this app navigates only to constant routes and to server ids wrapped in `encodeURIComponent`, never to user-supplied URLs, and it doesn't use SSR.
  - *The fix:* React Router 7 is a major upgrade; it is scheduled with the final production audit rather than mid-phase.
- **Content-Security-Policy.** There is none yet (the SPA has no server). It will be set at CloudFront, and it must allow Google Identity Services (MW-016).
- **Enumeration by timing or `isNewUser`.** `isNewUser` is returned only *after* proving control of the mailbox, so it reveals nothing to an attacker.
