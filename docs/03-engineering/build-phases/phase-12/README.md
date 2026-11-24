# Phase 12: Realtime foundation

**Status: COMPLETE** (2026-09-28). Roadmap Phase 13.

Details: [IMPLEMENTATION.md](IMPLEMENTATION.md), [API.md](API.md), [EVENTS.md](EVENTS.md), [TESTING.md](TESTING.md), [SECURITY.md](SECURITY.md), [MANUAL_SETUP.md](MANUAL_SETUP.md), [DONE.md](DONE.md).

## Goal

A live, authorised channel between the two members of a Duo. It survives
reconnects and works across several API instances.

## Plan (as carried out)

### Transport

Starlette WebSockets, served by the FastAPI app at `GET /v1/realtime` (an
upgrade request). Phase 0 proposed Socket.IO, but the owner chose FastAPI.
Native WebSockets need no new server library (uvicorn's `standard` extra
already brings `websockets`). The frontend already has one seam for this, the
`DuoSync` interface, and room membership, presence and fan-out are small
enough to build here.

### Handshake

- The `Origin` must be one of `CORS_ALLOWED_ORIGINS`, or the upgrade is
  refused before it's accepted (cross-site WebSocket hijacking).
- The existing session cookie authenticates the socket. No token goes in the
  URL.
- The student must have a verified college and a passed live check (the same
  rule as `CurrentStudentDep`).
- A connection that isn't a signed-in student is accepted only to be closed
  with **4401**, so the app knows to stop reconnecting and sign in again.

### Rooms and authorisation

- Every connection is in its student's `user` room.
- `duo:join` adds it to a Duo's room after the same check as the REST
  endpoints: a member, the Duo open, and the two able to interact.
- Every inbound message that names a Duo is checked again. Every 60 s each
  connection re-checks its session and its Duos.
- Immediate eviction comes through outbox events:
  - `duo.ended` (unmatch, block, ban): both members leave the Duo's room and
    get `duo:ended`;
  - `account.restricted` (suspension, ban): the student's sockets close with
    4401, after `session:revoked`;
  - `session.revoked` (logout, new in this phase): the sockets of that
    session close.

### Fan-out across instances

- Valkey pub/sub: one channel that every API instance subscribes to.
- An event names its audience (students, or a Duo room minus one student).
  Each instance delivers it to its own matching connections.
- The outbox handlers (`match.created`, `duo.ended`, `account.restricted`,
  `session.revoked`) publish to that channel. The API and the worker both
  register them.

### Presence

- Each connection keeps a key in Valkey (`visible`, and the room it's in, if
  any), with a 60 s TTL refreshed every 20 s. A dead process's keys expire.
- A student's presence *in one Duo*, as the other member sees it:
  - `in_activity` (with the room) if any of their connections is in a room of
    that Duo;
  - `online` if any is visible;
  - `away` if all are hidden;
  - `offline` if there are none.
- Whenever it changes (connect, disconnect, visibility, entering or leaving a
  room), it is sent to their Duos' rooms, never to the student themselves.
- `duo:join` answers with the partner's presence now.

### Limits

- Inbound text frames up to 4 KB (1009); binary frames are refused (1003).
- 60 messages per 10 s per connection (4429).
- The app pings every 25 s; 75 s of silence closes the connection (4408).
- Outbound events queue 256 deep per connection. A slow consumer is closed
  (1013), never buffered forever.
- At most 10 connections per student per instance (4409).

### Resync

- Every event carries the server's time `at`, and a Duo's `version` where it
  has one.
- After a reconnect the app re-joins its Duo and re-reads what it shows from
  REST: the matches, and the open Duo's snapshot.
- Phase 13 adds `seq` for messages.

### Frontend

- `services/realtime/RealtimeClient`: one socket per signed-in student. It
  reconnects with backoff and jitter, pings, and reports visibility. Its
  status is `connecting`, `open`, `reconnecting` or `offline`.
- `SocketDuoSync` implements `DuoSync`: the in-tab event bus plus the
  server's events. It replaces `LocalDuoSync`.
- Presence comes from the server. The simulated partner no longer joins rooms
  or "listens along" (`join_room` and `media_follow` events are gone from
  production code).
- "Reconnecting…" appears in the Duo's presence line while the socket is down.
- `match:new` refreshes Matches, `duo:ended` ends the Duo on the device, and
  `session:revoked` signs the app out.
- The Vite dev and preview proxy passes WebSocket upgrades (`ws: true`).

### Tests

- pytest (through `httpx-ws` over ASGI):
  - handshake refusals (no session, a foreign origin, unverified);
  - joining only one's own open Duo;
  - presence snapshots and updates, and room changes;
  - eviction on block, unmatch, suspension and logout;
  - delivery across two app instances sharing Valkey;
  - limits (size, rate, binary);
  - reconnect resync.
- Playwright: two browser contexts, two real students. Each sees the other
  online, then in a room, then away, then offline; the Duo ends live for both
  when one blocks.
