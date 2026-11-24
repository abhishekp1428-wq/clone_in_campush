# Phase 15: Testing

## Backend (pytest)

| File | What it proves |
|---|---|
| `tests/rooms/test_catalogue.py` | The server's catalogue is the app's, byte for byte; ids are unique; lengths are set; the starter songs exist; the simulated partner's `leans` are gone |
| `tests/rooms/test_invitations.py` | Each activity's room is the app's (`config/activities.ts`) |
| | An invitation is sent ("sent"), seen (the sender sees "pending"), answered by the invited member only, and the same answer again returns it; another answer is refused |
| | **One pending invitation per room**: inviting again returns it, a crossing invitation is refused (409 `invitation_waiting`), another room is fine, an activity from another room is refused |
| | **Expiry**: past its time it already reads expired and can't be answered (410); a new one can go out. The housekeeping job marks it once (a second run changes nothing) and emits `invitation.changed` |
| | Only members of an open Duo (outsider 404, after a block 410) |
| `tests/rooms/test_music.py` | A new Duo starts with the starter songs **once**, even when both members look at the same moment; the first is cued |
| | Songs added at the same moment by both get distinct positions; adding again returns it; unknown tracks are refused |
| | **Both loving a song keeps one moment** (replacing, taking back and reacting again keep the one) |
| | A Song Swap's reveal adds both songs to the shared queue, each added by its picker |
| | Choosing a film cues it in the Movie Room for both |
| `tests/rooms/test_media.py` | **Play, pause and seek from both sides converge**: versions go up with each, and both members read the same state |
| | **Commands at the same moment apply one after the other** (consecutive versions; the later one is what both see) |
| | **A late joiner lands at the right position** (20 s into playing, within ±1.5 s); a pause without a position stops where the server says it is |
| | Positions stay within the track; a seek needs a position |
| | **`next` from both members moves on once**; the end of the queue goes back to the first song, paused; select |
| | Commands are checked: another Duo's queue item (404), actions for the wrong medium (422), nothing to play (409), unknown actions, outsiders |
| | "That scene…" needs the film being watched; both reacting keeps one moment; clearing the film stops it |
| `tests/realtime/test_room_events.py` | An invitation and its "seen" and answer arrive live, each as that member sees it |
| | Queue additions and reactions arrive live, with the moment once both reacted |
| | **Play and pause over the socket reach the other member** (`media:state`, versions rising); `media:command` needs the Duo joined; a refused command goes to its sender only |

The migration test counts five more tables. The activity content test reads
track and film ids from the catalogue.

## Frontend (Vitest)

- `services/rooms/HttpRoomsService.test.ts`:
  - **the shared position on this device's clock**: a device clock an hour
    off doesn't matter;
  - the rooms as the student sees them;
  - commands, invitations, and "they invited you first".
- `state/duo/rooms.test.ts`:
  - the position moves with the clock while playing, never past the end;
  - the newer version only, or the server's after a refused command
    (`force`);
  - **the viewer's own command shows at once** as the next version and is
    replaced by the server's;
  - positions go out in whole milliseconds (see below).
  - `next` moves on once, and the end of the queue loops back paused;
  - queue items once; invitations kept current;
  - a song both loved, and a scene both reacted to, are worded once.
- `state/duo/activities.test.ts` (updated):
  - a finished swap or film pick is worded, and the rooms are left to the
    server;
  - stored Duos keep only their subtitles choice from the rooms.

## Browser (Playwright)

`e2e/rooms.spec.ts` (Phase 15 milestone, campus `e2e-rooms.ac.in`). Two
browsers, Alice and Bob:

1. Alice invites Bob to the Music Room: "Invitation to Music Room sent".
2. Bob sees "invited you to Music Room", and Alice sees "Waiting for Bob
   Kapoor…" (he's seen it). He joins; she sees "Bob Kapoor joined you in Music
   Room" and goes in.
3. Both see the same song.
4. Alice presses play. Bob sees "Alice Rao is listening" and listens along.
5. **Her pause pauses it for him too.**
6. Bob reloads: the same song, paused where they left it.

## A bug the full run found

- The first full Playwright run failed this spec: Bob's player didn't pause
  when Alice paused.
- The players report fractional milliseconds (the audio clock × 1000), and
  the server takes whole milliseconds. A fractional `positionMs` made the
  socket frame invalid, so the server closed the connection (1008) and the
  pause was lost.
- It had passed alone only because the headless audio clock sat at 0.
- Fix: every command goes out with whole milliseconds (`wholeMs`, tested).
  The spec then passed three times in a row, and in the full run.

## Results

| Check | Result |
|---|---|
| ruff, ruff format, mypy strict (144 files) | clean |
| pytest | **665 passed** (643 before this phase) |
| Alembic check | clean |
| Smoke boot | pass |
| eslint, `tsc -b`, `vite build` | clean |
| Vitest | **133 passed** (124 before) |
| Playwright (Edge, real stack) | **24 passed** (23 before) |
