# The Campus feed

A fifth tab beside Discover, Matches, Confessions and Profile: today's photos
from everyone at the college, with a quick game you can play with whoever
posted one.

It is deliberately **not** a second Discover. Nothing done here becomes a like,
a match or a Duo, there is no ranking and no progress, and everything it
creates is temporary:

| What | How long it lives | Where |
|---|---|---|
| A post and its photo | 24 hours | `campus_posts`, then deleted by housekeeping |
| A like | As long as its post | `campus_post_likes` |
| A game invitation | 60 seconds | Redis only |
| A game | While it is played (10 min cap) | Redis only |
| A report | Until moderation closes it | `reports`, `moderation_cases` |

## Decisions

- **One college.** A post is visible only to the author's own college, taken
  from the viewer's verified membership and never from the request.
- **Posts last a day.** `POST_LIFETIME` (`modules/campus/service.py`) is the
  single place that says so. The feed filters on `expires_at`, so a post stops
  showing the moment it expires, whether or not housekeeping has run yet.
- **Only the author sees the like count.** `CampusPostOut.likeCount` is `null`
  on everyone else's posts, so nobody is counting anyone, and the author never
  learns *who* liked (`campus:post:likes` carries a number, not names).
- **A game needs consent.** Play sends an invitation; the author has 60 seconds
  to accept. Declining starts a 10-minute cooldown for that direction, so "no"
  cannot be asked around.
- **A game is never saved.** It lives in Redis and is gone afterwards: no
  score, no history, nothing on either profile. The end screen says so.
- **Three reports hide a post**, the same threshold as Confessions (D8), and a
  report hides that author's posts for the reporter at once (BR-29).
- **A post's photo and a profile photo can never swap.** `MediaPurpose`
  separates them, `set_profile_photos` refuses a `campus_post` asset and
  `create_post` refuses a `profile_photo` one, so deleting one can never reach
  the other.

## Who can see a post

One rule, `service._visible`, used by the feed and by every single-post action:

- it is from the viewer's college, has not expired, and is not hidden;
- its photo is `READY` and its author is an active student with a finished
  profile;
- neither has blocked the other, and the viewer has not reported that author.

The viewer's own posts are always in their own feed while they last.

## API

Every route needs a signed-in, college-verified student who has passed the live
check (`CurrentStudentDep`).

| Method | Path | Notes |
|---|---|---|
| `GET` | `/v1/campus/feed` | `cursor`, `limit` (1–50). Newest first |
| `POST` | `/v1/campus/posts` | `mediaAssetId`, `caption` (≤220; no phone number, username, link or other app on any plan: 422 `contact_details_refused`, since the whole campus reads it). 6 a day |
| `DELETE` | `/v1/campus/posts/{id}` | The author's own; deletes the photo too |
| `PUT`/`DELETE` | `/v1/campus/posts/{id}/like` | Idempotent either way |
| `POST` | `/v1/campus/games/invites` | `postId`. 20 an hour |
| `POST` | `/v1/campus/games/invites/{id}/accept` | Starts the game; returns it |
| `POST` | `/v1/campus/games/invites/{id}/decline` | Starts the cooldown |
| `DELETE` | `/v1/campus/games/invites/{id}` | The inviter withdraws |
| `GET` | `/v1/campus/games/{id}` | The game as the caller sees it |
| `POST` | `/v1/campus/games/{id}/picks` | `round`, `choice`. A pick is final |
| `POST` | `/v1/campus/games/{id}/leave` | Ends it for both |

Reporting a post goes through the app's one reporting endpoint,
`POST /v1/reports` with `subjectType: "post"`.

Refusals worth knowing: `profile_required` (403), `post_not_found` (404),
`photo_already_posted` (409), `cannot_like_own_post` (422),
`invite_pending` / `invite_cooldown` / `partner_busy` / `already_playing`
(409), `invite_expired` (410), `game_over` (409), `games_unavailable` (503,
Redis is down).

## Posting a photo

The same media pipeline as a profile photo, with a different purpose:

1. `POST /v1/media/uploads` with `purpose: "campus_post"` → a presigned form;
2. the browser POSTs the file straight to the store;
3. `POST /v1/media/{id}/complete` → processing, then moderation, then `READY`;
4. `POST /v1/campus/posts` with that asset id.

The composer uploads as soon as a photo is picked, so it is usually ready by
the time the caption is written. An asset that is never posted is swept by the
media worker after 24 hours; the sweep excludes assets attached to a live post
(`~exists(CampusPost.media_asset_id == MediaAsset.id)`).

## The game (This or That)

Five questions (`thisOrThat.campusRounds`) drawn at random from the Duo activity
content, so the app already has the words for them (`lib/activities.ts`). The
`tiebreak` cards, which close a Duo's hand, are left out.

Redis keys, all self-expiring:

| Key | Holds | TTL |
|---|---|---|
| `campus:invite:{id}` | The invitation | 60 s |
| `campus:pending:{from}:{to}` | One open invitation per pair and direction | 60 s |
| `campus:cooldown:{from}:{to}` | Set when declined | 10 min |
| `campus:busy:{user}` | The game they are in (one at a time) | 10 min |
| `campus:game:{id}` | The game: players, questions | 10 min |
| `campus:game:{id}:picks` | `{round}:{user}` → choice | 10 min |
| `campus:game:{id}:end` | `finished` or `left:{user}` | 2 min |

What keeps it honest:

- **Answering is a claim.** `_take` reads the invitation then deletes it; only
  the caller whose `DEL` returns 1 proceeds, so accept-twice, or accept-while-
  withdrawn, cannot both succeed.
- **A pick is final.** `HSETNX`, so a second pick for a round changes nothing
  and a retried request is safe.
- **Nothing is revealed early.** A round's picks are returned only once both
  are in, and a pick is accepted only for the round being played, so neither
  player can read ahead by skipping forward.
- **Ending happens once.** `SET …:end NX` decides, then both players' `busy`
  keys are released (compare-and-delete, so it never frees a later game).

Both players hear `campus:game:updated` over the existing WebSocket and
re-read; the game page also polls every 4 s while a round is open, so a missed
event only ever costs a moment.

## Housekeeping and moderation

- `expire_campus_posts` (every 5 min, `infra/jobs.py`) deletes posts past their
  day and marks their photos deleted for the media worker to purge. A post
  under an **open** moderation case waits for the case, so moderators can still
  see what was reported.
- A reported post appears in the operator console's case view with its photo,
  caption and report count; Remove content hides it.

## Tests

- `backend/tests/campus/test_posts.py` — visibility (college, blocks,
  suspension, reports), posting rules, the purpose separation, likes and who
  sees the count, delete, expiry, the open-case hold, paging.
- `backend/tests/campus/test_games.py` — invitations (consent, cooldown,
  withdrawal, blocks), one game at a time, picks staying hidden until both are
  in, a full game, leaving, and that nothing reaches the database.
- `frontend/src/lib/campus.test.ts` — caption cleaning, the time-left label,
  the poster row, and the game's summary.
