# Phase 15: Duo rooms, invitations and shared media

**Status: COMPLETE** (2026-10-06). Roadmap Phase 15; the second brief's
"Phase 15 Duo Rooms" (see
`docs/05-audits-and-qa/production-audit/phase-11-20/PHASE_11_20_BASELINE.md`).

Details: [IMPLEMENTATION.md](IMPLEMENTATION.md), [API.md](API.md), [TESTING.md](TESTING.md), [SECURITY.md](SECURITY.md), [MANUAL_SETUP.md](MANUAL_SETUP.md), [PROVIDER_RESEARCH.md](PROVIDER_RESEARCH.md), [DONE.md](DONE.md).

## Goal

Every room works with a real partner: both students in a room see, and hear,
the same thing.

## Plan (as carried out)

### The catalogue (decision D5)

- The demo tracks and films (fictional, made in the browser) are one JSON
  package: `frontend/src/data/demoCatalogue.json`.
- The server's copy (`backend/app/modules/rooms/catalogue.json`) is
  byte-identical, which a test enforces. The server checks every track and
  film id against it and knows each length. Queue items carry the
  catalogue's title, artist and length.
- No licensed provider: [PROVIDER_RESEARCH.md](PROVIDER_RESEARCH.md) records
  why (Spotify's and TMDB's terms for a paid app, YouTube's player rules).
- The simulated partner's `leans` are gone from the catalogue.

### Data (migration 0009)

- **`duo_invitations`**: to a room, optionally an activity in it.
  - At most one pending per Duo and room (a partial unique index).
  - They expire after 24 hours.
  - They're "seen" once the invited member has looked.
- **`duo_queue_items`**: each track once per Duo, in order. A new Duo starts
  with the catalogue's starter songs, added by nobody.
- **`duo_track_reactions`** and **`duo_scene_reactions`**: one per member
  per song or film. Both reacting keeps the "song loved" or "movie night"
  moment (`duo_moments`, once).
- **`duo_media_states`**: per Duo, the music and the film. Each is the item,
  playing or not, the position at `effective_at`, and the version that last
  set it, all stamped by the server.

### API

- DU1+: `GET /v1/duos/{id}/rooms` returns everything shared in the rooms.
- DU4: `POST …/invitations`. DU5: `POST …/invitations/{id}/response`.
  Also `POST …/invitations/{id}/seen`.
- DU6: `POST …/music/queue`. DU7: `PUT …/music/reactions/{trackId}`.
- DU8: `GET …/media` (for a late joiner) and
  `POST …/media/{music|movie}/commands`, also the socket command
  `media:command`.
- DU10: the film is set when a movie pick settles (Phase 14's choose, now in
  the same transaction) and cleared with the `clear` command.
- DU11: `POST …/movie/scene-reactions`.

### Shared playback

- The server applies `play`, `pause`, `seek`, `select`, `next` and `clear`
  one at a time under the state's row lock. Each gets the server's time and
  the next version, so of two states the higher version is always the newer.
- `next` names the item that ended: both members' apps may send it, and it
  moves on once.
- `media:state` carries the server's time, so each app places the position on
  its own clock.
- A member's app follows the shared state once the student has tapped play.
  Sound never starts without a tap; a tap while the other person is already
  playing means "listen along".
- Leaving the Duo stops that device. If the other person isn't around, the
  shared playback pauses where it is.

### Housekeeping

A periodic job runner (`app/infra/housekeeping.py`) runs where the outbox is
delivered: inside the API by default, or the worker. Its first job expires
invitations and tells both members.

### Realtime

`invitation:new` and `invitation:updated`, `queue:added`, `track:reaction`,
`scene:reaction`, `media:state`, plus the `media:command` command (Phase 12's
`EVENTS.md`).

### Frontend

- A `roomsService`. The rooms load with the Duo and stay current through the
  events.
- `useSharedPlayback` in the Duo layout keeps the device's players with the
  server.
- The Music Room's play, pause, seek, skip, queue and reactions are shared.
  So are the Movie Room's play, pause, seek, "Watch something else" and
  "That scene…".
- Invitations are sent, seen, answered and expired by the server. The
  device's scheduler is gone, and so is every room saved on the device; only
  this device's subtitles choice stays.
- Song Swap's songs join the shared queue on the server.
- The demo catalogue's players are renamed `DemoMusicService` and
  `DemoMovieService`: they make sound and pictures on the device from the
  shared package, and decide nothing.
