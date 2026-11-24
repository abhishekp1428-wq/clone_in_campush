# Phase 6 gate — Human (liveness) verification

**Status: COMPLETE** (2026-09-25). A live Rekognition check needs the AWS setup in MW-018. It is part of staging acceptance; nothing in the code path is simulated outside local and test.

| Gate item | Evidence | Result |
|---|---|---|
| Liveness is no longer simulated in production runtime | `MockLivenessService` and the blink script removed; `local_dev` refused outside local and test | ✅ |
| The server is authoritative | The API fetches the provider's verdict itself, applies the threshold and records it; `humanVerified` comes only from the server | ✅ |
| Failure states are handled | Unsupported device, camera denied, not passed, expired, in progress, network or provider failure, daily limit | ✅ |
| Provider credentials are externalized | Task role plus assumed client role (MW-018); no keys; browser credentials scoped to one action for 15 minutes | ✅ |
| Replay, reuse, forgery, cross-user | Tests listed in [SECURITY.md](SECURITY.md) | ✅ |
| E2E milestone after Phase 6 (auth → college → liveness) | `e2e/verification.spec.ts` against the real API, database, Valkey and Mailpit | ✅ |

## Checks run

| Check | Result |
|---|---|
| ruff, mypy strict (101 files) | clean |
| pytest | **262 passed** |
| eslint, `tsc -b` | clean |
| Vitest | **45 passed** |
| Build | the liveness chunk is lazy; the first page downloads about 300 KB of JS (was about 470 KB) |
| Playwright (Edge, fake camera, hermetic) | **12 passed**, no console errors |
| `npm audit --omit=dev` | only the known `react-router` 6 advisory (Phase 4 SECURITY.md); none from the new packages |

## The 16 conditions

| # | Condition | Phase 6 |
|---|---|---|
| 1 | Backend | ✅ verification module, providers |
| 2 | Database | ✅ `liveness_sessions`, `users.human_verified_at` (Phase 2 schema) |
| 3 | API contract | ✅ [API.md](API.md), OpenAPI, generated types |
| 4 | Frontend | ✅ camera step, guard, resume logic |
| 5 | Mock replaced | ✅ |
| 6 | Loading states | ✅ preparing, AWS component loading, checking |
| 7 | Empty states | ✅ n/a (no lists) |
| 8 | Error states | ✅ all listed above |
| 9 | AuthN / AuthZ | ✅ member-only endpoints; sessions bound to their owner |
| 10 | Validation | ✅ UUID path ids; the provider's own validation; config validation |
| 11 | Security | ✅ [SECURITY.md](SECURITY.md) |
| 12 | Tests | ✅ |
| 13 | Regression | ✅ all earlier suites pass; the E2E specs now pass through the check |
| 14 | Docs | ✅ this folder, ENVIRONMENT.md, MW-016 and MW-018 to MW-020, Privacy page |
| 15 | No TODO | ✅ |
| 16 | No fake-data fallback | ✅ provider errors surface as retryable errors; nothing passes by default outside local and test |
