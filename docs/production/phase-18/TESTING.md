# Phase 18 testing (notifications & settings)

## Backend

`tests/notifications/test_notification_models.py` (4 tests) covers the model
and the collapsing rule.

Settings are exercised indirectly but meaningfully by
`tests/chat/test_chat.py::test_reading_and_receipts_go_both_ways_or_not_at_all`,
which turns read receipts off through `PATCH /v1/me/settings` and asserts the
effect on both students' views. That test had been left **failing** since the
settings response gained its extra fields; it now reads the one field it is
about rather than asserting exact equality, and passes.

## Frontend

`useNotifications` holds the optimistic-with-rollback behaviour for marking
read, and `useUnreadNotifications` the badge. Both are thin wrappers over the
service.

## Known gap, stated plainly

There are **no API-level tests** for the notification endpoints. Listing,
marking one read, marking all read, the unread count, and the ownership
boundary are not covered by an automated test.

The ownership rule is the one worth asserting, and is currently enforced by
code review rather than by a test:

| Test that should exist | Why |
|---|---|
| A student cannot mark another student's notification read | The core authorization rule |
| The unread count matches the unread rows | A counter that can drift |
| `read-all` marks only the caller's | A bulk write with a scope |
| A like notification does not name who liked you | A privacy guarantee that routes around Likes You if broken |
| An outbox event produces exactly one notification | Deduplication under retry |

These were not written in this pass and are not claimed as done.

## Commands

```powershell
cd backend; .venv\Scripts\python -m pytest tests/notifications tests/chat -q
cd frontend; npx vitest run
```
