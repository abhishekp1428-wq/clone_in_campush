# Phase 2 testing

Database tests run against the real PostgreSQL in Docker (`campus_crush_test`). The session fixture `migrated_database` rebuilds it from migrations (downgrade base → upgrade head) before any database test runs.

| Test | Proves |
|---|---|
| `test_migrations.py::test_migrations_match_models` | `alembic check`: models and migrations are identical (no hidden drift) |
| `test_migrations.py::test_schema_round_trip` | Downgrade removes every table and the `private` schema; upgrade recreates 26 public + 2 private tables (migration from empty) |
| `test_migrations.py::test_plan_reference_data` | Plans are exactly Free 0/7/week, Crush+ 2900/25/week, Crush+ Monthly 9900/100/month |
| `test_constraints.py` | Unique lower-case email; lower-case college domains; one like per direction, never self; ordered unique match pairs; `used <= allowance`; passes/blocks not self; unique auth identity; enum CHECK rejects unknown values; a red-flag row has exactly one value; user deletion cascades (sessions, likes, red flags, drafts, selections) without touching others; deferred photo-position uniqueness allows a swap and still rejects duplicates; one processing job per asset; **3 concurrent identical likes → exactly 1 commits** |
| `test_privacy.py` | Private tables are in `private`; public profile tables have no private columns; **only allow-listed modules import the private models** (AST scan of `app/`); no public column mentions red flags (`information_schema`) |
| `test_ids.py` | UUIDv7 version/variant, time order, uniqueness over 10,000 ids |
| `test_seeding.py` | Dev seed allowed in local/development; refused in test/staging/production |

Result at the end of Phase 2: **61 passed** (Phase 1 + Phase 2).
- Ruff: clean.
- Format: clean.
- mypy strict (`app`, `tests`, `migrations`): clean.
- `alembic check`: no drift.
