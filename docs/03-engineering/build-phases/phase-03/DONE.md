# Phase 3 gate — Configuration & Environments

**Status: COMPLETE** (2026-09-24)

| Gate item | Evidence | Result |
|---|---|---|
| Configuration is centralised | `app/core/config.py` is the only reader of the environment. `grep os.environ app/` finds nothing (the only other read is Alembic's explicit URL option) | ✅ |
| Environment validation works | 75 tests including invalid, missing and deployed-environment rules | ✅ |
| Secrets are not committed | Templates scanned; `.env*` ignored (git check-ignore) | ✅ |
| Application starts under local/test config | Local `.env` (Uvicorn smoke test, container run in Phase 2); test settings in every test | ✅ |
| Production configuration requirements documented | [ENVIRONMENT.md](ENVIRONMENT.md), [ENVIRONMENTS.md](ENVIRONMENTS.md), [SECRETS.md](SECRETS.md), MW-007…MW-009 | ✅ |

## The 16 conditions

| # | Phase 3 |
|---|---|
| 1 Backend | ✅ config rules, safe summary |
| 2 Database | ✅ TLS rule for deployed DB |
| 3 API contract | n/a |
| 4 Frontend | ✅ `frontend/.env.example`; the API origin is configurable |
| 5 Mock replaced | n/a |
| 6–8 States | n/a |
| 9 AuthZ | n/a |
| 10 Validation | ✅ startup validation |
| 11 Security | ✅ [SECURITY.md](SECURITY.md) |
| 12 Tests | ✅ 75 passed |
| 13 Regression | ✅ Phase 1–2 tests pass; frontend unchanged apart from the template |
| 14 Docs | ✅ |
| 15 No TODO | ✅ |
| 16 No fake-data fallback | ✅ |
