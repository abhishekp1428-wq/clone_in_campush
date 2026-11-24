# Phase 3 — Configuration & Environments

> Gate: [DONE.md](DONE.md)

## Read (Phase 0 inputs)
- Phase 0 [17_ENVIRONMENT_AND_SECRET_AUDIT](../../../05-audits-and-qa/production-audit/phase-0/17_ENVIRONMENT_AND_SECRET_AUDIT.md) found:
  - no env files;
  - no config module;
  - no secrets in the repository.

  It proposed Secrets Manager for secrets, typed config, and `.env.example` templates.
- Phase 0 [16](../../../05-audits-and-qa/production-audit/phase-0/16_INFRASTRUCTURE_AND_DEPLOYMENT_AUDIT.md): four environments (local, dev, staging, prod), GitHub Actions with OIDC.

## Plan
1. One validated `Settings` object (`app/core/config.py`) remains the only place that reads the environment. Later phases add their groups there, with small typed views per module.
2. Environment-specific rules enforced at startup: TLS to PostgreSQL and Redis, https origins, no SQL echo, docs off in production.
3. `.env` read from a fixed path (`backend/.env`), local only (gitignored, excluded from the image).
4. Startup log with a **non-secret** configuration summary.
5. Templates with placeholders only: `backend/.env.example`, `frontend/.env.example`.
6. Tests for startup failures, file/env precedence, template hygiene, git ignores, and secrets absent from logs.
7. CI workflow (`.github/workflows/ci.yml`) running the same checks with service containers and no secrets.
8. Documentation: variable reference, environment matrix, secrets policy.

## Implementation

| Item | Where |
|---|---|
| Settings + environment rules + safe summary | `backend/app/core/config.py` |
| Startup summary log | `backend/app/main.py` (`startup` event) |
| Templates | `backend/.env.example`, `frontend/.env.example` |
| Line-ending policy for container files | `.gitattributes` |
| CI | `.github/workflows/ci.yml` |
| Tests | `backend/tests/foundation/test_config.py`, `test_environments.py` |

Documents:
- [ENVIRONMENT.md](ENVIRONMENT.md): **the maintained variable reference.** Every later phase updates it.
- [ENVIRONMENTS.md](ENVIRONMENTS.md): local / development / staging / production matrix.
- [SECRETS.md](SECRETS.md): secrets policy.
- [TESTING.md](TESTING.md)
- [SECURITY.md](SECURITY.md)
- [MANUAL_SETUP.md](MANUAL_SETUP.md)
- [DONE.md](DONE.md)
