# Phase 1–10: final cross-phase regression

Every check below ran on 2026-09-25 and 26, after Phase 10 and the final pass, against
the real local stack: FastAPI on Python 3.11.9, PostgreSQL 17, Valkey, Mailpit,
RustFS, and the Vite app in Microsoft Edge. Nothing is stubbed in the browser
tests except external images, which get a 1×1 PNG so a test never depends on
the internet.

## The whole journey, in one test

`frontend/e2e/journey.spec.ts` (new in the final pass) runs one student through
every phase, on a campus of its own:

| Step | Phase | What the test does and checks |
|---|---|---|
| Landing | — | `/` shows the landing page. **Join Campus Crush** opens sign-up |
| Authentication | 4 | College email → a real code from Mailpit → "Your campus account is verified." |
| College verification | 5 | The address's domain is a campus the server knows (the spec's own) |
| Liveness | 6 | The server's live-check session and decision (local provider) |
| Onboarding | 7 | All 16 questions through the UI |
| Photos | 8 | Two JPEGs uploaded to RustFS and processed by the server |
| Profile and plan step | 7, 10 | Celebration → "Start free" → Discover |
| Discover: empty | 9 | "No one here yet." (no bundled profile, no error) |
| Discover: people | 9 | Two classmates join (through the real API); a card with the server's reasons |
| Filters | 9 | Preferences → Civil → Save → "No one fits these filters right now." → Clear filters |
| Pass | 9 | The first card leaves; the other is on top |
| Like, with the network down | 10 | `/v1/likes` fails → "Couldn't send that like", the card is put back, still 7 likes |
| Retry | 10 | Back online → Like → "6 likes left" → "You're all caught up." |
| Reload | 9, 10 | Same count and deck after a reload |
| Browser reopen | 4, 10 | A new browser with the saved cookies → Profile shows "Free · 6 of 7 likes left this week" |

## The brief's scenarios

| Scenario | Covered by |
|---|---|
| New user | `journey.spec.ts`; `auth.spec.ts` "a new student joins with an emailed code and stays signed in" |
| Returning user | `auth.spec.ts` "a returning student logs in and gets their profile back; logging out ends the session" |
| Invalid user | `auth.spec.ts` "the server refuses an address outside the campus domains; no email is sent", "a wrong code says how many tries are left; the right one still works"; pytest `tests/auth` (expired, reused and brute-forced codes, rate limits) |
| Unauthorized access | `auth.spec.ts` "signed-out visitors can't open app screens"; `verification.spec.ts` "onboarding stays closed until the server records a passed human check"; pytest: every module's 401/403 tests (profiles, media, discovery, likes), other students' resources are `404` |
| Expired session | `auth.spec.ts` "when the session cookie is gone, the app asks them to sign in again"; pytest `test_expired_sessions_are_refused`, `test_activity_slides_the_expiry_forward` |
| Verification failure | `verification.spec.ts` "a refused camera explains how to allow it", "a verified student can't start another check"; pytest `tests/verification` (failed, expired, low-confidence and foreign sessions) |
| Onboarding interruption | `onboarding.spec.ts` "onboarding resumes where the student stopped, even on another device" |
| Photo failure | `photos.spec.ts`: a file that isn't a photo is refused ("We couldn't open that photo…"); pytest `tests/media` (bad signatures, decompression bombs, moderation refusals, missing uploads) |
| Discover empty state | `journey.spec.ts` (none, filtered, exhausted); `discover.spec.ts` ("You're all caught up." after a block) |
| Quota exhausted | `likes.spec.ts`: 7 likes, the 8th refused by the server, even through a direct API call and after clearing storage |
| Network failure | `journey.spec.ts` (a like with the network down puts the card back and spends nothing); Vitest `services/api/client.test.ts` (network errors are retryable and described) |
| Retry | `journey.spec.ts` (the like succeeds once back online); `HttpLikesService.test.ts` (a retry reuses the tap's idempotency key); `auth.spec.ts` (the right code after a wrong one) |
| Reload | `discover.spec.ts` (undo and passes survive a reload), `photos.spec.ts` (order across a reload), `onboarding.spec.ts`, `likes.spec.ts`, `journey.spec.ts` |
| Browser reopen | `onboarding.spec.ts` ("close the browser and come back"), `journey.spec.ts` |

## Earlier phases after later ones

- **Phase 4 auth** still passes all nine specs after Phases 7–10 changed the
  session, profile and app state.
- **Phase 7 onboarding** and **Phase 8 photos** still pass after Phase 10
  changed the plan step: "Start free" and the Free card are unchanged.
- **Phase 9 Discover** still passes after Phase 10 moved likes to the server
  and changed the deck's hidden set to "likes in flight".
- Backend: the full pytest suite runs every earlier phase's tests on each run,
  and the migrations rebuild from base in the suite.

## Results

| Check | Result |
|---|---|
| ruff, ruff format, mypy strict (backend) | clean |
| pytest | **549 passed** |
| Alembic check | clean (models = migrations) |
| Smoke boot (real Uvicorn start, readiness, worker, graceful stop) | pass |
| eslint, `tsc -b`, `vite build` | clean |
| Vitest | **80 passed** (14 files) |
| Playwright (Edge, real stack) | **19 passed** (auth 9, discover 1, journey 1, likes 1, onboarding 3, photos 1, verification 3). The full run found the locator problem in the last row below; after the fix, the auth spec passed 9 of 9 |

## Found and fixed during the final regression and audit

| Problem | Fix |
|---|---|
| Two students liking each other at the same moment deadlocked in PostgreSQL (each held its own row and needed the other's for the foreign key), and without the deadlock neither saw the other's like, so no match was made | `FOR NO KEY UPDATE` on the student's row plus a per-pair advisory lock; a pytest reproduces both failures and passes (Phase 10) |
| `GET /v1/matches` stopped at 100, so a heavy user's older Duos would have been ended on the device | Keyset pages with an owner-bound cursor; the app reads every page |
| A matches refresh in flight could end a Duo made by a like-back a moment earlier | The refresh leaves alone Duos created after it was asked for |
| A failed quota fetch left "Checking your likes…" forever | Retried every 15 s |
| Privacy said likes, passes and matches lived only in the browser; Help said a like was invisible to its recipient and that plans could be switched | Both pages corrected |
| Settings showed "Developer: … erase all demo data" and "A design prototype" to every student | "This device: clear Duos on this device / log out and clear this device"; the footer and version line no longer say prototype |
| The promised `python -m app.cli seed dev` didn't exist | Built, refused outside local and development, with `seed remove-dev` |
| The manual-work register's table was split after MW-005, so most rows didn't render | Joined |
| The frontend README, AGENTS.md and ARCHITECTURE.md still described a frontend-only prototype (demo code 123456, local accounts, `photoStore`) | Rewritten for the real stack |
| After the Settings relabel, `auth.spec.ts`'s "Log out" locator also matched "log out and clear this device" (names match case-insensitive substrings) | The spec asks for the exact name |
