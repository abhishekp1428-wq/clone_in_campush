# Phase 16: Shared moments

**Status: COMPLETE** (2026-10-17). Roadmap Phase 16; the second brief's
"Phase 16 Shared Moments".

Details: [IMPLEMENTATION.md](IMPLEMENTATION.md), [API.md](API.md),
[TESTING.md](TESTING.md), [SECURITY.md](SECURITY.md),
[MANUAL_SETUP.md](MANUAL_SETUP.md), [DONE.md](DONE.md).

## Goal

A Duo's history is the Duo's, kept by the server, and the same on every device
either of them opens it on.

## What was actually wrong

Moments were already being **written** correctly. `app/modules/duos/moments.py`
has existed since Phase 14 and keeps one row per `(match, source)` inside the
same transaction as the thing that made it, so an activity finishing or both
students reacting to a song left exactly one `duo_moments` row, idempotently.

Nothing ever **read** those rows:

- `DuoSnapshot` carried no moments, and its docstring said "later phases add
  … moments".
- Activity moments reached the client only as a side effect of listing the
  Duo's runs, so a moment survived reload only while its run was in the page
  the client asked for.
- Room moments reached the client only on the reaction DTO for the track or
  film **currently** in the queue. A song loved three weeks ago had a row that
  no request could return.
- The moments list itself was read back from `localStorage`
  (`parseDuo.ts`), so a Duo's history was whatever the browser that watched it
  happen had saved. Phase 15's own notes recorded this as "legitimate …
  (until Phase 16)".
- `DuoHome` showed its skeletons on a 300 ms `useSimulatedLoad` timer, because
  there was no real fetch to wait for.

So the gate was genuinely unmet: the history was neither server-authoritative
nor complete, and it did not survive opening the Duo elsewhere.

## Plan (as carried out)

### The timeline (server)

- `moments.timeline(db, match_id, before, limit)` reads a Duo's moments newest
  first, ordered by `(created_at, id)` so a page boundary is stable when two
  activities finish in the same instant.
- `service.moments_page` checks membership through the same `member_duo` used
  by every other Duo read, then maps to DTOs.
- `GET /v1/duos/{duo_id}/moments` — see [API.md](API.md).

No new table, and no new column: the existing `duo_moments` already had the
unique constraint and the `(match_id, created_at)` index this reads along.

### What the DTO carries, and what it does not

`SharedMomentOut` carries `id`, `kind`, `sourceKey`, `runId` and `createdAt`.
It deliberately does **not** carry a sentence. The app already words a moment
from what it has — the run for an activity, the catalogue for a song or a film —
and those words are presentation that changes with the UI. Storing them would
freeze a phrasing into the database and duplicate the catalogue on the server.

### The app

- `duoService.moments()` and `withServerMoments` (`state/duo/moments.ts`)
  merge the server's history in, oldest first. The server's copy wins for any
  source it also knows about.
- The history loads in `loadActivities`, **after** the runs, because an
  activity's moment is worded from its run.
- `parseDuo` no longer reads moments from the device.
- `DuoHome`'s skeletons now wait on the real fetch (`contentLoading` on the Duo
  context), and `useSimulatedLoad` is deleted.
- A moment whose source this build cannot word is skipped rather than rendered
  as a blank card, so an older client meeting a newer `MomentKind` degrades
  quietly.

## Product rules kept

- A moment is private to the two people in the Duo. There is no public feed and
  no way to read another Duo's history.
- One activity completion, one moment — including under a retry, which the
  unique constraint on `(match_id, source_key)` enforces rather than the
  application.
- Nothing invents a moment: every row came from something both students did.
