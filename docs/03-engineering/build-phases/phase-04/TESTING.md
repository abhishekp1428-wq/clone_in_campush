# Phase 4 testing

Everything runs against the real local services (`docker compose up -d` in `backend/`). Nothing on the sign-in path is stubbed except where noted. The two stand-ins are an in-memory email sender for fast backend tests, with the real SMTP path covered separately, and a local Google signing key that replaces Google's published certificates.

## Backend: pytest (184 tests)

```powershell
cd backend
.venv\Scripts\python -m pytest -q
```

| File | Covers |
|---|---|
| `tests/auth/test_email_otp.py` | Issue, verify, resend, expiry, attempt cap, locked challenges, invalidation, malformed codes, suspended accounts, per-email and per-IP limits, and no codes, tokens or emails in DEBUG logs |
| `tests/auth/test_sessions.py` | 401 without a session; forged, expired and revoked cookies; sliding refresh; logout (server revocation, cookie cleared, replay refused, only this browser); cookie attributes locally and when deployed |
| `tests/auth/test_origin.py` | Missing, foreign and look-alike `Origin`; `Referer` fallback; safe methods; CORS preflight |
| `tests/auth/test_google.py` | Real `google-auth` verification with a locally generated RSA key and certificate served by a fake certificate transport: valid token; wrong audience, issuer, expiry or key; garbage; unverified email; identity-linking conflicts; Google outage; disabled configuration |
| `tests/auth/test_email_transport.py` | SMTP delivery into **Mailpit** (read back through its API); SMTP failure; SES v2 request shape and errors through botocore's `Stubber`; **full sign-in with the code read from Mailpit** |
| `tests/foundation/test_proxy_headers.py` | Client IP comes from the load balancer, not the client; the Dockerfile never trusts `*` |

## Frontend: Vitest (35 tests)

```powershell
cd frontend
npm test
```

| File | Covers |
|---|---|
| `services/auth/httpServices.test.ts` | Endpoints, bodies, timer conversion, error codes |
| `components/signup/OtpStep.test.tsx` | Right code; wrong code (attempts left); expired then resend; locked then start over; offline; server cooldown |
| `app/session.test.tsx` | Real `AppProvider` + guards: signed out → Welcome; no profile → onboarding; another student's saved state is never loaded; 401 → signed out; API down → retry screen, then recovery |
| `state/persistence.test.ts` | Per-user state and drafts are kept apart; retired prototype keys are removed; developer reset |

## Browser end to end: Playwright + Microsoft Edge (8 tests)

```powershell
cd frontend
npm run test:e2e
```

Playwright starts its own API on port 8010 (`backend/scripts/serve_e2e.py`, database `campus_crush_e2e`, Valkey db 14) and a Vite server on 5174. Every test fails on any browser console error, unless the test declares an expected HTTP status. The codes are read from Mailpit.

| Test | Proves |
|---|---|
| A new student joins with an emailed code and stays signed in | Real email → code → session; the cookie is `HttpOnly` + `Lax` and invisible to page JavaScript; survives a reload and a browser restart |
| A wrong code says how many tries are left | Server attempt counting shown in the UI |
| An address outside the campus domain is refused | No email is sent |
| Google sign-in is hidden when the server hasn't enabled it | Server-driven configuration |
| Signed-out visitors can't open app screens | Guards |
| Logging in with an address that has no account carries on into joining | Login → new account → sign-up resumes after the email step |
| A returning student logs in and gets their profile back; logging out ends the session | Logout revokes server-side (a replayed cookie is refused); a fresh code logs back in, straight to Discover |
| When the session cookie is gone, the app asks them to sign in again | Expired or missing session |

**Existing Docker volumes:** `campus_crush_e2e` is created by the init script only on a *new* volume. On an older one, create it once:

```powershell
docker exec campus-crush-postgres-1 psql -U campus_crush -d postgres -c "CREATE DATABASE campus_crush_e2e OWNER campus_crush"
```

CI runs all three suites (`.github/workflows/ci.yml`): the E2E job uses Postgres, Valkey and Mailpit service containers and installs Edge with `npx playwright install --with-deps msedge`.
