# Phase 1 testing

## Backend (`backend/`, pytest)

| Test file | Covers |
|---|---|
| `tests/foundation/test_config.py` | Valid config; missing `DATABASE_URL`/`APP_ENV` fail; invalid env, driver, Redis scheme, wildcard/malformed origins, log level, body limit fail; comma-separated origins; production requires https origins + TLS Redis; secrets never rendered |
| `tests/foundation/test_http.py` | Boot + `/health/live` without auth; malformed JSON → 400; validation → 422 with fields (values not echoed); `AppError` codes kept; 404/405 problems; unhandled error → 500 with no leak (test and production modes); request id echo/generation/sanitising (no header injection); security headers; HSTS only when deployed; CORS allow-list (preflight + simple); body limit (declared + chunked); OpenAPI generated; docs off in production; graceful shutdown disposes the DB pool and closes Redis |
| `tests/foundation/test_readiness.py` (integration) | Ready with real PostgreSQL + Valkey; 503 with `database: unavailable` when the DB is unreachable (live stays 200); 503 with `redis: unavailable` when Redis is unreachable |
| `tests/foundation/test_logging.py` | Redaction of OTP, passwords, tokens, red flags, birth dates, nested auth headers; end-to-end JSON logs contain no secret values; stdlib logs are also JSON |
| `scripts/smoke_boot.py` | Real Uvicorn process: live 200, ready 200 (DB + Redis), OpenAPI 200, stop signal runs shutdown hooks (`shutdown_complete`) |

Results at the end of Phase 1:
- `pytest`: **34 passed**.
- `ruff check`: clean.
- `ruff format --check`: clean.
- `mypy app tests` (strict): clean.
- Smoke test: PASS.

## Frontend (`frontend/`, Vitest)

| Test file | Covers |
|---|---|
| `src/services/api/client.test.ts` | JSON + cookies + request id + idempotency header; problem → `ApiError` (code, fields, requestId); 401 listener; network error; GET retry after 503 but no POST retry without an idempotency key; timeout; caller abort; non-problem 5xx bodies never exposed |
| `src/lib/username.test.ts` | Handle sanitising, shape rules, deterministic suggestions (regression baseline) |
| `src/lib/confessions.test.ts` | Length limits and the identifying-content guard (regression baseline) |

Results:
- `npm test`: **13 passed**.
- `npm run typecheck`: clean.
- `npm run lint`: clean.
- `npm run build`: passes.

## Commands

```powershell
cd backend;  docker compose up -d; .venv\Scripts\python -m pytest; .venv\Scripts\ruff check .; .venv\Scripts\mypy app tests
cd frontend; npm test; npm run typecheck; npm run lint; npm run build
```
