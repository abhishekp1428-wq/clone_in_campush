# Phase 11: Implementation

## Database (migration `8d2f5a1c7e93`, `20260926_0006_safety_core.py`)

| Change | Why |
|---|---|
| `users.status` allows `banned` | A ban is permanent and ends the student's Duos; a suspension hides them until lifted |
| `matches.version` (bigint, default 1) | Bumped whenever the Duo's shared state changes (started, ended, started again), so a client can tell a snapshot is stale. Phases 12 to 16 bump it for everything they add |
| `matches.end_reason` (`unmatched`, `blocked`, `banned`), `matches.ended_by_id` | Kept for moderators. Members are only ever told "ended" |
| `duo_members` (`match_id`, `user_id`, `last_seen_at`, `moments_seen_at`, `muted`) | Each person's own state in a Duo. Rows are created with the match, and backfilled for every existing match |
| `reports.subject_type` allows `duo`; `reports.case_id` | Reports made inside a Duo, grouped into cases |
| `moderation_cases` | At most one **open** case per subject (a partial unique index); `report_count`; `resolution` once closed. Existing open reports were grouped into cases by the migration |
| `moderation_actions` | Append-only decisions: action, reason, operator (`actor_label`, or `actor_user_id` for Phase 20's admins), target, case, `content_ref` |
| `outbox_events` | The transactional outbox (below). A partial index covers the pending events |

The migration downgrades too. Rows that use the new values can't go back: `duo`
reports are deleted, and `banned` becomes `suspended`.

## A Duo is its match

There is no second identity: `matches.id` is the Duo's id everywhere, in the
API and in the app's URLs.

`app/modules/duos/lifecycle.py` is the only code that starts or ends one. It
imports no other feature module, so discovery, likes and moderation can all
call it.

- `started(db, match, liked_by=…)`: called in the like transaction that makes
  the match, or makes it again after a block was lifted. It upserts both
  members' rows with fresh state, and emits `match.created`.
- `end(db, match, reason, ended_by)`: ends an active Duo, bumps its version and
  emits `duo.ended`. It's called by:
  - unmatch (`likes.service.unmatch`);
  - block (`discovery.service.block`, which now locks the match row first);
  - ban (`end_all_of`).

`app/modules/duos/service.py` serves the members:

- `member_duo` checks, in order:
  1. membership (else 404 `duo_not_found`);
  2. that the Duo is open (else 410 `duo_ended`);
  3. that the two can still interact (else 404).
- `snapshot` builds the partner's card with the same code Discover and Matches
  use (`discovery.service.cards`).
- `mark_seen` and `set_muted` upsert the member's row. "Seen" is stamped with
  the server's clock; the request only says *what* was seen.

## One interaction policy

`app/modules/moderation/policy.py`:

- `account_usable()`: the account is active. It's a SQL fragment, used by
  Discover's visibility query and by Duos.
- `not_blocked_between(viewer, other)`: no block in either direction. Also a
  SQL fragment, used by Discover, Matches and Duos.
- `can_interact(db, a, b)`: the same two checks for a single pair (Duo
  endpoints, and from Phase 12 every socket message).

Discover's rules didn't change; they now come from this one place. The
matches list and Duos use `discovery.service.partner_rows`. It's Discover's
visibility minus two things:

- the "not reported by the viewer" exclusion: a report hides someone from
  Discover, but doesn't end or hide a Duo;
- the college and photo requirements: a Duo stays open while the two can
  interact.

## Account status

- `ensure_active` (sign-in) refuses `banned` with `account_banned`.
- `resolve_session` already refused any account that isn't active.
- `moderation.actions._restrict` also revokes every open session when it
  suspends or bans, so lifting a suspension doesn't bring old sessions back.
- A suspended student disappears:
  - Discover, likes received, profile views, Matches and their Duos all
    exclude them;
  - their Duos stay `active`, so restoring them brings everything back.
- A ban also ends their Duos (`end_reason = banned`).

## The transactional outbox (`app/infra/outbox.py`)

- `emit(db, topic, payload)` adds a row to the caller's transaction. A
  SQLAlchemy `after_commit` hook wakes this process's dispatchers straight
  away; other processes pick the event up on their next poll (1 s).
- `OutboxDispatcher`:
  - claims up to 20 due events with `FOR UPDATE SKIP LOCKED`;
  - calls every handler registered for the topic, in order;
  - marks the event dispatched.
- A handler that raises: the event is retried after 1 s, 5 s, 30 s, 2 min and
  10 min; after 6 attempts it is marked failed. Only the exception's class
  name is recorded, never its message.
- A dispatcher that dies holding events: its lock goes stale after 2 minutes
  and another dispatcher takes the events over.
- Settling an event checks the lock time, so a dispatcher that lost its lock
  can't overwrite the outcome of the one that took over.
- Delivery is at least once: handlers must be idempotent, using the event's
  id. Events with no handler (every topic until Phase 12) are marked
  dispatched.
- Dispatched events are purged after 7 days.
- Where it runs: `OUTBOX_WORKER=embedded` (the default) runs it in the API.
  `python -m app.worker` always runs it, next to the photo worker.
- Operators: `python -m app.cli outbox failed` and `outbox retry --id … | --all`.

| Topic | Emitted by | Payload | Consumers |
|---|---|---|---|
| `match.created` | the like that makes a match | `duoId`, `members`, `likedBy` | realtime `match:new` (Phase 12), notifications (Phase 18) |
| `duo.ended` | unmatch, block, ban | `duoId`, `members` (no reason) | realtime `duo:ended` + eviction (Phase 12), content removal (Phase 16) |
| `account.restricted` | suspend, ban | `userId`, `status` | realtime eviction (Phase 12) |
| `moderation.warned` | a warning | `userId`, `actionId` | the in-app notice (Phase 18) |

## Reports and moderation

`app/modules/moderation/reports.py` (`POST /v1/reports` moved here from
discovery; the URL is unchanged):

- `profile`: anyone with a profile on the reporter's campus (as before).
- `duo`: a Duo the reporter is in, even an ended one. The report is about the
  other member.
- The report is inserted with `ON CONFLICT DO NOTHING` (one per reporter per
  subject). Only a new report joins the subject's open case: an upsert on the
  partial unique index, which adds 1 to `report_count`.
- The audit row keeps the reason and the target, never the detail.

`app/modules/moderation/actions.py` holds the decisions: `act_on_case` and
`act_on_account`.

- Each takes an `Operator` (a label now; an admin account in Phase 20) and a
  reason of 3 to 500 characters. Missing either is refused.
- Each writes a `moderation_actions` row and an audit row
  (`moderation.<action>`) in the same transaction as its effect.
- Acting on a case closes it, and marks its reports actioned (or dismissed).
- `remove_content` takes `photo:<asset id>` for this phase:
  - the photo must belong to the reported student;
  - it goes through `media.service.delete_asset` (the photo minimum doesn't
    apply to moderators), then the profile's completeness is recomputed and
    the stored objects are purged.

`app/modules/moderation/admin.py` renders the queue and one case for the CLI.
Reporters appear as a short reference, never by name or email.

## Frontend

- `services/duos`: the `DuoService` interface and `HttpDuoService`
  (`get`, `markSeen`, `setMuted`, `report`).
- `ServerMatch` gains `version` and `me`.
- A Duo's id is the server's:
  - `newDuo(id, profileId, now)`;
  - `withServerDuo` replaces `withDuoFor`, and `duoIdFor` is gone;
  - Discover's and Matches' match moment open `activeDuoWith(duos, profileId)`.
- `AppProvider`:
  - `refreshMatches` keys Duos by the server's id; the `matchIds` map is gone;
  - `syncDuo` runs when a Duo opens (`DuoLayout`): 410 ends it on the device,
    404 re-reads the matches;
  - `markDuoSeen` tells the server at most every 4 s per Duo;
  - `markMomentsSeen` tells it when there was something new;
  - `setDuoMuted` is async and moves the switch back on failure.
- The Duo settings sheet's Report sends a `duo` report
  (`duoService.report`).
- `lib/authErrors.ts` has a message for `account_banned`.
- React Router is 7.18.4 (the `future` flag it needed is now the default).
  `npm audit` reports 0 vulnerabilities.
