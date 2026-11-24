# Phase 16 API

## `GET /v1/duos/{duo_id}/moments`

Everything the two of them have done together, newest first (DU4).

**Auth**: session cookie; a verified student with a finished profile
(`CurrentStudentDep`).

**Authorization**: the caller must be one of the Duo's two members and the Duo
must be open to them (`member_duo`). Anyone else gets `404 duo_not_found` —
the same answer as a Duo that does not exist, so the endpoint does not confirm
that some other Duo is real.

### Query

| Name | Type | Default | Notes |
|---|---|---|---|
| `before` | ISO-8601 datetime | — | Continue from here. Pass the previous page's `nextBefore`. |
| `beforeId` | UUID | — | The other half of the cursor. Pass the previous page's `nextBeforeId`. |
| `limit` | int, 1–100 | 30 | Page size. |

The cursor is the **pair** `(before, beforeId)`. Two activities can finish
inside the same microsecond, and comparing on the timestamp alone would drop
whichever of them fell on the far side of a page boundary — a memory silently
missing from the wall. `beforeId` is optional, so a client that sends only
`before` still pages, just without the tie-break.

### Response `200`

```json
{
  "items": [
    {
      "id": "0193f2c1-...",
      "kind": "song_loved",
      "sourceKey": "song:trk-midnight-drive",
      "runId": null,
      "createdAt": "2026-10-16T18:04:11.212Z"
    }
  ],
  "nextBefore": "2026-10-16T18:04:11.212Z",
  "nextBeforeId": "0193f2c1-..."
}
```

- `kind` is a `MomentKind`: the eight activities, plus `song_loved` and
  `movie_night` from the rooms.
- `sourceKey` is `run:<id>`, `song:<trackId>` or `scene:<movieId>`. One moment
  exists per source, so this is also the client's dedupe key.
- `runId` is set when the moment came from an activity run.
- `nextBefore` and `nextBeforeId` are both `null` when the history is
  complete.

The response carries no sentence to display: the app words each moment from the
run or the catalogue entry its source points at.

### Errors

| Status | Code | When |
|---|---|---|
| 401 | `unauthorized` | No session. |
| 403 | `college_verification_required`, `human_verification_required` | Account not verified. |
| 404 | `duo_not_found` | Not the caller's Duo, or the other person is unavailable. |
| 410 | `duo_ended` | Unmatched, blocked or closed. |
| 422 | `unprocessable` | `limit` out of range, `before` not a datetime, or `beforeId` not a UUID. |

### Consumer

`frontend/src/services/duos/HttpDuoService.ts` → `duoService.moments()`, called
from `loadActivities` in `AppProvider` after the Duo's runs have loaded.
