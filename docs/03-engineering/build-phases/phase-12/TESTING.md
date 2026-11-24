# Phase 12: Testing

The backend tests open real WebSockets to the in-process app with `httpx-ws`
(a dev dependency) over ASGI, as real students made through the API, and
deliver outbox events themselves. The browser test runs two Edge contexts
against the real local stack.

## Backend (pytest, `tests/realtime/`)

| File | What it proves |
|---|---|
| `test_handshake.py` | A foreign `Origin` is refused before the socket opens (4403) |
| | No cookie, or an unknown session, closes with 4401; a student without the live check closes with 4403 |
| | A verified student gets `ready`, and `pong` for a `ping` |
| | Oversized, binary, non-JSON and unknown frames close the connection (1009, 1003, 1008) |
| | Too many messages close it (4429); silence closes it (4408); more than the per-student cap closes the extra one (4409) |
| | A connection that falls behind is closed (1013) and its queue dropped |
| `test_presence.py` | Only members join an open Duo (`duo_not_found`); a room can't be entered before its Duo is joined (`duo_not_joined`) |
| | Joining answers with the Duo's version and the other member's presence |
| | Each member sees the other go online, into a room, back, away, online, offline, and never their own presence; updates carry no id or name |
| | Presence counts every open app (a phone in the background plus a laptop in front: online) |
| `test_events.py` | A like-back is heard by both (`match:new`) |
| | A block ends the Duo live for both: `duo:ended` with no reason, the Duo's room is left, nothing more passes, re-joining says `duo_ended` |
| | Unmatching ends it live |
| | A suspension sends `session:revoked`, closes with 4401, turns the student offline for the partner, and refuses a reconnect |
| | Logging out closes that browser's connection only |
| | A session revoked without any outbox event is still noticed by the periodic re-check |
| | Presence and outbox events cross between two API instances that share Valkey and the database |
| | Presence of a vanished connection expires, and its stale entry is tidied away |

## Frontend (Vitest)

- `services/realtime/RealtimeClient.test.ts`:
  - it opens and joins the Duo asked for before it was ready;
  - it pings;
  - it reconnects with backoff and re-sends visibility, the joined Duo and the
    room;
  - it re-sends the room once the Duo is joined (effect order);
  - it stops for good on 4401;
  - it forgets a Duo it may not join;
  - it ignores foreign frames;
  - it closes on `stop()`.
- `services/duo/SocketDuoSync.test.ts`:
  - the tab's own events reach only that Duo's listeners;
  - the partner's room changes from the server become `duo:joined` /
    `duo:left`.

## Browser (Playwright)

`e2e/realtime.spec.ts` (Phase 12 milestone, campus `e2e-realtime.ac.in`):

1. Alice opens the Duo and sees "Bob Kapoor is offline".
2. Bob opens it, and each sees the other online.
3. Bob goes into the Games Room, and Alice sees "Bob Kapoor is in the Games
   Room". He comes back, and she sees him online.
4. Bob closes his browser tab, and she sees him offline.
5. Bob blocks her from a new tab. Her open Duo shows "Couldn't find this Duo."
   with no reload, and nothing mentions a block.

## Results

| Check | Result |
|---|---|
| ruff, ruff format, mypy strict (115 files) | clean |
| pytest | **601 passed** (579 before this phase) |
| Alembic check | clean (no schema change) |
| Smoke boot | pass (the realtime hub starts and stops with the API) |
| eslint, `tsc -b`, `vite build` | clean |
| Vitest | **98 passed** (89 before) |
| Playwright (Edge, real stack) | **21 passed** (20 before) |
