# Phase 18 API (notifications & settings)

## Notifications

All routes need a session (`CurrentUserDep`) and are scoped to that student.

### `GET /v1/notifications`

Query: `limit` (1–100, default 50).

```json
{
  "items": [
    {
      "id": "...",
      "kind": "message",
      "sourceId": "<duo id>",
      "title": "New messages",
      "body": "Aarushi sent you a message",
      "collapsedCount": 3,
      "read": false,
      "createdAt": "2026-10-17T..."
    }
  ],
  "unreadCount": 4
}
```

`kind` is one of `match`, `like`, `message`, `invitation`, `moment`.
`collapsedCount` folds repeats of the same thing, so three messages are one
row saying "3 in all" rather than three rows.

A `like` notification deliberately does **not** name who liked you: that is
behind Likes You.

### `GET /v1/notifications/unread-count`

`{ "unreadCount": 4 }` — for the badge on Profile, without fetching the list.

### `POST /v1/notifications/{id}/read`

`204`. Matched by `(id, user_id)`, so another student's notification cannot be
marked.

### `POST /v1/notifications/read-all`

`204`. Marks only the caller's unread rows.

## Settings

### `GET /v1/me/settings`

```json
{
  "readReceipts": true,
  "appearance": "system",
  "incognito": false,
  "notifyNewMatches": true,
  "notifyLikes": true,
  "notifyMessages": true,
  "notifyInvitations": true,
  "notifyMoments": true,
  "version": 3
}
```

A student with no row yet gets these defaults. A **failed** read is an error,
not these defaults — reporting `incognito: false` to someone who turned it on
would show the switch in the wrong position and the next save would turn their
own privacy off.

### `PATCH /v1/me/settings`

Any subset of the fields above. `version` guards against a stale save
overwriting a newer one.

`incognito` is enforced in SQL by Discover (`_visible()`), not by the client:
an incognito student is hidden from anyone they have not already liked.

## Consumers

- `frontend/src/services/notifications/HttpNotificationService.ts` →
  `hooks/useNotifications.ts` → `pages/Notifications.tsx` and the badge on
  `pages/Profile.tsx`.
- `frontend/src/services/settings/HttpSettingsService.ts` for read receipts.
