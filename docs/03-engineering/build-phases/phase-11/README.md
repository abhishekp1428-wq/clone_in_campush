# Phase 11: Safety core and Duo foundation

**Status: COMPLETE** (2026-09-26). Roadmap Phase 12, minus what Phases 9–10 already built.

Details: [IMPLEMENTATION.md](IMPLEMENTATION.md), [API.md](API.md), [TESTING.md](TESTING.md), [SECURITY.md](SECURITY.md), [MANUAL_SETUP.md](MANUAL_SETUP.md), [DONE.md](DONE.md).

## Goal

Two real students can be connected safely, and every later Duo feature has a
Duo on the server to build on.

## Plan (as carried out)

### The Duo on the server

- A Duo **is** the pair's match (`matches.id`); there is no second identity.
  `matches` gains:
  - `version`, bumped on every change a snapshot shows;
  - `end_reason` (`unmatched`, `blocked`, `banned`);
  - `ended_by_id`.
- `duo_members`: one row per person per Duo (`last_seen_at`,
  `moments_seen_at`, `muted`). Rows are created in the like transaction that
  makes the match, and backfilled for existing matches.
- New module `app/modules/duos`:
  - `GET /v1/duos/{duoId}` (DU1): the snapshot;
  - `POST /v1/duos/{duoId}/seen` (DU2): stamped with server time, never the device's;
  - `PATCH /v1/duos/{duoId}/member-settings` (DU3): mute.
- Status codes:
  - not a member, or no such Duo: **404**, the codebase's rule for other
    people's resources (Phase 0 said 403; 404 doesn't reveal that a Duo exists);
  - the Duo ended: **410** `duo_ended`, with no reason (a blocked student only
    learns that it ended);
  - the partner is suspended: **404**. A suspended student simply
    disappears (Phase 0 §6).
- One function ends a Duo (`duos.service.end_duo`). Unmatch, block and ban
  all call it, and it writes a `duo.ended` outbox event.
- `GET /v1/matches` items gain the student's own Duo state (`me`) and the
  Duo's `version`, so the app's list of Duos and their seen/muted state are
  the server's.

### One interaction policy

`app/modules/moderation/policy.py`:

- `can_interact(db, a, b)`: both accounts are active and neither has
  blocked the other.
- The SQL pieces Discover's visibility query uses (`account_usable`,
  `not_blocked_between`), so Discover, likes, matches and Duos apply the
  same rule.

### Account status

- `UserStatus` gains `banned`.
- Suspending or banning revokes every open session. (`resolve_session`
  already refuses inactive accounts; revoking means lifting a suspension
  doesn't bring old sessions back.)
- A **ban** ends the student's Duos (reason `banned`).
- A **suspension** only hides them: their Duos, matches and profile disappear
  for everyone until it's lifted.

### The transactional outbox

- `outbox_events` is written with `app.infra.outbox.emit(db, topic, payload)`
  in the same transaction as the change it describes. A rollback leaves no
  event.
- `OutboxDispatcher` works like the photo worker:
  - it claims events with `FOR UPDATE SKIP LOCKED`, calls every handler for
    the topic, and marks each event dispatched;
  - it retries with backoff and dead-letters after a few attempts.
- Handlers must be idempotent (delivery is at least once).
- It runs in the API (`OUTBOX_WORKER=embedded`, the default) or in
  `python -m app.worker`.
- Topics this phase: `match.created`, `duo.ended`, `account.restricted`,
  `moderation.warned`. Their consumers are the realtime gateway (Phase 12)
  and notifications (Phase 18). An event with no consumer yet is marked
  dispatched.

### Reports and moderation

- `POST /v1/reports` moves to `app/modules/moderation`.
  - Subject types: `profile`, and now `duo` (a report made inside a Duo).
    `message` and `confession` join when those exist on the server
    (Phases 13 and 17).
  - One report per reporter per subject.
  - A report hides the person from the reporter, and opens or updates the
    subject's **moderation case**.
- `moderation_cases`: at most one open case per subject, with a report count.
- `moderation_actions`: append-only. Every action has an operator and a
  reason, and is also written to `audit_logs`. The actions:
  - dismiss;
  - warn;
  - remove content (a profile photo, this phase);
  - suspend;
  - ban;
  - restore.
- Operator CLI: `python -m app.cli moderation cases|case|act|suspend|ban|restore`.
  The console is Phase 20.

### Frontend

- A Duo's id **is** the server's match id. Duos kept on the device under
  the old `duo-<profileId>` id are renamed when the match list arrives.
- `DuoService` (HTTP): the snapshot, seen and mute.
  - Seen is sent at most every few seconds, and when the Duo is left.
  - Mute is saved on the server.
- The Duo's Report sends a `duo` report.
- Suspended and banned sign-ins get their own messages.
- React Router is upgraded to 7.18 (audit A-15).

The contents of a Duo (messages, activities, rooms, moments) stay on the
device until Phases 13–16 move them.

### Tests

- Blocks in both directions, across discovery, likes, matches and Duos.
- A suspended student:
  - is refused, including in an open session;
  - vanishes for their matches;
  - comes back when restored.
- A ban ends the Duos.
- Duos: 404 for a non-member, 410 once ended.
- Seen and mute are the server's.
- Reports: dedupe, cases, and Duo reports only by members.
- The outbox:
  - an event is written only when its transaction commits;
  - dispatch is at least once, with retries and dead letters;
  - two dispatchers never take the same event;
  - a crash between the handler and the commit re-delivers the event, and
    an idempotent handler copes with that.
- Playwright: a match's Duo opens under the server's id, mute survives a
  reload, and a block ends the Duo for the other student.
