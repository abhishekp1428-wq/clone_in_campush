# Campus Crush API

FastAPI modular monolith (Python **3.11.9**) with PostgreSQL, Redis-compatible
cache, and S3-compatible object storage. Production documentation lives in
[`docs/`](../docs/README.md) (start with the map in `docs/README.md`).

## Local development

Prerequisites: [uv](https://docs.astral.sh/uv/) and Docker Desktop.

```powershell
cd backend
uv python install 3.11.9          # once
uv sync                           # creates backend/.venv and installs dependencies
docker compose up -d              # PostgreSQL, Valkey, RustFS (S3)
copy .env.example .env            # then adjust values if needed (never commit .env)
.venv\Scripts\alembic upgrade head
.venv\Scripts\python -m app.cli media setup-local-bucket   # the photo bucket in RustFS
.venv\Scripts\uvicorn app.main:create_app --factory --reload --port 8000
```

The frontend dev server (`npm run dev` in `frontend/`) proxies `/v1` to
`http://localhost:8000`. Sign-in codes are printed in the API's terminal (the
`email_written` line) and kept in `backend/.mail/`. Sign up with
any address at `@mitsgwl.ac.in`; the live check uses the local stand-in.

Discover and Campus are empty until other students exist. To try two-sided features,
sign up a second account: its code is printed the same way.

| URL | What |
|---|---|
| http://localhost:8000/docs | Swagger UI (disabled in production) |
| http://localhost:8000/health/ready | Readiness (database + Redis) |
| http://localhost:9001 | RustFS console (local object storage) |

## Checks

```powershell
.venv\Scripts\ruff check .                 # lint
.venv\Scripts\ruff format --check .        # formatting
.venv\Scripts\mypy app tests scripts migrations  # strict type checking
.venv\Scripts\python -m pytest             # unit + integration tests (needs docker compose up)
.venv\Scripts\python scripts\smoke_boot.py # boots Uvicorn, probes it, stops it gracefully
.venv\Scripts\python scripts\export_openapi.py  # refresh openapi/openapi.json
```

Browser end-to-end tests live in `frontend/` (`npm run test:e2e`); Playwright
starts this API itself through `scripts/serve_e2e.py` on its own database
(`campus_crush_e2e`). See `docs/03-engineering/build-phases/phase-04/TESTING.md`.

## Layout

```
app/
  main.py            application factory (create_app), lifespan
  cli.py             operator commands (colleges, plans, moderation, outbox, media)
  worker.py          photo processing and outbox delivery as their own process
                     (MEDIA_WORKER / OUTBOX_WORKER=external)
  core/              config, logging, errors, middleware, dependencies
  db/                engine/session provider, models, base
  infra/             Redis, object storage, email, the outbox, external providers
  api/v1.py          /v1 router composition
  modules/<domain>/  one package per domain (router, schemas, service, models)
migrations/          Alembic migrations (the only way the schema changes)
tests/               pytest (unit + integration against docker compose services)
scripts/             operational scripts
```
