# Phase 1 gate — Backend Foundation

**Status: COMPLETE** (2026-09-24)

## Gate checklist (Phase 1 specific)

| Gate item | Evidence | Result |
|---|---|---|
| Backend starts successfully | `scripts/smoke_boot.py`: real Uvicorn process, live 200, ready 200 | ✅ |
| Build passes | Backend: Python 3.11.9 environment builds from `uv.lock` (`uv sync`). Frontend: `npm run build` | ✅ |
| Typecheck passes | `mypy app tests` strict: 0 issues. `npm run typecheck`: clean | ✅ |
| Lint passes | `ruff check` + `ruff format --check`: clean. `npm run lint`: clean | ✅ |
| Tests pass | Backend 34/34, frontend 13/13 | ✅ |
| Health / readiness work | `test_readiness.py` (up, DB down, Redis down) + smoke test | ✅ |
| Swagger works | `/openapi.json` + `/docs` tested; `backend/openapi/openapi.json` exported | ✅ |
| Error handling works | 400/404/405/409/413/422/500 tested, no leaks in test or production mode | ✅ |
| No hard-coded production secrets | Secrets are only env vars (`SecretStr`). Compose passwords are local-only values documented as such | ✅ |
| No unexplained architecture warnings | Ruff/mypy clean; pytest runs with DeprecationWarning-as-error for `app.*` | ✅ |

## The 16 phase-completion conditions

| # | Condition | Phase 1 |
|---|---|---|
| 1 | Backend implementation exists | ✅ foundation |
| 2 | Database implementation where required | ✅ provider and readiness (schema is Phase 2) |
| 3 | API contract exists | ✅ OpenAPI + [API_CONVENTIONS.md](API_CONVENTIONS.md) + [ERROR_CONTRACT.md](ERROR_CONTRACT.md) |
| 4 | Frontend integration exists | ✅ `services/api` client + dev proxy |
| 5 | Relevant mock replaced | n/a: the foundation replaces no mock (the first is Phase 4) |
| 6–8 | Loading / empty / error states | ✅ error contract and `ApiError` states (screens adopt them per domain phase) |
| 9 | AuthN/AuthZ enforced | n/a: only public health/docs exist, by design |
| 10 | Validation exists | ✅ config and request validation |
| 11 | Security addressed | ✅ [SECURITY.md](SECURITY.md) |
| 12 | Automated tests pass | ✅ |
| 13 | Regression passes | ✅ frontend typecheck/lint/build/tests |
| 14 | Documentation exists | ✅ this folder |
| 15 | No unresolved TODO | ✅ none in `backend/app`, `frontend/src/services/api` |
| 16 | No silent fallback to fake data | ✅ none exists |

## Mock-removal audit (Phase 1)

No production mock belongs to this phase. The search terms from the brief were run over `backend/`:

| Occurrence | Class |
|---|---|
| Compose service passwords `campus_crush_local_only` / `campus-crush-local-only` | LEGITIMATE (local infrastructure only; never read by deployed config) |
| `tests/**` stubs (`monkeypatch`, stubbed `fetch` in frontend tests) | TEST-ONLY |

## Known manual actions
MW-001 … MW-005 ([MANUAL_WORK_REQUIRED.md](../phase-1-10/MANUAL_WORK_REQUIRED.md)).
