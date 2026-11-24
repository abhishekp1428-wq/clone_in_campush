# Phase 10 API

All routes are under `/v1`, need the session cookie, and follow the conventions in [phase-01/API_CONVENTIONS.md](../phase-01/API_CONVENTIONS.md): camelCase JSON, RFC 9457 problems with a stable `code`, and a trusted `Origin` on writes. "Student" means a signed-in account with a verified college membership and a passed live check (`CurrentStudentDep`). The routes that also need a finished profile answer `403 profile_required` without one.

The machine-readable contract is `backend/openapi/openapi.json`, with generated types in `frontend/src/services/api/schema.gen.ts`.

## `GET /v1/plans`: the catalogue

Student. The active plans in display order.

```json
{ "items": [
  { "id": "free", "name": "Free", "pricePaise": 0, "currency": "INR", "period": "week",
    "likesPerPeriod": 7, "badge": null, "isDefault": true },
  { "id": "crush_plus_weekly", "name": "Crush+", "pricePaise": 2900, "currency": "INR", "period": "week",
    "likesPerPeriod": 25, "badge": "Most flexible", "isDefault": false },
  { "id": "crush_plus_monthly", "name": "Crush+ Monthly", "pricePaise": 9900, "currency": "INR", "period": "month",
    "likesPerPeriod": 100, "badge": null, "isDefault": false }
] }
```

## `GET /v1/me/like-quota`: likes left (L3)

Student.

```json
{ "planId": "free", "allowance": 7, "used": 3, "remaining": 4,
  "periodStart": "2026-09-21T10:00:00Z", "periodEnd": "2026-09-28T10:00:00Z" }
```

Before the first like of a period (or after a plan change), this shows the full allowance with `periodStart` = now and `periodEnd` = now + the period length. Reading never starts a period.

## `POST /v1/likes`: like someone (L1)

Student with a finished profile. Header **`Idempotency-Key`** (8–128 of `A–Z a–z 0–9 _ -`) is required: the app sends a new UUID for each tap and reuses it for that tap's retries.

Request: `{ "profileId": "<public id>" }`. The public id comes from Discover, a profile view, or "Likes you".

Response `200`:

```json
{ "outcome": "matched", "matchId": "0b7c…", "quota": { "planId": "free", "allowance": 7, "used": 2, "remaining": 5, "periodStart": "…", "periodEnd": "…" } }
```

| `outcome` | Meaning |
|---|---|
| `liked` | The like is saved (or already was: a repeat like costs nothing). |
| `matched` | They like the student too. The match exists; `matchId` is set. A repeat like of a current match also answers `matched`. |
| `no_likes` | None left this period. **Nothing is saved.** `quota` shows when likes refill. |

| Status / `code` | When |
|---|---|
| `400 idempotency_key_required` / `idempotency_key_invalid` | No header, or not 8–128 of the allowed characters |
| `401 unauthenticated` / `session_expired` | No session, or it has ended |
| `403 college_verification_required`, `human_verification_required`, `profile_required` | Not yet a verified student with a profile |
| `404 profile_not_found` | Unknown id, or someone the student can't see: another campus, blocked either way, reported, suspended, unfinished, the student themself |
| `409 already_passed` | The student passed on them. Undo the pass first (only the last pass can be undone) |
| `422 idempotency_key_reused` | The same key was used for a different person |
| `422 validation_failed` | Body isn't `{profileId: uuid}` |
| `429 rate_limited` | More than 120 like requests a minute (with `Retry-After`) |

A replay of the same key within 24 hours returns the first response, including `no_likes`, and spends nothing.

## `GET /v1/matches`: the student's matches (MA1)

Student with a finished profile. Active matches, newest first, 50 a page, each with the other person's public card and shared context (the same DTO as Discover: no account ids, red flags, identity or scores). Someone the student can no longer see (blocked, suspended) is left out, so a page can hold fewer than 50.

Query: `cursor` (optional, at most 512 characters), the previous page's `nextCursor`. It is opaque, encrypted and bound to the student: a tampered or foreign cursor is `400 cursor_invalid`.

```json
{ "items": [ { "matchId": "0b7c…", "createdAt": "2026-09-25T16:30:00Z",
               "card": { "profile": { "id": "<public id>", "name": "…", "…": "…" }, "signals": [ … ] } } ],
  "nextCursor": null }
```

## `POST /v1/matches/{matchId}/unmatch`: end a match (MA2)

Student. `204`, for both people. Only the match's two people may end it: anyone else gets `404 match_not_found`, never `403`, so a match's existence isn't revealed. Ending an ended match changes nothing. The likes stay, so the two don't reappear in each other's Discover.

## Not in this phase

- Buying a plan (checkout, verification, webhooks) is roadmap Phase 20 (MW-030).
- Duo creation on the server is roadmap Phases 13–17 (MW-032). `matchId` is the boundary the Duo will hang off.
