# Phase 10 gate: likes and quotas

**Status: COMPLETE** (2026-09-25). Buying a plan waits for payments (MW-030). The Duo a match opens is still the local preview (MW-032, which blocks public launch).

| Gate item | Evidence | Result |
|---|---|---|
| Browser state can't grant likes | The device stores no count, liked ids or plan. The E2E clears `localStorage` at zero and still sees "No likes left", and a direct API like at zero is `no_likes` with nothing saved | ✅ |
| Server-authoritative likes | Every like is `POST /v1/likes`, decided in one transaction. The plan comes from entitlements (operator grants only). The app's display copy is checked against the server's table | ✅ |
| Concurrency safe | Ten simultaneous likes with one left: exactly one. The same key racing itself: one spend. Two people liking each other at once: one match, no deadlock (reproduced as a Postgres deadlock before the fix) | ✅ |
| Persistence is real | `quota_periods`, `likes`, `matches`, `entitlements` and `idempotency_keys` in PostgreSQL. The E2E's match survives a storage wipe and shows for both students | ✅ |
| No mock quota | `applyLike`, `likedIds`, `likeQuota` state, `quotaResetsAt`, `parseLikeQuota`, `choosePlan` and the payment-less plan switch are deleted ([MOCK_AUDIT.md](MOCK_AUDIT.md)) | ✅ |
| Plan values verified | Free 7/week, Crush+ ₹29 25/week, Crush+ Monthly ₹99 100/month: the Phase 2 seed, `GET /v1/plans`, `config/plans.ts` and Phase 0 BR-21 agree (`test_plan_catalogue.py`, `test_the_plans_are_the_products`) | ✅ |
| Period policy documented | Server UTC, rolling 7 or 30 days from the first like, reset on the next like after the end, a plan change starts a new period ([IMPLEMENTATION.md](IMPLEMENTATION.md#periods-server-time-and-reset)) | ✅ |
| The brief's tests | Free 7 then the 8th refused, 25 weekly, 100 monthly, pass and view don't consume, reset, simultaneous, duplicate, unauthorized, invalid candidate, blocked, already acted, plan state lookup ([TESTING.md](TESTING.md)) | ✅ |
| E2E milestone | `e2e/likes.spec.ts`: 7 likes, the 8th refused by the server, a mutual like shows the Match Moment, and both see the match | ✅ |

## Checks run

| Check | Result |
|---|---|
| ruff, ruff format, mypy strict (160 files) | clean |
| pytest | **545 passed** (was 515) |
| Alembic check (models = migrations; no new migration this phase) | clean |
| Smoke boot | pass |
| eslint, `tsc -b`, `vite build` | clean |
| Vitest | **80 passed** (was 73) |
| Playwright (Edge, hermetic, real stack) | **18 passed** (new milestone `likes.spec.ts`) |
| OpenAPI export + generated types | regenerated (40 paths) |

## The 16 conditions

| # | Condition | Phase 10 |
|---|---|---|
| 1 | Backend | ✅ `likes` module: plans, effective plan, periods, the like transaction, idempotency, matches, unmatch, operator grants |
| 2 | Database | ✅ Phase 2 tables (`plans`, `entitlements`, `quota_periods`, `likes`, `matches`, `idempotency_keys`), with `CHECK (used <= allowance)` and the ordered-pair unique match |
| 3 | API contract | ✅ [API.md](API.md), OpenAPI, generated types |
| 4 | Frontend | ✅ Discover, Matches (likes you, like back, matches list), the likes counter and sheet, Plan, Profile, onboarding's plan step |
| 5 | Mock replaced | ✅ the local quota, liked ids, local matching, the plan switch without payment |
| 6 | Loading states | ✅ "Checking your likes…" (sheet, Plan, Profile) and "Likes" in the header until the server answers. The like in flight is hidden from refills |
| 7 | Empty states | ✅ no matches (the existing Matches empty state); at zero, "You're out of likes for now." with the refill day |
| 8 | Error states | ✅ a failed like puts the card back with a toast (Discover and Likes you). `already_passed` and `profile_not_found` surface as errors. A failed quota fetch is retried every 15 s. A failed matches refresh keeps what's shown, and a refresh never ends a Duo made while it was in flight |
| 9 | AuthN / AuthZ | ✅ verified student (plus a finished profile to like or list matches); public ids only; unmatch only by its two people (`404` otherwise) |
| 10 | Validation | ✅ idempotency key format, UUID public ids, `extra="forbid"` bodies, grant plan and days, cursor length and integrity |
| 11 | Security | ✅ [SECURITY.md](SECURITY.md) |
| 12 | Tests | ✅ |
| 13 | Regression | ✅ every earlier suite, and the onboarding and photo E2Es still choose Free |
| 14 | Docs | ✅ this folder, MW-030 to MW-032. The manual-work register's table is joined again (blank lines had split it after MW-005) |
| 15 | No TODO | ✅ |
| 16 | No fake-data fallback | ✅ a failed quota shows "Checking your likes…", never a local count, and a failed like never pretends to succeed |
