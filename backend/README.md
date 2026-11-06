# Campus Crush API

FastAPI modular monolith (Python **3.11.9**) with PostgreSQL, Redis-compatible
cache, and S3-compatible object storage. Production documentation lives in
[`docs/production/`](../docs/production/).

## Local development

Prerequisites: [uv](https://docs.astral.sh/uv/) and Docker Desktop.

```powershell
cd backend
uv python install 3.11.9          # once
uv sync                           # creates backend/.venv and installs dependencies
docker compose up -d              # PostgreSQL, Valkey, Mailpit, RustFS (S3)
copy .env.example .env            # then adjust values if needed (never commit .env)
.venv\Scripts\alembic upgrade head
.venv\Scripts\python -m app.cli media setup-local-bucket   # the photo bucket in RustFS
.venv\Scripts\uvicorn app.main:create_app --factory --reload --port 8000
```

The frontend dev server (`npm run dev` in `frontend/`) proxies `/v1` to
`http://localhost:8000`. Sign-in codes arrive in Mailpit (below). Sign up with
any address at `@mitsgwl.ac.in`; the live check uses the local stand-in.

Discover and Campus are empty until other students exist. For demo classmates
(real accounts with processed photos, local and development only):

```powershell
.venv\Scripts\python -m app.cli seed dev          # dev-seed-1..12@mitsgwl.ac.in
.venv\Scripts\python -m app.cli seed remove-dev   # deletes them and their photos
```

Each demo student has a Campus post and has already liked every real student on
the campus, so liking one in Discover makes a match straight away. Run `seed dev`
again after signing up a new student (they get those likes too) or when the feed
is quiet (posts last a day, and an expired one is replaced).

You can sign in as a demo student too: the code arrives in Mailpit.

| URL | What |
|---|---|
| http://localhost:8000/docs | Swagger UI (disabled in production) |
| http://localhost:8000/health/ready | Readiness (database + Redis) |
| http://localhost:8025 | Mailpit: every email the API sends locally |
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
(`campus_crush_e2e`). See `docs/production/phase-04/TESTING.md`.

## Layout

```
app/
  main.py            application factory (create_app), lifespan
  cli.py             operator commands (colleges, plans, moderation, outbox, media, seed)
  worker.py          photo processing and outbox delivery as their own process
                     (MEDIA_WORKER / OUTBOX_WORKER=external)
  dev_seed.py        demo students for local development (refused elsewhere)
  core/              config, logging, errors, middleware, dependencies
  db/                engine/session provider, models, base
  infra/             Redis, object storage, email, the outbox, external providers
  api/v1.py          /v1 router composition
  modules/<domain>/  one package per domain (router, schemas, service, models)
migrations/          Alembic migrations (the only way the schema changes)
tests/               pytest (unit + integration against docker compose services)
scripts/             operational scripts
```
