# Phase 12: API

## `GET /v1/realtime` (WebSocket)

- **Upgrade.** An ordinary WebSocket upgrade to the API, through the same CDN
  path as `/v1` (see MW-038). There's no query string: the session cookie
  (`cc_session`, HttpOnly, `SameSite=Lax`) authenticates it.
- **Origin.** It must be one of `CORS_ALLOWED_ORIGINS`. Otherwise the upgrade
  is refused before it's accepted (Uvicorn answers 403). A page on another
  site can't open a socket with the student's cookie.
- **After accepting**, the connection is closed at once when:
  - there's no cookie, or its session is revoked, expired or inactive: 4401;
  - there's no verified college, or no live check: 4403;
  - the student already has 10 connections on this instance: 4409.
- **Otherwise** the first frame is `ready`.

[EVENTS.md](EVENTS.md) has every command, event and close code.

## `POST /v1/auth/logout` (changed)

The response is unchanged. It now also emits the outbox event
`session.revoked`, so this browser's realtime connections close too; the
student's other browsers stay connected.

## Outbox events (Phase 11's, now delivered)

The API's and the worker's dispatchers publish these to every instance through
Valkey:

| Topic | Becomes |
|---|---|
| `match.created` | `match:new` to both members |
| `duo.ended` | both members leave the Duo's room, then `duo:ended` |
| `account.restricted` | `session:revoked` and a 4401 close for that student |
| `session.revoked` (new) | `session:revoked` and a 4401 close for that session |

The Valkey channel is `campus-crush:realtime`. Presence keys are
`rt:presence:<user>` (a set) and `rt:presence:<user>:<connection>` (60 s TTL).
