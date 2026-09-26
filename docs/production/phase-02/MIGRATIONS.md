# Migrations and seeds

## Rules
- **Every schema change is an Alembic migration** in `backend/migrations/versions/`. Nobody edits a database schema by hand, in any environment.
- New migration:
  1. `.venv\Scripts\alembic revision --autogenerate -m "<what>"`.
  2. **Read and edit it**: autogenerate misses schema creation, data changes and renames.
  3. Run `.venv\Scripts\alembic check`: it must report *No new upgrade operations detected*.
- Tests rebuild the test database from migrations on every run (downgrade to base, then upgrade to head) and run `alembic check`, so drift between models and migrations fails CI.

## Order

| # | Revision | File | Contents |
|---|---|---|---|
| 1 | `f342c288268b` | `20260924_0001_initial_schema.py` | `private` schema, all Phase 1–10 tables, plans reference rows |

## Applying
- **Local:** `.venv\Scripts\alembic upgrade head` (reads `DATABASE_URL` from `backend/.env`).
- **Staging/production:** a one-off task from the same image before the new API version receives traffic: `alembic upgrade head`. The deploy job runs it (MW-008 in Phase 3). Migrations must be **backwards compatible** with the currently running API version (expand → deploy → contract):
  - add columns as nullable or with defaults;
  - never rename or drop a column in the same release that stops using it.

## Rollback considerations
- `alembic downgrade -1` exists for every revision and is tested for the initial one (`downgrade base` → `upgrade head` round-trip in the suite).
- In production, **prefer roll-forward**: a new migration that reverses the change. Downgrades that drop tables or columns lose data.
- Take a snapshot (RDS automated backup + manual snapshot) before any migration that drops or rewrites data.
- Downgrading the initial revision drops every table and the `private` schema. **Never run it against production.**

## Seed strategy

| Kind | What | How | Environments |
|---|---|---|---|
| Reference data | Plans (Free ₹0 7/week, Crush+ ₹29 25/week, Crush+ Monthly ₹99 100/month) | In the migration (`op.bulk_insert`) | all |
| College configuration | Colleges and their email domains (the launch college is in migration `5b0c8e1d2a47`) | Operator commands `python -m app.cli colleges add` / `add-domain` (Phase 5): real configuration, not demo data | all (per environment, manual task) |
| Development seed data | Demo students with processed photos on a campus, for trying Discover locally | `python -m app.cli seed dev [--count 8] [--college mits-gwalior]`; `seed remove-dev` deletes them (`app/dev_seed.py`, added in the Phase 1–10 final pass) | **local, development only**. `app/db/seeding.py` refuses (raises) in test, staging and production |
| Test fixtures | Rows a test needs | `tests/db/factories.py` and per-test helpers; all non-reference tables are truncated after each test | test database `campus_crush_test` only |

Development profiles can therefore never appear in production:
- no production code path creates them;
- the seed command refuses to run there;
- the seed rows are marked as seed data: every demo account's address starts with the reserved `dev-seed-`, and its photos' moderation record says `dev_seed` (never moderated).
