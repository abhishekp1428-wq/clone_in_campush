# Phase 15: API

Every endpoint needs a verified student who is one of the Duo's two members,
while it's open and they can interact: **404** `duo_not_found` for anyone else,
**410** `duo_ended` once it ended. State-changing calls need the app's origin.
Problems are RFC 9457.

Base path: `/v1/duos/{duoId}`. Everything is relative to the reader: `from`,
`addedBy` and `updatedBy` are `me`, `them` or `null`.

## Everything shared in the rooms

`GET /rooms` returns
`{invitations, queue, trackReactions, sceneReactions, media: {music, movie}}`.

A Duo's first look makes its starter queue and media states (idempotent).
Limit: 120 a minute.

## Invitations (DU4, DU5)

| Method and path | Body | Answer | Problems |
|---|---|---|---|
| `POST /invitations` | `{room, activity?}` | 201 the invitation; 200 your own pending invitation to that room | 409 `invitation_waiting` (they invited you there first); 422 `invitation_invalid` (that activity isn't in that room) |
| `POST /invitations/{id}/response` | `{accept}` | 200 the invitation (`accepted` / `declined`); the same answer again returns it | 404 `invitation_not_found`; 409 `own_invitation`, `invitation_answered`; 410 `invitation_expired` |
| `POST /invitations/{id}/seen` | — | 200 the invitation (the sender's view turns from `sent` to `pending`) | 409 `own_invitation` |

The invitation object:
`{id, from, room, activity, status: sent|pending|accepted|declined|expired, createdAt, respondedAt, expiresAt}`.

- Rooms: `music`, `movie`, `games`, `questions`, `hangout`, `campus`.
- It expires 24 hours after it's sent.
- A pending invitation past its time already reads `expired`, before the job
  marks it.

## Music (DU6, DU7)

| Method and path | Body | Answer | Problems |
|---|---|---|---|
| `POST /music/queue` | `{trackId}` | 201 the queue item; 200 when already queued | 422 `track_not_found` |
| `PUT /music/reactions/{trackId}` | `{emoji: "♥" \| "✨" \| "😂" \| "🔥" \| null}` | 200 `{trackId, reactions (both members'), moment}` (`moment` once both reacted) | 422 `track_not_found`, an unknown emoji |

A queue item:
`{id, trackId, addedBy (null: a starter song), addedAt, track: {title, artist, durationMs}}`.

## The movie (DU10, DU11)

- The film is set when a movie pick settles (`POST …/activity-runs/{id}/choose`,
  Phase 14), cued at the start for both.
- It's cleared with the `clear` media command ("Watch something else").

| Method and path | Body | Answer | Problems |
|---|---|---|---|
| `POST /movie/scene-reactions` | `{movieId, reaction: good \| unexpected \| talk}` | 200 `{movieId, reactions, moment}` | 409 `not_watching` (not the chosen film) |

## Shared playback (DU8)

| Method and path | Body | Answer | Problems |
|---|---|---|---|
| `GET /media` | — | `{music, movie}`: where they are now, for a member joining late | — |
| `POST /media/{music\|movie}/commands` | `{action, positionMs?, itemId?, fromItemId?}` | `{music, movie}` after the command | 404 `queue_item_not_found`; 409 `nothing_to_play`; 422 `media_command_invalid` |

The same command goes over the socket as `media:command` (Phase 12's
`EVENTS.md`).

The actions:

| Action | For | What it does |
|---|---|---|
| `play` | music, film | playing from `positionMs` (or where it is now) |
| `pause` | music, film | paused at `positionMs` (or where it is now) |
| `seek` | music, film | to `positionMs`; it keeps playing or stays paused |
| `select` | music | `itemId` from the start |
| `next` | music | if `fromItemId` is still the current item, the next one; at the end of the queue, the first song, paused. Otherwise nothing changes (the other member's `next` got there first) |
| `clear` | film | no film, paused |

The state:
`{media, itemId, movieId, playing, positionMs, effectiveAt, version, updatedBy, serverTime}`.

- While `playing`, the position is
  `positionMs + (serverTime − effectiveAt)`, never past the end.
- Of two states, the higher `version` is newer.
- Positions are milliseconds, clamped to the track or screening.
