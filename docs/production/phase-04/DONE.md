# Phase 4 gate — Authentication

**Status: COMPLETE** (2026-09-25). External setup for deployed environments is tracked in MW-010 to MW-016; none of it blocks local or CI.

| Gate item | Evidence | Result |
|---|---|---|
| Real sign-in: email code | `/v1/auth/email/start`, `/resend`, `/verify`; SMTP to Mailpit locally, SES v2 when deployed; E2E reads real emails | ✅ |
| Real sign-in: Google | ID token verified with google-auth (signature, aud, iss, exp, email_verified); linking rules; hidden until configured | ✅ (live Google needs MW-013) |
| Server sessions | Opaque `HttpOnly` cookie, hash stored, sliding 30 days, immediate revocation, 401 → signed out in the app | ✅ |
| Abuse controls | Attempt cap, TTL, single use, resend cooldown and cap, per-email and per-IP limits (Redis), CSRF origin check | ✅ |
| Frontend on the server | Session bootstrap, `RequireSession`, Sign-up and Login on real endpoints, logout through the API | ✅ |
| Auth mocks removed | [MOCK_AUDIT.md](MOCK_AUDIT.md) | ✅ |
| E2E milestone (after Phase 4: auth) | 8/8 Playwright tests in Microsoft Edge against the real API, database, Valkey and Mailpit | ✅ |

## Checks run

| Check | Result |
|---|---|
| `ruff check .`, `ruff format --check .` | clean |
| `mypy app tests scripts migrations` (strict; `scripts` now also in CI) | no issues, 80 files |
| `pytest` | **184 passed** |
| `npm run lint`, `npm run typecheck` (app, node, e2e projects) | clean |
| `npm test` (Vitest) | **35 passed** |
| `npm run build` | built |
| `npm run test:e2e` (Playwright, Edge) | **8 passed**, no console errors |
| OpenAPI export + `npm run api:types` | regenerated, committed |

## The 16 conditions

| # | Condition | Phase 4 |
|---|---|---|
| 1 | Backend exists | ✅ auth module, email infrastructure, `/v1/me`, client config |
| 2 | Database where required | ✅ `otp_challenges`, `user_sessions`, `auth_identities`, `users`, `audit_logs` (Phase 2 schema, no drift) |
| 3 | API contract | ✅ [API.md](API.md), OpenAPI, generated TypeScript types |
| 4 | Frontend integration | ✅ HTTP services, session state, guards |
| 5 | Mock replaced | ✅ OTP, accounts, Google, college Google check |
| 6 | Loading states | ✅ start-up gate, guard spinner, "Sending code…", "Checking your code…", Google button placeholder, "Verifying your college account…", logout spinner |
| 7 | Empty states | ✅ signed-out → Welcome; "No account for that email" → join |
| 8 | Error states | ✅ wrong, expired and locked codes; rate limits; email service down; offline; Google failure; API unreachable (retry); logout failure (toast) |
| 9 | AuthN / AuthZ | ✅ `CurrentUserDep`; suspended and deleted accounts refused |
| 10 | Validation | ✅ email normalisation, code format, credential size, unknown fields rejected |
| 11 | Security | ✅ [SECURITY.md](SECURITY.md), including the proxy-trust and Google-error fixes |
| 12 | Tests pass | ✅ as above |
| 13 | Regression passes | ✅ Phase 1–3 tests unchanged and passing; landing, onboarding and app screens unchanged apart from the Google button (drawn by Google) |
| 14 | Docs | ✅ this folder; ENVIRONMENT.md, SECRETS.md, MANUAL_WORK_REQUIRED.md updated |
| 15 | No TODO | ✅ none in `backend/` or `frontend/` sources |
| 16 | No production fake-data fallback | ✅ failures surface as errors; nothing falls back to local "accounts" or demo codes |
