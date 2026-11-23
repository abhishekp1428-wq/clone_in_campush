# Phase 16 testing

## Backend — `backend/tests/duos/test_moments.py` (9 tests)

Two real students who matched through the API, then moments kept the way an
activity or a room keeps them.

| Test | What it holds |
|---|---|
| `test_a_new_duo_has_no_moments_yet` | Empty history is `{items: [], nextBefore: null}`, not an error. |
| `test_both_members_read_the_same_history` | Both members get the same moments, newest first. |
| `test_a_song_loved_long_ago_is_still_reachable` | The point of the phase: the timeline does not depend on what is in the queue now. |
| `test_one_source_leaves_one_moment` | A repeated reaction (or a retry) leaves one row and one item. |
| `test_the_timeline_pages_oldest_last` | Three pages, no moment on two of them, the cursor null at the end. |
| `test_moments_in_the_same_instant_are_not_skipped` | Four moments sharing one timestamp page out in full. This is why the cursor is the `(created_at, id)` pair and not just the timestamp. |
| `test_a_moment_is_private_to_the_duo` | An outsider gets 404. |
| `test_reading_moments_needs_a_session` | No cookie, 401. |
| `test_an_unknown_duo_is_not_found` | Unknown id, 404. |

## Frontend — `frontend/src/state/duo/moments.test.ts` (4 tests)

| Test | What it holds |
|---|---|
| words a loved song from the catalogue | The card is never blank, whatever is playing. |
| keeps the history oldest first | Order does not depend on how the page arrived. |
| does not duplicate a moment already shown | And returns the same object, so nothing re-renders. |
| skips a moment it cannot word | An unknown track, or an activity whose run has not loaded, is left out rather than rendered empty. |

`frontend/src/state/duo/activities.test.ts` was updated: a stored Duo now parses
with `moments: []`, because the history is the server's.

## Commands

```powershell
# backend (needs docker compose up -d)
cd backend; .venv\Scripts\python -m pytest tests/duos -q

# frontend
cd frontend; npx vitest run src/state/duo
```

## Regression

Full `pytest`, `vitest`, `tsc -b` and `eslint` were run after this phase; see
`docs/03-engineering/build-phases/phase-11-20/PHASE_16_20_VERIFICATION.md` for the figures.

## Not covered by automated tests

- Two browsers open on the same Duo while a moment is made. The timeline is
  read on open and after a reconnect, so the second browser sees it on its next
  open rather than instantly; a realtime push for moments is not implemented
  and is not required by the current UI.
