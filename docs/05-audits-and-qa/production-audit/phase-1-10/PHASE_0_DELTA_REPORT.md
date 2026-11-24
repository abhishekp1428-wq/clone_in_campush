# Phase 0 Delta Report (before Phase 1–10)

> **Status: historical.** A point-in-time report from 2026-09-24, written at the start of Phase 1. It does not describe the app as it is now. For the current documentation, start at [docs/README.md](../../../README.md).

> Date: 2026-09-24. Compares the Phase 0 audit (`docs/05-audits-and-qa/production-audit/phase-0/`) with the repository as found at the start of Phase 1.

## What changed since Phase 0

| Change | Evidence | Effect on the audit |
|---|---|---|
| The repository moved to another machine and path: `C:\Users\naman\OneDrive\Desktop\Campas-Crush` | working directory | None on findings. Tool versions differ (Node 24.12.0 / npm 11.6.2 here vs 24.11.1 / 11.14.1 at audit time) |
| The uncommitted working tree was committed | commit `ca2c392` "Going to start Backend": 105 files (77 modified + 4 new frontend files + 24 Phase 0 docs) | Closes risk **R-20** (uncommitted work) |
| `frontend/package-lock.json` shows a local diff | `git diff`: `libc` fields removed, `peer: true` fields added | Metadata churn from a different npm version. **No dependency version changed** |
| **Backend stack decision changed by the product owner** | Owner instruction at the start of Phase 1: FastAPI on **Python 3.11.9**, dependencies in a **`.venv`** | Supersedes the Phase 0 recommendation (NestJS + Fastify + Prisma, [20](../phase-0/20_PRODUCTION_BACKEND_ROADMAP.md) §1). Equivalent choices: FastAPI + Uvicorn, SQLAlchemy 2 (async) + Alembic, Pydantic v2 / pydantic-settings, pytest, Ruff, mypy. The modular-monolith module boundaries from Phase 0 still apply, as Python packages |
| Local infrastructure is available | Docker Desktop 29.7.2 (daemon started for this work), `uv` 0.11.6; Python 3.11.9 installed via `uv` into `backend/.venv` | Local PostgreSQL, Redis-compatible store, SMTP catcher and S3-compatible storage can run in containers |

## What stayed the same (re-verified)

| Check | Result |
|---|---|
| `frontend/src` size | 266 files, 33,890 lines (identical to Phase 0) |
| Production bundle | Same chunk hashes as Phase 0 (`AppScreens-Dy0At3zO.js`, `vendor-DPEznA8J.js`), so the source is unchanged |
| `npm run typecheck` / `lint` / `build` | exit 0 / 0 / 0 |
| `npm run test` | exit 1: `Missing script: "test"` (unchanged; G-17) |
| Mocks and local implementations (M-01 … M-56) | All still present (source unchanged) |
| Backend, database, tests, CI, env files | Still absent |

## Stale audit findings

| Finding | Status now |
|---|---|
| R-20 "Uncommitted work lost" | **Resolved** by commit `ca2c392` |
| Phase 0 stack recommendation (NestJS/Fastify/Prisma/Vitest for the backend) | **Superseded** by the owner's FastAPI/Python decision. Every other architecture decision stands (PostgreSQL, Redis/Valkey, S3 + CDN, SES, Rekognition Face Liveness, Razorpay later, modular monolith, REST + OpenAPI) |
| Phase 0 phase numbering (24 phases) | The owner's Phase 1–10 plan re-orders the early phases: 1 foundation, 2 database, 3 configuration, 4 authentication, 5 college verification, 6 liveness, 7 profile + onboarding, 8 media, 9 Discover, 10 likes/quotas. "Frontend contracts" (Phase 0's phase 4) is folded into each phase's frontend integration |

## New findings

| # | Finding | Action |
|---|---|---|
| N-1 | Phase 0 assumed Cognito for email OTP. Cognito has **no official local emulator**, and EMAIL_OTP additionally requires the Essentials plan + SES ([09](../phase-0/09_EXTERNAL_INTEGRATION_MATRIX.md)). The owner requires every milestone to be executable against the **local** backend | Re-evaluated in Phase 4 (see `docs/03-engineering/build-phases/phase-04/README.md`) |
| N-2 | Media processing in Python will use Pillow instead of Sharp | Phase 8 |
| N-3 | The lockfile churn should not be committed on its own; it will be regenerated when frontend dev dependencies are added | Phase 1 |

## Conclusion

The Phase 0 audit remains the source of truth for findings, gaps, rules and IDs (G-xx, M-xx, BR-xx, API ids). Only the backend technology choice and the phase numbering changed.
