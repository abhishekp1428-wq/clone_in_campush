# Phase 16: Done

Checked on 2026-10-17.

## The 22 conditions

| # | Condition | Status |
|---|---|---|
| 1 | Backend implementation | Done: `moments.timeline`, `service.moments_page`, `GET /v1/duos/{id}/moments` |
| 2 | Database persistence correct | Done: `duo_moments`, one row per `(match_id, source_key)`; no schema change needed |
| 3 | API contract defined | Done: [API.md](API.md); in OpenAPI (90 paths) |
| 4 | Frontend integration real | Done: `duoService.moments()`, `withServerMoments`, loaded in `loadActivities` |
| 5 | Realtime where required | Not required: the wall is read on open and after a reconnect; no event exists for it and the UI does not promise one |
| 6 | Authentication enforced | Done: `CurrentStudentDep` |
| 7 | Authorization enforced | Done: `member_duo`; a non-member gets 404 |
| 8 | Validation | Done: `limit` 1–100, `before` a datetime |
| 9 | Error states | Done: the Duo home keeps what it has and the screens retry; a failed history does not fail the Duo |
| 10 | Loading states | Done: `contentLoading` on the Duo context drives the real skeletons |
| 11 | Empty states | Done: "Your moments" shows its own empty wall; a new Duo returns `[]` |
| 12 | Retry/reconnect | Done: the history reloads with the runs on open and after a reconnect |
| 13 | Race conditions | Done: two activities finishing in the same instant are paged on the `(created_at, id)` pair, so a boundary cannot repeat or skip one. A first attempt paged on the timestamp alone and dropped rows; `test_moments_in_the_same_instant_are_not_skipped` holds it |
| 14 | Idempotency | Done, and at the database: `ON CONFLICT (match_id, source_key) DO NOTHING` |
| 15 | Automated tests | Done: 9 backend, 4 frontend ([TESTING.md](TESTING.md)) |
| 16 | Regression tests pass | Done: full pytest, vitest, tsc, eslint |
| 17 | Security review | Done: [SECURITY.md](SECURITY.md) |
| 18 | Production mocks removed | Done: the device no longer stores moments (`parseDuo`), and `useSimulatedLoad` is deleted |
| 19 | Documentation | Done: this folder |
| 20 | Manual setup documented | Done: [MANUAL_SETUP.md](MANUAL_SETUP.md) — there is none |
| 21 | No critical TODO/FIXME | None in the repository |
| 22 | Build/typecheck/lint/test pass | Done |

## Phase 16 gate

- **Shared Moments are persistent**: they were already written; they are now
  read back in their own right, so a song loved weeks ago is still on the wall.
- **No fake timeline**: the device stores none, and nothing is invented.
- **No duplicate moments**: enforced by a unique constraint, not by the app.
- **Privacy enforced**: members only, 404 otherwise.

**Status: COMPLETE.**

## Mock scan (production code, tests excluded)

| Occurrence | Class | Note |
|---|---|---|
| Moments in `localStorage` (`parseDuo.ts`) | **Removed** | This phase |
| `useSimulatedLoad` (the 300 ms skeleton timer) | **Removed** | This phase; the skeletons now wait on the real fetch |
| `services/latency.ts` (`simulateLatency`) | **Removed** | Orphaned once the confessions wall moved to the server |
| `DemoMusicService`, `DemoMovieService` | Legitimate (D5) | The device's players for the shared catalogue; what plays, and when, is the server's |
| `localStorage` (theme, subtitles, room visits, flags) | Legitimate | This device's own preferences only |
