# Phase 17 API (confessions wall)

All routes need a verified student (`CurrentStudentDep`) and are scoped to the
**viewer's own** college, taken from their verified membership and never from
the request.

No response contains an author id, name or handle.

## `GET /v1/confessions`

Query:

| Name | Values | Default | Meaning |
|---|---|---|---|
| `sort` | `latest`, `loved`, `mine` | `latest` | `loved` orders by `loves_count`; `mine` returns only the caller's |
| `limit` | 1–100 | 50 | |

```json
[
  {
    "id": "...",
    "text": "...",
    "createdAt": "2026-10-17T...",
    "loves": 12,
    "lovedByMe": false,
    "mine": false,
    "username": "student"
  }
]
```

`username` is a constant alias, not a handle — the wall is anonymous. The app
shows "Anonymous" and ignores it.

The order is the server's. Re-ranking one page by loves on the device would
only rank the posts that page happened to contain, which is why `sort` is a
request parameter rather than a client-side toggle.

## `POST /v1/confessions`

Body: `{ "text": "..." }`. No author field: the server takes it from the
session.

Validated server-side: 10–280 characters after whitespace normalisation and
control-character stripping, and refused with `422 unprocessable` if it
contains an `@handle`, a 10-digit phone number or an email address.

Response `201`: the created `ConfessionOut`.

Deliberately **not** retried by the client: a repeat would post the same
confession twice, and there is no idempotency key on this route.

## `POST /v1/confessions/{id}/love`

An atomic, idempotent toggle. `loves_count` is updated in the same transaction
as the `confession_loves` row.

Response `200`: `{ "loves": 13, "lovedByMe": true }`

## `DELETE /v1/confessions/{id}`

The original author only. `204`.

| Status | Code | When |
|---|---|---|
| 403 | `forbidden` | Not the author's to delete |
| 404 | `not_found` | Already gone, or another college's |

## `POST /v1/confessions/{id}/report`

Body: `{ "reason": "names_someone" | "harassment" | "fake_or_spam" | "other", "detail": null }`

Opens or joins a moderation case, the same queue as every other report. Three
reports auto-hide the post (decision D8).

**This route could not work before migration `b4d9f0a71c62`**:
`reports.subject_type` was `VARCHAR(7)` and `'confession'` is ten characters,
so every insert failed with *value too long*.

## Consumer

`frontend/src/services/confessions/HttpConfessionService.ts` →
`hooks/useConfessions.ts` → `pages/Confessions.tsx`.
