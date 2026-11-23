# Phase 11: API

Every endpoint needs a verified student (a session, a verified college and a
passed live check), and a request from the app's origin. Errors are RFC 9457
problems.

## Duos (DU1 to DU3)

A Duo's id is its match's id (`matchId` in `GET /v1/matches`).

| Status | Code | When |
|---|---|---|
| 404 | `duo_not_found` | No such Duo, the student isn't one of its two members, or the other person is suspended |
| 410 | `duo_ended` | Unmatched, blocked or closed. The response never says which |
| 429 | `rate_limited` | Too many requests (below) |

### `GET /v1/duos/{duoId}`: the snapshot

Needs the student's finished profile (the partner's card is built for them).

```json
{
  "id": "0192…",
  "createdAt": "2026-09-26T08:30:00Z",
  "version": 1,
  "partner": { "profile": { "id": "…", "name": "…", "…": "…" }, "signals": [] },
  "me": { "lastSeenAt": null, "momentsSeenAt": null, "muted": false }
}
```

- `partner` is the same public card Discover and Matches show.
- `version` covers the Duo's shared state, not the student's own `me`.

### `POST /v1/duos/{duoId}/seen`

The body is `{"duo": true}` and/or `{"moments": true}`, and at least one must
be true (otherwise 422). The server stamps its own time; the device's clock
plays no part. It returns `me`. Limit: 240 a minute per student.

### `PATCH /v1/duos/{duoId}/member-settings`

The body is `{"muted": true|false}`. It returns `me`. Limit: 60 a minute per
student.

## Matches (MA1, changed)

Each item of `GET /v1/matches` gains:

- `version`: the Duo's version;
- `me`: the student's own Duo state.

The list shows a match while the two can interact. A report no longer hides a
match: that's what blocking is for. A suspended student's matches disappear
until the suspension is lifted.

## Reports (R1, changed)

`POST /v1/reports` (204), limited to 30 a day per student:

```json
{ "subjectType": "profile" | "duo", "subjectId": "…", "reason": "harassment", "detail": "…" }
```

- `profile`: `subjectId` is a profile id on the student's campus (unchanged).
- `duo`: `subjectId` is a Duo the student is in, open or ended. The report is
  about the other person. Anyone else gets 404 `duo_not_found`.
- Reporting the same subject again changes nothing.
- The reported person leaves the reporter's Discover. A Duo carries on.
- `message` and `confession` subjects arrive in Phases 13 and 17. Until then
  they're 422.

## Sign-in (changed)

A banned account gets 403 `account_banned` ("This account was closed for
breaking the guidelines."). Suspended accounts get `account_suspended`, as
before.

## Operator commands (not HTTP)

```
python -m app.cli moderation cases [--status open|closed] [--limit 50]
python -m app.cli moderation case --id <case id>
python -m app.cli moderation act --case <id> --action dismiss|warn|remove_content|suspend|ban
    --reason "…" --operator "name" [--content photo:<photo id>]
python -m app.cli moderation suspend|ban|restore --email <address> --reason "…" --operator "name"
python -m app.cli outbox failed [--limit 50]
python -m app.cli outbox retry --id <event id> | --all
```

## Outbox events (internal)

`match.created`, `duo.ended`, `account.restricted` and `moderation.warned`.
[IMPLEMENTATION.md](IMPLEMENTATION.md) lists their payloads and consumers.
None of them carries private content.
