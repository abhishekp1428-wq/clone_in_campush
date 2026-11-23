# Phase 1 security review

| Question | Answer |
|---|---|
| Can another user access this user's resource? | No user resources exist yet. `/health/*` exposes only "ok/unavailable", never versions or connection strings |
| Can the client modify a server-owned value? | No write endpoints exist |
| Replay / duplication? | Not applicable yet. The conventions reserve `Idempotency-Key` |
| Rate-limit bypass? | Rate limiting arrives with the first abusable endpoint (Phase 4 OTP). Edge limits (WAF) are manual work MW-013 |
| Unauthenticated access? | Only health and docs are public. Docs are disabled in production by default |
| Private fields leaking? | Error bodies never contain exception text, stack traces or submitted values. Logs redact sensitive keys (tested) |
| Privilege escalation? | Not applicable yet |

Controls in place:
- **Security headers:** `nosniff`, `X-Frame-Options: DENY`, strict CSP for JSON, `Referrer-Policy: no-referrer`, COOP, restrictive Permissions-Policy, `Cache-Control: no-store`, and HSTS in staging/production.
- **CORS:** explicit origin allow-list; wildcard rejected at startup; https required when deployed.
- **Request ids:** sanitised. Hostile values are replaced, which prevents header or log injection.
- **Body size limit:** 413 for declared and chunked bodies.
- **Secrets:** `DATABASE_URL` and `REDIS_URL` are `SecretStr` and never printed. `.env` files are gitignored in `backend/.gitignore` (the frontend `.gitignore` already ignores them).
- **Container:** the image runs as a non-root user and ships without dev dependencies or tests.
- **TLS to Redis** is required in staging/production (`rediss://`).
