# Phase 11: Testing

Everything runs against the real local stack: PostgreSQL, Valkey, Mailpit and
RustFS from docker compose. The browser tests use Edge.

## Backend (pytest)

| File | What it proves |
|---|---|
| `tests/duos/test_duos.py` | A like-back opens a Duo for both: members' rows, the snapshot from each side, and one `match.created` event with ids only |
| | Only the two members reach it: 404 `duo_not_found` for anyone else and for unknown ids; 401 signed out |
| | Seen is stamped by the server (a client time is refused as 422); mute is each member's own; neither changes `version` |
| | Seen and mute have request limits (429) |
| | Unmatch ends it for both (410 on every endpoint, gone from Matches), records `unmatched` and who did it, bumps the version, and emits `duo.ended` once, even when repeated |
| | A block ends it, and the 410 says nothing about blocking |
| | Blocks work both ways across Discover (feed and profile), likes, likes received, Matches and the Duo |
| | A suspended partner disappears (404, gone from Matches) while the Duo stays active; they're signed out; restoring brings the Duo back, but not their old sessions |
| | A ban ends their Duos; sign-in gets `account_banned` |
| | Matching again after an unblock reopens the same Duo, with fresh member state and a new version |
| `tests/moderation/test_reports.py` | Reports about one person share one case with a count, and a repeat report changes nothing |
| | A closed case stays closed, and a new report opens a new case |
| | A Duo report is for members only (404 otherwise); it's about the other person; the Duo carries on; the audit keeps the reason, not the detail |
| | An ended Duo can still be reported |
| `tests/moderation/test_actions.py` | Every decision is kept with its operator and reason, audited, and closes its case; its reports are marked actioned |
| | A warning emits `moderation.warned`; acting on a closed case is refused |
| | Dismissing changes nothing for anyone |
| | Removing a photo: it must be the reported student's; it's taken off the profile, deleted and purged from the store; the profile keeps working |
| | Suspending through a case signs the student out and emits `account.restricted` |
| | Operator mistakes (no reason, no operator, unknown email, restoring an active account) are refused and record nothing |
| | The queue lists open cases; the CLI parses the moderation commands |
| `tests/outbox/test_outbox.py` | An event exists only if its transaction commits |
| | Each handler for a topic is called once; a topic with no handler is still marked dispatched |
| | A failing handler is retried with backoff, then marked failed after the last attempt; only the error's class name is recorded |
| | Two dispatchers draining 60 events at once deliver each exactly once |
| | A crash after the handler re-delivers the event after the stale lock expires, and the idempotent effect happens once |
| | A commit wakes a running dispatcher at once, even with a 60 s poll |
| | Dispatched events are purged after a week |
| | Operators can list and retry failed events |

Existing tests changed for this phase:
- The report rate-limit test patches the limit where it now lives
  (`moderation.reports`).
- The migration round-trip counts four new tables.

## Frontend (Vitest)

- `services/duos/HttpDuoService.test.ts`:
  - maps the snapshot and member state;
  - 410 and 404 reach the caller;
  - seen sends what was seen, never a time;
  - mute;
  - a Duo report's body.
- `state/social.test.ts` (`withServerDuo`):
  - adds a server Duo under its id;
  - renames a Duo saved under the old id and keeps its content;
  - takes mute from the server;
  - only moves seen times forward;
  - restarts a Duo that ended on the device but is open on the server;
  - returns the same state when nothing changed.
- `services/likes/HttpLikesService.test.ts`: matches carry `version` and `me`.

## Browser (Playwright)

`e2e/duos.spec.ts` (Phase 11 milestone, on the campus `e2e-duos.ac.in`):

1. Alice and Bob match through the API.
2. Alice opens the Duo from Matches. Its address is the server's match id.
3. She mutes it, clears localStorage and reloads. The switch is still on,
   because mute comes from the server.
4. She reports Bob from inside the Duo. The Duo carries on after a reload.
5. Bob blocks her. Her Duo shows "Couldn't find this Duo.", nothing on screen
   mentions a block, and Bob is gone from her Matches.

`e2e/discover.spec.ts` now has an explicit 120 s timeout. It makes three
students through the API, and ran within 2 s of its old 60 s limit.

## Results

| Check | Result |
|---|---|
| ruff, ruff format, mypy strict (110 files) | clean |
| pytest | **579 passed** (549 before this phase) |
| Alembic check | clean; the migration also downgrades (the suite rebuilds from base) |
| Smoke boot | pass (the outbox dispatcher starts and stops with the API) |
| eslint, `tsc -b`, `vite build` | clean |
| Vitest | **89 passed** (80 before) |
| Playwright (Edge, real stack) | **20 passed** (19 before) |
| `npm audit` | 0 vulnerabilities (React Router 7.18.4) |
| pip-audit | not re-run: no Python dependency changed |

