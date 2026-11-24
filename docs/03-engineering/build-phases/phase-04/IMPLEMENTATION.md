# Phase 4 implementation

## Decision: server-owned passwordless auth, not Amazon Cognito

The phase brief asked for Cognito to be evaluated. It was, against what this product needs.

| Need | Cognito (Essentials, email OTP + Google federation) | Server-owned (chosen) |
|---|---|---|
| Session the browser's JavaScript can't read, revocable at once | Tokens are JWTs handed to the client. HttpOnly would need an extra backend-for-frontend layer, and a revoked session stays valid until the access token expires | Opaque random token in an `HttpOnly` cookie; only its SHA-256 is stored; logout revokes the row immediately |
| College-domain rules (Phase 5), and Google `hd` checks | Pre-sign-up and pre-authentication Lambda triggers, plus a second copy of the college data | Same service and database as the rest of the API |
| Local development without mocks | No local Cognito; needs a cloud user pool (or a paid emulator) for every developer and CI run | Real SMTP to Mailpit locally, SES when deployed; the same code path |
| Email deliverability | Production needs SES configured anyway (Cognito's built-in sender is capped at 50/day) | SES directly (MW-010 to MW-012) |
| Cost and lock-in | Per-MAU pricing for the passwordless tier; the user pool is hard to migrate out of | No per-user cost; plain PostgreSQL tables |
| Account model | `sub` in Cognito mirrored into our `users` | `users` + `auth_identities` are the source of truth |

**Decision:** implement the code flow and sessions in the API. Verify Google ID tokens with Google's official library. **Revisit** if we need MFA, passkeys (WebAuthn) or enterprise SSO; those are the cases where a managed identity provider earns its cost.

## Backend

Module `backend/app/modules/auth/`:

| File | Responsibility |
|---|---|
| `otp.py` | `OtpService.start / resend / verify` (see below) |
| `sessions.py` | Create, resolve (sliding refresh), revoke; cookie helpers |
| `google.py` | `GoogleTokenVerifier` (google-auth `verify_oauth2_token`) and `sign_in_with_google` (identity linking rules) |
| `users.py` | Email normalisation (email-validator, lower-case), race-safe `find_or_create_user` (`INSERT … ON CONFLICT DO NOTHING`), `link_identity` |
| `deps.py` | `CurrentUserDep` (401 without a valid session), `OptionalUserDep`, `IpHashDep`, `RateLimiterDep` |
| `router.py` | `/v1/auth/*` endpoints; every route depends on `require_trusted_origin` |
| `emails.py` | The sign-in email (text + HTML) |

Shared pieces added in `app/core/` and `app/infra/`:

- `security.py`: CSPRNG tokens and codes, keyed HMAC, constant-time compare, IP hashing.
- `rate_limit.py`: a fixed-window Redis limiter that answers 429 with `Retry-After`.
- `origin.py`: the CSRF origin check.
- `audit.py`: audit rows, written in the same transaction as the change they describe.
- `schemas.py`: camelCase API models that reject unknown fields.
- `infra/email.py`: the SMTP and SES senders. There is no "log it instead" fallback.

Also new: `/v1/me` (users module) and `/v1/meta/client-config`, which publishes the Google client id and the code length.

### Email code flow

1. `POST /v1/auth/email/start {email}`
   1. Normalise the address.
   2. Apply the rate limits: per email hash (`AUTH_OTP_EMAIL_LIMIT`) and per IP hash (`AUTH_OTP_IP_LIMIT`).
   3. Invalidate earlier open challenges for the address.
   4. Create a challenge. The code is `HMAC(AUTH_SECRET, "otp", challenge_id, code)`; the TTL is 10 minutes and the attempt cap is 5.
   5. Send the email. If delivery fails, the transaction rolls back and the API answers 503.
   6. The response is identical whether or not an account exists.
2. `POST /v1/auth/email/verify {challengeId, code}`
   - Locks the challenge row (`SELECT … FOR UPDATE`).
   - A wrong code increments the attempt count and answers 422 with "N attempts left"; at the cap it answers 429.
   - A correct code consumes the challenge, finds or creates the user, links the `email_otp` identity, writes the audit row, creates the session and sets the cookie.
3. `POST /v1/auth/email/resend {challengeId}`
   - Cooldown of 30 s, at most 5 sends per challenge.
   - Replaces the code, including an expired one.
   - A challenge locked by wrong guesses can't be resent; the client starts over, and the per-email limit bounds that.

Responses carry both absolute times and `expiresInSeconds` / `resendAfterSeconds`, so countdowns don't depend on the device clock.

### Google flow

1. Google Identity Services renders its button and account chooser in the browser and returns an **ID token**.
2. `POST /v1/auth/google {credential}` verifies it with `google.oauth2.id_token.verify_oauth2_token`: signature against Google's certificates, `aud` = our client id, `iss` = accounts.google.com, and `exp`.
3. `email_verified` must be true.
4. Linking rules:
   - A known Google `sub` must still report the same email; otherwise 409 `account_identity_mismatch`.
   - An email already linked to a *different* Google `sub` is refused with 409.
   - Otherwise the Google identity joins the email's account, so code and Google reach the same student.
5. An unreachable Google certificate endpoint answers 503 `google_unavailable`; any invalid token answers 422 `google_token_invalid`.

### Sessions

| Aspect | Behaviour |
|---|---|
| Token | 256-bit random; only its SHA-256 is stored in `user_sessions` |
| Cookie | `cc_session`: `HttpOnly`, `SameSite=Lax`, `Path=/`, `Max-Age` 30 days; `Secure` in staging and production (enforced by config) |
| Expiry | Sliding: activity renews it, at most once a day, and the cookie is re-sent with the new lifetime |
| Invalid | Suspended or deleted users, expired or revoked sessions resolve to "no session"; protected endpoints answer 401 `session_expired` when a cookie was sent |
| Logout | Revokes the row and clears the cookie; only this browser is affected |

## Frontend

| Piece | What it does now |
|---|---|
| `services/auth/HttpAuthService` | `currentSession` (5 s timeout, 1 retry), `signInWithGoogle`, `logOut`. Replaces `LocalAuthService` (the prototype's localStorage "accounts") |
| `services/otp/HttpOtpService` | `start / resend / verify` on a server `OtpChallenge`. Replaces `MockOtpService` (fixed code `123456`) |
| `services/google/googleIdentity` + `components/signup/GoogleSignInButton` | Loads Google Identity Services and renders Google's own "Continue with Google" button (pill, outline). A placeholder in the app's style holds the space while the script loads. Replaces `MockGoogleAuthService`, the fake `GoogleOAuthPopup` and `googleDemoAccounts` |
| `services/config/clientConfig` + `useClientConfig` | Reads `/v1/meta/client-config`; the Google button and its "or" divider only appear when the server publishes a client id |
| `state/AppProvider` | Session state machine (`loading`, then `signedIn`, `signedOut` or `unavailable`), bootstrapped from `GET /v1/auth/session`. `completeSignIn` loads that student's saved state. Any 401 from the API signs them out; `logOut` calls the API |
| `app/RequireSession` | Wraps `/onboarding` and every tab. Signed out goes to Welcome; an unreachable API gets a retry screen, never a guess |
| `app/App.tsx` | Nothing routes until the session is known (a blank screen in the app's background colour) |
| `SignUpScreen`, `LoginScreen`, `OtpStep` | Same screens and animations. They now show server outcomes: attempts left, expired, locked (start over), rate limited, email service down, offline. A signed-in student resumes sign-up after the email step, taken from the server session rather than router state |
| Storage | Until profiles move to the server (Phase 7), the profile and social state are stored per **server user id** (`campus_crush_state_v1:<id>`, `campus_crush_onboarding_draft_v1:<id>`). Data from the prototype's unowned keys and its accounts store is deleted at start-up; nothing proves whose it was |

The one visible change is required by Google's security model: the "Continue with Google" button is now drawn by Google, inside Google's frame. It is outline, pill-shaped and centred, and closely matches the previous button. Everything else looks and moves as before.
