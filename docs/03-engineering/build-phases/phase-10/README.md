# Phase 10: Likes and quotas

Likes, the like quota, plans and matches now live on the server. The app shows the count; it never decides whether a like is allowed.

| What | Details |
|---|---|
| Plans | Free: 7 likes a week. Crush+: ₹29 a week for 25 likes a week. Crush+ Monthly: ₹99 a month for 100 likes a month. They are reference data in the `plans` table (Phase 2 seed, `GET /v1/plans`). The app's display copy in `frontend/src/config/plans.ts` is checked against the table by `backend/tests/likes/test_plan_catalogue.py`. |
| Which plan a student is on | Their active entitlement's plan, otherwise Free. **Payments don't exist yet** (roadmap Phase 20), so an entitlement comes only from an operator grant (`python -m app.cli plans grant`), which is audited. The app says paid plans "open soon" and never pretends to switch. |
| Periods | Server time (UTC). A period lasts 7 days (weekly plans) or 30 days (monthly). It starts with the first like after the previous period ended. A plan change closes the current period, and the next like starts one with the new allowance. The app shows the refill moment in the student's own timezone. See [IMPLEMENTATION.md](IMPLEMENTATION.md#periods-server-time-and-reset). |
| A like | `POST /v1/likes` with an `Idempotency-Key`. One transaction checks, in order: authentication, the key (a replay returns the first answer), whether the person can be seen, an existing pass, and an existing like (liking again is free). Then it spends one like with an atomic conditional update, saves the like, detects a mutual like and creates the match. |
| Race safety | A lock on the student's row serialises their likes: with one like left, ten simultaneous likes spend exactly one. A per-pair lock makes two people liking each other at the same moment one match. `CHECK (used <= allowance)` backs the counter. |
| Out of likes | Outcome `no_likes`: nothing is saved and the person stays in the deck. Passing, viewing and browsing never spend a like. |
| Matches | Created on the server in the like's transaction (one per pair). `GET /v1/matches` lists them, and `POST /v1/matches/{id}/unmatch` ends one for both. **The Duo itself is still on the device**, with the simulated partner the app already discloses. That is the boundary for the Duo phases (roadmap 13–17), tracked as MW-032. |
| Removed | The device's like quota, liked ids and plan (`applyLike`, `likeQuota`, `quotaResetsAt`, `parseLikeQuota`, `choosePlan`), the "switch plan" button that changed plans without payment, and "Payment will be connected in the full version". |

| Document | Contents |
|---|---|
| [IMPLEMENTATION.md](IMPLEMENTATION.md) | The like transaction, period, timezone and reset policy, idempotency, locking, frontend |
| [API.md](API.md) | L1, L3, MA1, MA2 and the plans catalogue |
| [SECURITY.md](SECURITY.md) | Why browser state can't grant likes; authorization; abuse limits |
| [TESTING.md](TESTING.md) | Tests and the E2E milestone |
| [MANUAL_SETUP.md](MANUAL_SETUP.md) | MW-030 (payments), MW-031 (plan grants), MW-032 (the Duo boundary) |
| [MOCK_AUDIT.md](MOCK_AUDIT.md) | What moved to the server, and what is still local |
| [DONE.md](DONE.md) | Gate evidence |
