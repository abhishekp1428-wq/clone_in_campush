# Phase 1 — Backend Foundation

> Status: see [01_PHASE_COMPLETE.md](01_PHASE_COMPLETE.md).

## Read (Phase 0 inputs)
- The repository had **no backend, no tests, no env configuration, no CI** (Phase 0 [01](../../../05-audits-and-qa/production-audit/phase-0/01_REPOSITORY_INVENTORY.md), G-01, G-16, G-17).
- Error states in the frontend are missing everywhere (G-21). The API needs a stable error contract the UI can map to states.
- Stack: the product owner chose **FastAPI on Python 3.11.9** (dependencies in `backend/.venv`) instead of Phase 0's NestJS proposal ([delta report](../../../05-audits-and-qa/production-audit/phase-1-10/PHASE_0_DELTA_REPORT.md)).

## Plan
1. Python project (`pyproject.toml`, `uv.lock`, pinned Python 3.11.9, `.venv`).
2. Local infrastructure with Docker Compose: PostgreSQL 17, Valkey 8, Mailpit, RustFS (S3-compatible).
3. Application factory with lifespan-managed DB and Redis pools (graceful shutdown).
4. Typed configuration with startup validation.
5. Structured JSON logging with redaction and request ids.
6. Problem-details error contract and handlers (400/401/403/404/405/409/413/422/429/500/503).
7. Middleware: request context + error boundary, security headers, body size limit, CORS.
8. `/health/live`, `/health/ready`, `/v1` router, OpenAPI/Swagger (off in production).
9. Tests (unit + integration), Ruff, mypy strict, boot smoke test, Dockerfile.
10. Frontend: one typed API client (errors, retries, timeouts, request ids), the dev proxy, and Vitest with the first regression tests.

## What was built

| Area | Where |
|---|---|
| App factory, lifespan, middleware order | `backend/app/main.py` |
| Configuration | `backend/app/core/config.py` |
| Logging (structlog JSON, redaction) | `backend/app/core/logging.py` |
| Error contract | `backend/app/core/errors.py` |
| Middleware | `backend/app/core/middleware.py` |
| DB provider (SQLAlchemy async + asyncpg) | `backend/app/db/database.py` |
| Redis provider | `backend/app/infra/redis.py` |
| Health | `backend/app/modules/health/router.py` |
| Dependencies | `backend/app/core/deps.py` |
| Local infrastructure | `backend/docker-compose.yml` |
| Production image | `backend/Dockerfile` |
| Scripts | `backend/scripts/smoke_boot.py`, `export_openapi.py` |
| Frontend API client | `frontend/src/services/api/` |
| Frontend dev proxy | `frontend/vite.config.ts` |
| Frontend tests | `frontend/vitest.config.ts`, `src/**/*.test.ts` |

Documents in this folder:
- [ARCHITECTURE.md](ARCHITECTURE.md)
- [API_CONVENTIONS.md](API_CONVENTIONS.md)
- [ERROR_CONTRACT.md](ERROR_CONTRACT.md)
- [ENVIRONMENT_REFERENCE.md](ENVIRONMENT_REFERENCE.md)
- [TESTING.md](TESTING.md)
- [SECURITY.md](SECURITY.md)
- [MANUAL_SETUP.md](MANUAL_SETUP.md)
- [01_PHASE_COMPLETE.md](01_PHASE_COMPLETE.md)
