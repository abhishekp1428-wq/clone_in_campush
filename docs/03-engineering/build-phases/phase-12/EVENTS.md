# Phase 12: Realtime events

The connection is `GET /v1/realtime`, upgraded to a WebSocket. It is
authenticated by the session cookie (see [API.md](API.md)). Every frame is one
JSON object with a `type`. The server's events all carry `at`, the server's
time (ISO 8601) when the thing happened.

## From the app (commands)

| Command | Fields | Authorised by | What the server does |
|---|---|---|---|
| `ping` | — | the connection | answers `pong`. The app sends one every 25 s; 75 s of silence closes the connection (4408) |
| `visibility` | `visible` (bool) | the connection | stores it in presence, then sends the student's presence to the other member of each of their Duos |
| `duo:join` | `duoId` | a member, the Duo open, the two able to interact (the same check as `GET /v1/duos/{id}`) | adds the connection to the Duo's room, answers `duo:joined` (with the Duo's `version`), then the other member's `presence:update` now. Otherwise `error` (`duo_not_found` or `duo_ended`) |
| `duo:leave` | `duoId` | — | leaves the Duo's room; if the student was in one of its rooms, their presence there ends |
| `room:enter` | `duoId`, `room` (`music`, `movie`, `games`, `questions`, `hangout`, `campus`, `moments`), optional `activity` (an activity kind, e.g. `book_cricket`; anything else closes the connection with 1008) | the Duo joined on this connection, and the Duo check again | presence becomes `in_activity` in that room, with the `activity` if given (entering a room without one clears it), and is sent to the other member |
| `room:leave` | `duoId`, `room` | — | the activity is cleared and presence goes back to `online` (or `away`) |
| `typing` (Phase 13) | `duoId` | the Duo joined, and the Duo check | passes `typing` on to the other member, at most every 3 s; nothing is stored |
| `media:command` (Phase 15) | `duoId`, `media` (`music`, `movie`), `action` (`play`, `pause`, `seek`, `select`, `next`, `clear`), `positionMs`, `itemId`, `fromItemId` | the Duo joined, and the Duo check | applies it like `POST /v1/duos/{id}/media/{media}/commands`; both members then hear `media:state`. A refused command gets `error` (e.g. `nothing_to_play`) on this connection only |

A frame outside this protocol closes the connection: malformed JSON, an
unknown `type` or a missing field (1008), a binary frame (1003), more than
4 KB (1009), or more than 60 messages in 10 s (4429).

## From the server (events)

| Event | Fields | To | When | Persistence |
|---|---|---|---|---|
| `ready` | — | the connection | accepted and registered. After a reconnect, the app re-reads its matches and the open Duo from REST | none |
| `pong` | — | the connection | a `ping` | none |
| `duo:joined` | `duoId`, `version` | the connection | a `duo:join` that was allowed | none |
| `presence:update` | `duoId`, `state` (`online`, `in_activity`, `away`, `offline`), `room`, `activity` (the kind of game the student is in, or null; always null outside a room) | every connection of the *other* member that joined the Duo (never the student it's about) | that student connects or disconnects, changes visibility, or enters or leaves a room; also once, to the joiner, on `duo:join` | Valkey keys with a 60 s TTL; never in the database |
| `match:new` | `duoId` | every connection of both members | a like-back made the match (the outbox event `match.created`) | the match (database) |
| `duo:ended` | `duoId` (never why) | every connection of both members; they also leave the Duo's room | unmatch, block or ban (the outbox event `duo.ended`) | the match's status (database) |
| `session:revoked` | — | the connections of that session (a logout) or that student (a suspension or ban); they then close with 4401 | the outbox events `session.revoked` and `account.restricted`, or the 60 s re-check | the session (database) |
| `error` | `code`, `command`, `duoId` | the connection | a command that isn't allowed: `duo_not_found`, `duo_ended`, or `duo_not_joined` (a room entered before joining its Duo) | none |
| `typing` (Phase 13) | `duoId` | the other member's connections that joined the Duo | they're typing | none |
| `message:new` (Phase 13) | `duoId`, `message` (as `GET …/messages` shows it to that member) | every connection of both members | a message was sent (the outbox event `message.sent`) | `duo_messages` (encrypted) |
| `message:reaction` (Phase 13) | `duoId`, `messageId`, `emoji` or null, `from` | both members | a reaction was set or taken back | `message_reactions` |
| `message:read` (Phase 13) | `duoId`, `upToSeq` | the other member | the member read up to `upToSeq`, with both members' receipts on | `duo_members.last_read_seq` |
| `message:removed` (Phase 13) | `duoId`, `messageId` | both members | a moderator removed it | `duo_messages.removed_at` |
| `activity:started` (Phase 14) | `duoId`, `run` (as `GET …/activity-runs/{id}` shows it to that member) | both members | a run was started (the outbox event `activity.changed`) | `activity_runs` |
| `activity:answered` (Phase 14) | `duoId`, `runId`, `kind`, `roundKey` (null in a This or That hand: never which card), `by` (`me` or `them`). **Never the answer** | both members | an answer was sealed; the app re-reads the run | `activity_answers` (encrypted) |
| `activity:ready` (Phase 14) | `duoId`, `runId`, `kind` | both members | both have answered an activity revealed together | `activity_runs.status` |
| `activity:revealed` (Phase 14) | `duoId`, `run` | both members | a round (choice games, movie pick) or the run (AC3) was revealed | `activity_runs`, `duo_moments` |
| `activity:completed` (Phase 14) | `duoId`, `run` | both members | a run finished on its last answer (choice games, Guess Me, Two Truths) or a film was chosen | `activity_runs`, `duo_moments` |
| `activity:updated` (Phase 14) | `duoId`, `run` | both members | a plan was saved, or a movie pick got another round | `activity_runs` |
| `invitation:new` / `invitation:updated` (Phase 15) | `duoId`, `invitation` (as that member sees it: `from` me or them; the sender sees `sent` until it's seen, then `pending`) | both members | an invitation was sent, seen, answered or expired (the housekeeping job) | `duo_invitations` |
| `queue:added` (Phase 15) | `duoId`, `items` | both members | songs joined the queue (added, or a Song Swap revealed) | `duo_queue_items` |
| `track:reaction` (Phase 15) | `duoId`, `trackId`, `reactions` (both members'), `moment` (once both reacted) | both members | a reaction to a song was set or taken back | `duo_track_reactions`, `duo_moments` |
| `scene:reaction` (Phase 15) | `duoId`, `movieId`, `reactions`, `moment` | both members | "That scene…" | `duo_scene_reactions`, `duo_moments` |
| `media:state` (Phase 15) | `duoId`, `state` (`media`, `itemId` or `movieId`, `playing`, `positionMs` at `effectiveAt`, `version`, `updatedBy`, `serverTime`) | both members | play, pause, seek, select, next, clear, or a film chosen. The app keeps the higher `version` and places `effectiveAt` on its own clock with `serverTime` | `duo_media_states` |

## Close codes

| Code | Meaning | What the app does |
|---|---|---|
| 1000 | normal close (the app left) | — |
| 1001 | the server is stopping | reconnects (to another instance) |
| 1003, 1008, 1009 | a frame outside the protocol | reconnects (a bug if it happens) |
| 1013 | the connection fell 256 events behind | reconnects and re-reads |
| 4401 | not signed in, signed out, or restricted | stops; checks the session over REST and signs out if it's gone |
| 4403 | not allowed (no verified college, or no live check), or a foreign `Origin` | stops |
| 4408 | 75 s without a message | reconnects |
| 4409 | more than 10 connections for this student on this instance | reconnects later |
| 4429 | too many messages | reconnects later |

The app reconnects after 1 s, 2 s, 4 s, 8 s, 15 s and then every 30 s, with
±30 % jitter, and at once when the device comes back online.

## Delivery and ordering

- Outbox events are delivered at least once. The app treats `match:new` and
  `duo:ended` as "re-read", which is harmless to repeat.
- Presence carries no id or name. In a Duo it's always about the other person.
- Pub/sub keeps nothing, so a connection that was down misses events. The
  reconnect contract covers it: `ready`, then REST re-reads, then the Duo is
  joined again, which answers with the other person's presence as it is now.
- Ordering: one connection's events arrive in the order its instance sent
  them. Events that change the Duo carry the Duo's `version` (on `duo:joined`;
  message `seq` arrives in Phase 13).
