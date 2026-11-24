# Architecture (backend)

## Shape

A **modular monolith**: one FastAPI application, one deployable image, domain packages with clear ownership.

```
backend/app/
  main.py                 create_app(): config → logging → routers → middleware → lifespan
  core/                   cross-cutting: config, logging, errors, middleware, deps, security
  db/                     engine + session provider, declarative base, models
  infra/                  clients for infrastructure (Redis, object storage, email, providers)
  api/v1.py               the /v1 router that mounts every domain router
  modules/
    health/               liveness + readiness
    auth/                 (Phase 4) OTP, Google, sessions
    colleges/             (Phase 5) colleges, domains, memberships
    verification/         (Phase 6) liveness sessions, verification status
    profiles/             (Phase 7) profile, onboarding, private preferences, usernames
    media/                (Phase 8) uploads, processing, photos
    discovery/            (Phase 9) feed, passes, preferences, blocks, reports
    likes/                (Phase 10) likes, quotas, plans, entitlements, matches
```

Modules are created when their phase starts. No empty modules exist ahead of their phase.

## Module rules
- A module owns its tables. Other modules call its **service functions**, never its tables directly.
  - Exception: read-only joins in the discovery feed query, documented in that module.
- Routers are thin. Validation lives in Pydantic schemas; business rules live in services.
- Response models are explicit per endpoint. No endpoint serialises an ORM object wholesale (a privacy requirement for later phases).
- Cross-cutting concerns live in `core/`, never inside a module.

## Request lifecycle

```mermaid
flowchart LR
  C["Client"] --> RC["RequestContextMiddleware<br/>request id, access log, 500 boundary"]
  RC --> SH["SecurityHeadersMiddleware"]
  SH --> CORS["CORSMiddleware"]
  CORS --> BL["BodySizeLimitMiddleware"]
  BL --> R["Router → dependency injection → handler"]
  R --> S["Service (business rules)"]
  S --> DB[("PostgreSQL")]
  S --> RD[("Redis/Valkey")]
```

## Lifespan and shutdown
- Startup creates the SQLAlchemy async engine (asyncpg) and the Redis client.
  - Both connect lazily, so the process starts even if a dependency is down.
  - Readiness then reports it.
- Shutdown closes the Redis client and disposes the DB pool.
  - Uvicorn stops accepting connections on SIGTERM and waits for in-flight requests (`--timeout-graceful-shutdown 20` in the image).

## Local infrastructure (development/test only)

| Service | Image | Port | Replaced in staging/production by |
|---|---|---|---|
| PostgreSQL 17 | `postgres:17-alpine` | 5432 | Amazon RDS PostgreSQL |
| Valkey 8 (Redis-compatible) | `valkey/valkey:8-alpine` | 6379 | Amazon ElastiCache (Valkey) |
| Mailpit (SMTP capture) | `axllent/mailpit` | 1025 / 8025 | Amazon SES |
| RustFS (S3-compatible) | `rustfs/rustfs` | 9000 / 9001 | Amazon S3 (+ CloudFront) |

These are real servers speaking the production protocols (PostgreSQL, RESP, SMTP, S3). They are not mocks: the same client code talks to the managed services in production.

## Technology

| Concern | Choice |
|---|---|
| Web framework | FastAPI 0.141 on Starlette 1.7, served by Uvicorn |
| Validation | Pydantic 2.13, pydantic-settings |
| Database | PostgreSQL + SQLAlchemy 2.0 (async) + asyncpg; Alembic migrations (Phase 2) |
| Cache / counters | Redis protocol (Valkey locally, ElastiCache in AWS) via redis-py 8 |
| Logging | structlog (JSON) |
| Tests | pytest 9, pytest-asyncio, httpx ASGI transport |
| Quality | Ruff (lint + format), mypy strict |
| Packaging | uv (`pyproject.toml`, `uv.lock`), Python 3.11.9 in `backend/.venv` |

## Frontend integration layer
- `frontend/src/services/api/client.ts` is the only place that calls `fetch`. It provides:
  - the base URL (same origin by default);
  - `credentials: "include"` for the session cookie;
  - an `X-Request-ID` per request;
  - JSON handling;
  - a 15 s timeout;
  - retries for GET, and for requests carrying an `Idempotency-Key`;
  - problem responses mapped to `ApiError`;
  - a 401 listener hook.
- Domain services (Phases 4+) implement the existing service interfaces on top of it.
- In development, Vite proxies `/v1` and `/health` to the API. In production the CDN routes `/v1` to the API, so the app and API share one origin.
