# Phase 10 testing

## Backend (`backend/tests/likes/`, 30 tests)

The signed-in student is real: sign-in, live check, a finished profile and two photos uploaded to RustFS. The many people they like are made straight in the database by `likeable()`: verified, on the campus, finished, with a processed photo. Plans are granted through the operator functions.

| File | What it proves |
|---|---|
| `test_quota.py` | **Plans**: the catalogue is Free 7/week, Crush+ ₹29 25/week, Crush+ Monthly ₹99 100/month. **Free**: 7 likes, then the 8th is `no_likes` with `remaining` 0. **Crush+**: 25. **Crush+ Monthly**: 100 over a 30-day period, then `no_likes`. **Pass and view are free**: the feed, a profile view, the count and three passes leave 7 likes and open no period. **Reset**: once `period_end` passes, the next like opens a new period with the full allowance. **Plan change**: after Free is used up, a Crush+ grant starts a new period with 25, and revoking it goes back to Free. **Simultaneous**: 10 likes at once with one left spend exactly one, save exactly one like, and never go below 0 |
| `test_likes.py` | **Unauthorized**: 401 without a session, 403 before the live check, `profile_required` without a profile. **Retries**: the same key returns the first answer and spends once, including two requests racing with one key. **Keys**: required, format-checked, and bound to the person (`idempotency_key_reused`). **Duplicate**: liking again costs nothing. **Invalid or blocked candidates**: another campus, blocked either way, suspended, self and an unknown id are all `404`, and nothing is spent. **Already acted**: a passed person is `409 already_passed` until the pass is undone. A like ends the chance to undo. **Mutual like**: a match (outcome, id, one row), it leaves "Likes you", both see it in `GET /v1/matches` with shared context, and a repeat reports the same match for free. **Liking each other at the same moment** (three pairs): exactly one match, never a deadlock. **Unmatch**: ends it for both; an outsider gets 404; it's idempotent. **At zero**: nothing is saved |
| `test_plans.py` | **Plan state**: Free by default, a grant switches the plan, an expired grant falls back to Free, revoke works, and each is audited. **Grant validation**: unknown account, a non-paid or unknown plan, days outside 1–366. The CLI parses `plans grant/revoke/show` |
| `test_limits.py` | The matches list pages (keyset, newest first, nobody twice). A tampered or foreign cursor is `400 cursor_invalid`. Like requests are rate limited (`429` with `Retry-After`). A student's expired idempotency keys are deleted by their next like |
| `test_plan_catalogue.py` | `frontend/src/config/plans.ts` (ids, names, prices, likes, period, quota copy) equals the server's `plans` table |

The race test was run before the locking fix: it deadlocked in Postgres (`DeadlockDetectedError` inserting the like). With only `FOR NO KEY UPDATE`, it returned `liked` twice and made no match. Both parts of the fix are needed, and the test catches each.

## Frontend

| File | What it proves |
|---|---|
| `services/likes/HttpLikesService.test.ts` | A like sends the public id with a fresh key per tap. A retry after a `503` reuses the tap's key. `no_likes` maps to `noLikes`, and `matched` carries the match id. Refusals surface as errors (`already_passed`). Every page of matches is read (the cursor is followed). The quota maps to epoch ms. Unmatch by id |
| `state/persistence.test.ts` | An old build's stored likes, quota and plan are dropped, and a stored plan only marks the plan step as done |

## End to end: the Phase 10 milestone (`e2e/likes.spec.ts`)

Nine students on the spec's own campus (`e2e-likes.ac.in`). Bob and seven others are made through the real API (email code from Mailpit, live check, two real photos, onboarding) by `e2e/support/students.ts`. Alice is the test's own page, so any console error fails the test.

1. Bob (his own browser) sees 7 likes, likes Alice (first in his deck), and sees 6.
2. Alice sees 7 likes. Bob is first in her deck, she likes him, and the **Match Moment** ("You matched.") shows. The server made the match.
3. Six more likes, one at a time: the counter follows the server (5, 4, … "No likes left").
4. The 8th: "Like (no likes left)" opens "You're out of likes for now.", and the card stays.
5. **Around the app**: a direct `POST /v1/likes` for the next person answers `no_likes`, `used 7`, `remaining 0`, and they are still in the feed (nothing saved).
6. **Browser state can't grant likes**: `localStorage.clear()` and a reload still show "No likes left".
7. Both Alice's and Bob's Matches show the match.
