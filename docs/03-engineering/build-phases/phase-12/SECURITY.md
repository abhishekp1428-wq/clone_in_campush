# Phase 12: Security review

**Can another site open a socket with the student's cookie (cross-site WebSocket hijacking)?**
No. The `Origin` must be one of `CORS_ALLOWED_ORIGINS`, checked before the
upgrade is accepted (`test_a_socket_from_another_site_is_refused_before_it_opens`).
The cookie is also `SameSite=Lax`.

**Is anything secret put in the URL?**
No. The socket is authenticated by the HttpOnly session cookie. There's no
token and no query string, so nothing lands in access logs or history.

**Can another user join this Duo's room or hear its events?**
No:
- `duo:join` runs the same membership, open-Duo and interaction check as the
  REST endpoints.
- `room:enter` needs the Duo joined *and* the check again.
- Envelopes addressed to a Duo reach only connections that joined it
  (`test_only_members_join_an_open_duo`).

**Can a socket keep receiving after a block, unmatch, suspension or logout?**
No:
- `duo.ended` removes both members' connections from the Duo's room before
  `duo:ended` is sent.
- `account.restricted` and `session.revoked` close the student's (or that
  browser's) connections with 4401, after `session:revoked`.
- If an outbox event were lost, every connection re-checks its session every
  60 s and its joined Duos (`test_a_revoked_session_is_noticed_without_the_outbox`).

Tests cover blocks, unmatches, suspensions and logouts, live, on one instance
and across two.

**Does presence leak anything?**
It carries no user id, name or email, only a state and a room, and it's only
ever about the other member of a Duo both belong to. A student is never sent
their own presence. Presence isn't stored in the database, and its Valkey keys
expire after 60 s.

**Can the client change a server-owned value?**
No. Presence is computed on the server from connections. A client can only
say where *it* is, and only in Duos it may use. The Duo's `version` and every
event's `at` come from the server.

**Can the connection be abused?**
- Frames are limited to 4 KB and 60 messages per 10 s (4429).
- Only known JSON commands are accepted (1008); binary frames are refused.
- Silence closes the connection after 75 s.
- A student may have 10 connections per instance.
- A slow consumer is closed (1013) rather than buffered without limit.
- Presence changes cost a database read for the student's Duos. They're
  bounded by the rate limit.

**Can a replayed or duplicated event do harm?**
No. Outbox events are delivered at least once. `match:new` and `duo:ended` are
idempotent in the app (a re-read, an unmatch that's already applied).

**Logging**
Refused origins and rate-limited or slow connections are logged, with the
connection id only. Frames and presence are never logged.

## Found and fixed during this phase

| Finding | Fix |
|---|---|
| A closing connection could be cancelled before `session:revoked` was written, so the app saw a bare 4401 | The close now waits (up to 2 s) for the queue to flush |
| The partner's "presence" was simulated (joining rooms, listening along) under a real student's name | Removed. Presence is the server's |
| A room could be entered before the Duo was joined (effect order), and was then refused and lost | The client re-sends the room right after joining |
