# Phase 2 manual setup

Local: `docker compose up -d`, then `.venv\Scripts\alembic upgrade head`. The test database `campus_crush_test` is created automatically by `docker/postgres/init/01-test-database.sql` when the Postgres volume is first created.

Deployed environments (tracked in [MANUAL_WORK_REQUIRED.md](../phase-1-10/MANUAL_WORK_REQUIRED.md)):

| Task | Summary |
|---|---|
| MW-002 | RDS PostgreSQL 17 instance (see Phase 1) |
| MW-006 | Two database roles per environment: `campus_crush_migrator` (owns the schema, used only by the migration task) and `campus_crush_app` (`SELECT/INSERT/UPDATE/DELETE` on `public` and `private`, `USAGE` on both schemas). Both URLs go to Secrets Manager |
