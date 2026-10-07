# Phase 15: Implementation

## Database (migration `5b8d1e0c3f27`, `20261006_0009_duo_rooms.py`)

| Change | Why |
|---|---|
| `duo_invitations` (`match_id`, `from_user_id`, `room`, `activity`, `status`, `seen_at`, `responded_at`, `expires_at`) | Invitations. `room` is one of six rooms; `activity`, when given, must be in that room |
| Partial unique index `(match_id, room) WHERE status = 'pending'` | One pending invitation per Duo and room: they can't cross or pile up |
| Index on `expires_at WHERE status = 'pending'` | The expiry job finds due invitations without scanning |
| `duo_queue_items` (`match_id`, `track_id`, `added_by_id` null for starter songs, `position`), unique `(match_id, track_id)` and `(match_id, position)` | The queue: each track once, in order. Adding takes the Duo's row lock, so positions never collide |
| `duo_track_reactions` (`match_id`, `track_id`, `user_id`) primary key; `duo_scene_reactions` (`match_id`, `movie_id`, `user_id`) primary key | One reaction per member per song or film, stored as keys |
| `duo_media_states` (`match_id`, `media`) primary key; `queue_item_id` or `movie_id`, `playing`, `position_ms`, `effective_at`, `version`, `updated_by_id` | Shared playback. Commands lock the row; `version` goes up with each |

## Backend

- **`app/modules/rooms/catalogue.py`** loads `catalogue.json` (the app's
  `demoCatalogue.json`): tracks with lengths, films with screening lengths,
  and the starter queue. Activity content's track and film ids come from it.
- **`music.py`**:
  - `ensure_queue` adds the starter songs on first use (`ON CONFLICT DO
    NOTHING`, so two first looks add them once);
  - `add_tracks` takes the Duo's lock, skips tracks already queued, gives
    positions and emits `queue.added`.
- **`media.py`**:
  - `states` makes both rows on first use, cueing the first song;
  - `command` locks the state, works out the position now (never past the
    end), applies the action and stamps `effective_at`, the next `version`
    and `updated_by`, then emits `media.changed`;
  - `next` with a `from_item_id` that isn't current changes nothing (two
    members sending it move on once);
  - at the end of the queue it goes back to the first song, paused;
  - `set_movie` cues a chosen film.
- **`invitations.py`**:
  - `send` takes the Duo's lock and expires its due invitations first. It
    then returns the sender's pending invitation to that room, refuses one
    that would cross theirs (409 `invitation_waiting`), or sends a new one;
  - `respond` and `mark_seen` are for the invited member only;
  - `expire_due` is an `UPDATE … RETURNING`, emitting `invitation.changed`
    for each;
  - `ACTIVITY_ROOM` maps each activity to its room, tested against the app's
    `config/activities.ts`.
- **`service.py`** (endpoints):
  - `rooms` (the snapshot), `media_states`, `add_to_queue`,
    `react_to_track` and `react_to_scene` (the film must be the one being
    watched). Either reaction keeps its moment through `duos/moments.keep`
    once both have reacted;
  - `command`.
- **`router.py`**, with limits per student:
  - reads, 120 a minute;
  - queue, 30;
  - reactions, 60;
  - media, 120;
  - invitations, 20;
  - answers, 60.
- **`app/modules/duos/moments.py`**: `keep` and `kept`. One place for moments,
  one per (Duo, source key), used by activities and rooms.
- **Activities** (`activities/service.py`):
  - a Song Swap's reveal adds both songs to the queue, each added by its
    picker;
  - choosing a film sets the Movie Room's film for both;
  - both happen in the same transaction.
- **Housekeeping** (`app/infra/housekeeping.py`, `app/infra/jobs.py`): a job
  runner for the API (with `OUTBOX_WORKER=embedded`) and the worker. Its
  first job is `expire_invitations`, every 60 s.
- **Realtime**:
  - `realtime/rooms_events.py` turns the five outbox topics into
    `invitation:*`, `queue:added`, `track:reaction`, `scene:reaction` and
    `media:state`, built for each member at delivery, and dropped for an
    ended Duo;
  - `gateway.py` handles `media:command`. It needs the Duo joined and runs
    the same service; a refused command gets `error` on that connection.

## Frontend

- **Catalogue**:
  - `data/demoCatalogue.json` with typed, checked views in
    `data/demoCatalogue.ts`;
  - `data/music.ts` and `data/movies.ts` re-export it;
  - the dead `leanScore` and `moviePickOptions` are removed (the server picks
    film options).
- **`services/rooms`**:
  - `RoomsService` and `HttpRoomsService`;
  - `toPlayback` turns the server's state into the device's clock: `at` is
    when the position held, here;
  - `lib/playback.ts` (`positionNow`).
- **Realtime client**: the room events, and `mediaCommand`, which returns
  false when there's no open connection to that Duo (the provider then uses
  REST).
- **State** (`state/duo/rooms.ts`):
  - merges of the server's rooms, invitations, queue items, reactions (with
    the moment's words, once) and playback (the higher version wins, or
    `force` after a refused command);
  - `withCommand` shows the viewer's own command at once as the next version;
    the server's state then replaces it.
- **Provider**:
  - `loadRooms` (on Duo open and after a reconnect);
  - `mediaCommand` (socket, else REST; on failure it re-reads the media);
  - `addToQueue`, `reactToTrack` (the same emoji again takes it back),
    `reactToScene`, `sendInvitation`, `respondToInvitation`, `seeInvitation`;
  - event handling;
  - a 410 ends the Duo only for `duo_ended`, not for an expired invitation;
  - the device scheduler (`state/duo/scheduler.ts`) is deleted; a one-minute
    clock remains for time words.
- **`hooks/useSharedPlayback.ts`** (in `DuoLayout`):
  - follows the shared music and film with the device's players, but plays
    only after the viewer chose to (`listen`);
  - says `next` at a track's end;
  - pauses the film for both at the end of a screening;
  - on leaving the Duo, pauses the shared state if the other person is
    offline or away.
- **Screens**:
  - Music Room: shared play, pause, seek, skip and queue; "listen along"; the
    partner line from presence and the shared state; reactions to the
    server; "added by" can be nobody (a starter song).
  - Movie Room: shared play, pause and seek; stepping out pauses the film for
    both (you watch it together); "Watch something else" clears it for both;
    "That scene…" saved on the server, with "You both reacted" once both have.
  - Duo home: invitations are sent, seen, answered and shown from the server,
    with errors as toasts.
  - Song Swap's "Play what they picked" selects the song for both.
- **Storage**: rooms and invitations are never saved on the device; only the
  subtitles choice is.
- **Copy**: the Duo settings no longer say the rooms stay on the device. The
  Privacy page says what the rooms keep on the server.
