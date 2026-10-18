# Verifying the whole thing locally

Every check the phase gates depend on, in the order to run them. This is what
the 2026-10-17 verification pass ran, and what
`.github/workflows/ci.yml` runs on every push.

## Once, to set the machine up

```powershell
# Docker Desktop must be running first: `docker info` has to succeed, or
# `docker compose` fails with "cannot find the file specified".
cd backend
docker compose up -d          # PostgreSQL, Valkey, Mailpit, RustFS (S3)
docker compose ps             # all four Up

uv sync --frozen              # creates backend/.venv from uv.lock
```

**Install from `uv.lock`, not bare `pip install`.** The lock pins SQLAlchemy
2.0.54. An unpinned install pulls 2.1.x, whose deprecation of
`Result.tuples()` is turned into an error by the project's `filterwarnings` and
produces around 130 failures that are nothing to do with the code.

If `uv` is not on PATH, install it into the venv
(`py -3.11 -m venv .venv`, then `.venv\Scripts\pip install uv`) and call
`.venv\Scripts\uv.exe sync --frozen`.

```powershell
.venv\Scripts\alembic upgrade head
.venv\Scripts\python -m app.cli media setup-local-bucket
cd ..\frontend; npm ci
```

## Backend

```powershell
cd backend
.venv\Scripts\ruff check .                        # lint
.venv\Scripts\ruff format --check .               # formatting
.venv\Scripts\mypy app tests scripts migrations   # strict types
.venv\Scripts\alembic check                       # models match migrations
.venv\Scripts\python -m pytest -q                 # ~12 minutes
.venv\Scripts\python scripts\smoke_boot.py        # the real process boots and stops cleanly
.venv\Scripts\python scripts\export_openapi.py    # then `git diff --exit-code -- openapi/openapi.json`
```

**Do not run two pytest sessions at once.** They share `campus_crush_test` and
collide on `uq_colleges_slug`; the failures look like application bugs and are
not. A half-finished run also leaves rows behind, so re-run
`alembic upgrade head` if a later run starts oddly.

Expected: `752 passed, 1 skipped` (about 13 minutes on a warm machine; the
first run after Docker restarts can take twice that). The skip is the presigned-upload expiry
check, which RustFS cannot enforce — see the test's own docstring.

## Frontend

```powershell
cd frontend
npm run api:types             # then `git diff --exit-code -- src/services/api/schema.gen.ts`
npm run lint
npm run typecheck
npm test                      # vitest: 138 passed
npm run build
```

## End to end, against the real stack

```powershell
cd frontend
npx playwright install msedge   # once
npx playwright test             # 24 specs, one worker
```

Playwright starts its own API on 8010 and Vite on 5174, against
`campus_crush_e2e` and Redis db 14 — so it is safe to run **alongside** pytest,
which uses `campus_crush_test` and db 15. It needs Mailpit (for the sign-in
codes) and RustFS (for photos) from the same compose file.

This is the full journey: join with an emailed code, the live check,
onboarding, photos, Discover, likes, the quota, a match, the Duo, chat,
activities, rooms and realtime between two browsers.

## The e2e suite is load-sensitive

Playwright drives a real browser against a real server, so it is the one suite
whose results depend on how busy the machine is. Observed on this machine:

| Conditions | Result |
|---|---|
| Idle | **24 passed in 6.4 minutes** |
| Running alongside `pytest -q` | **7 failed in 21.1 minutes** |

Every one of those 7 failures was `Test timeout of 60000ms exceeded` or
`element(s) not found` after a wait — not an assertion about a wrong value — and
all 7 passed when re-run on an idle machine. The helper that most of them
failed in says so itself: *"The fake camera can take a while to start when the
machine is busy."*

So: **do not run Playwright and pytest at the same time** on a developer
machine, even though they use separate databases and would not corrupt each
other. If a run is red, check its wall-clock time first — a 20-minute run is
reporting the machine, not the code. CI gives each job its own runner, so this
does not affect it.

## The order that finds problems fastest

1. `alembic check` — catches a model/migration mismatch in seconds. It is what
   would have caught the `VARCHAR(7)` column that made reporting a confession
   impossible.
2. `ruff format --check` and `mypy` — seconds, and nine files were unformatted.
3. `pytest -q` — the twelve minutes that found the liveness rate limit had been
   disabled and the discovery cursor no longer refused a bad value.
4. `smoke_boot.py` — proves the process starts from environment configuration
   and shuts down gracefully, which unit tests cannot.
5. Playwright — proves the screens work against the real server.

## Reading a red result honestly

A failing test here has three possible causes, and they look alike:

| Looks like | Actually is | Tell |
|---|---|---|
| Hundreds of failures across unrelated suites | Wrong dependency versions | `Result.tuples()` or similar deprecation in the trace |
| `duplicate key … uq_colleges_slug` everywhere | Two pytest sessions, or a previous one aborted | Check for another `python` process |
| `relation "…" does not exist` in a TRUNCATE | The database is behind the models | `alembic upgrade head` |

None of those is an application bug. Everything else is.
