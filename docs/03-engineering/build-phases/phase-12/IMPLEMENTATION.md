# Phase 12: Implementation

## Backend (`app/modules/realtime`)

| File | What it does |
|---|---|
| `protocol.py` | The commands (a Pydantic discriminated union, so a frame is either a known command or refused), the limits and the close codes |
| `gateway.py` | `GET /v1/realtime`; one `_Session` per connection (below) |
| `hub.py` | This instance's connections by student; the Valkey pub/sub subscription; delivering an envelope to matching connections; `publish`, `to_users` and `to_duo` for any process |
| `presence.py` | Presence in Valkey: a key per connection, and the aggregate per Duo |
| `publisher.py` | The outbox handlers that turn Phase 11's events (and `session.revoked`) into envelopes |

### A connection

1. **Handshake.** The `Origin` is checked before accepting. Then the cookie is
   resolved with `resolve_session`, and membership and the live check are
   checked (as `CurrentStudentDep`), plus the per-student connection cap.
2. **Registration.** The connection joins the hub, its presence key is
   written, `ready` is queued, and the student's presence goes to their Duos.
3. **Three tasks** run until the first one ends:
   - `receive` enforces the idle timeout, frame type, size, rate and schema,
     then handles the command;
   - `send` writes the outbound queue in order;
   - `keepalive` refreshes presence every 20 s and, every 60 s, checks that the
     session is still live (`session_is_live`) and re-checks every joined Duo.
4. **Closing.** The close is recorded, the send task gets up to 2 s to flush
   (so `session:revoked` goes out before the 4401), the tasks are cancelled,
   the presence key is removed, the change is announced, and the socket is
   closed with its code.

- Every command that names a Duo runs `duos.service.member_duo` again. That's
  the same check as the REST endpoints: a member, the Duo open, and the two
  able to interact.
- The outbound queue holds 256 messages. When it's full, the connection's
  queue is dropped and it's closed with 1013 (it reconnects and re-reads).

### Fan-out

- There's one Valkey channel. `publish` sends an envelope that names its
  audience:
  - `users`;
  - `duo` minus `except`;
  - `leave_duo`;
  - `evict` (by users, or by session).
- Every instance's `RealtimeHub` subscribes on a dedicated Redis connection
  with no read timeout, re-subscribes after an error (2 s), and delivers each
  envelope to its local connections.
- A publish that fails raises, so an outbox handler is retried. A failed
  presence publish is only logged: presence is best effort.

### Wiring

- The API's lifespan:
  - registers the realtime outbox handlers on `app.state.outbox`;
  - starts `app.state.realtime` (the hub);
  - on shutdown, stops the hub first: every socket closes with 1001.
- `python -m app.worker` registers the same handlers on its dispatcher with its
  own Valkey client. It has no sockets; it only publishes.
- Logout emits `session.revoked`. `revoke_session` now returns the session's
  id as well as the user's.

## Frontend

- `services/realtime/RealtimeClient.ts`: one socket per signed-in student.
  - Its status is `idle`, `connecting`, `open`, `reconnecting` or
    `unauthorized`.
  - It reconnects with backoff and jitter; `retryNow()` runs on the browser's
    `online` event.
  - It pings every 25 s.
  - It remembers the joined Duos, the current room and visibility, and re-sends
    them after every `ready`. `joinDuo` also re-sends the room when it belongs
    to that Duo, because React runs a room screen's effect before the Duo
    layout's.
- `services/duo/SocketDuoSync.ts` replaces `LocalDuoSync` (deleted):
  - the tab's own events go to that Duo's listeners;
  - the partner's room changes from `presence:update` become
    `duo:joined`/`duo:left` (`who: "them"`).
- `AppProvider`:
  - starts the connection for a verified student and stops it on sign-out;
  - reports visibility;
  - keeps `presence` per Duo from `presence:update`;
  - `match:new` and a reconnect's `ready` re-read the matches;
  - `duo:ended` ends the Duo on the device, forgets its presence and cancels its
    pending "seen";
  - `session:revoked` signs out;
  - status `unauthorized` asks `/v1/auth/session` and signs out if the session
    is gone;
  - exposes `presenceOf(duoId)` (marked `reconnecting` while the socket is
    down) and `realtimeStatus`.
- `DuoLayout` joins the Duo's live room while it's open. The Duo's presence
  (hero line, activity chip, the room rail's "here") comes from `presenceOf`.
- `presenceLine` shows "Reconnecting…" while the connection is down.

### Simulated presence, removed

- `Duo.partnerRoom` is gone, and so are the `join_room` and `media_follow`
  partner events:
  - the scheduler no longer applies them;
  - `rooms.enterRoom` no longer schedules a join;
  - `rooms.leaveRoom` and `rooms.mediaChanged` are removed;
  - `DuoPartnerService.joinDelayMs` is removed;
  - `lib/duo.ts` `partnerPresence` is removed;
  - saved `partnerEvents` of those types are dropped when read.
- `partnerListening` and `partnerWatching` are never set now. Phase 15 makes
  them follow real playback.
- The Duo settings' disclosure no longer says presence is simulated. It now
  says "{name}'s replies and answers are simulated", until Phases 13 and 14.

## Development proxy

`vite.config.ts` proxies `/v1` with `ws: true`, so the socket goes through the
dev and preview servers, and so through Playwright.
