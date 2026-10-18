# Phase 18 (Notifications & Settings): Done

Re-checked on 2026-10-17. The README claimed COMPLETE; the backend existed and
worked, but **nothing in the app consumed it**.

## What the re-check found

| Finding | Severity |
|---|---|
| Notifications had no frontend at all: no service, no screen, no badge. The endpoints were in the OpenAPI document and in the generated types, and no code imported them. A student could not see a single notification | **P1** |
| `notifications.user_id` was unindexed, though every read is "this student's notifications" | P2 |
| `read_settings` swallowed any error and returned defaults including `incognito: false` — so a student who had turned incognito on would see the switch off, and the next save would turn their own privacy off | **P1** |
| The settings response gained eight fields, which broke `tests/chat/test_chat.py` (asserting exact equality). The test had been left failing rather than updated | P1 |
| Tests were 4 model unit tests; nothing exercised an endpoint | P2 |

## The 22 conditions, after the fixes

| # | Condition | Status |
|---|---|---|
| 1 | Backend implementation | Done (already was): `app/modules/notifications`, `users/settings.py` |
| 2 | Database persistence | Done; `notifications.user_id` indexed (migration `b4d9f0a71c62`) |
| 3 | API contract | Done: list, unread-count, read one, read all |
| 4 | Frontend integration real | Done: `HttpNotificationService`, a Notifications screen, an unread badge on Profile |
| 5 | Realtime | Not required: the list is read on open, and the unread count on Profile |
| 6 | Authentication | Done: every route needs a session |
| 7 | Authorization | Done: a notification is read and marked by owner; one student cannot mark another's |
| 8 | Validation | Done: `limit` 1–100; settings guarded by an optimistic-concurrency `version` |
| 9 | Error states | Done: the screen reports the failure with a retry; marking read rolls back if refused |
| 10 | Loading states | Done: skeletons |
| 11 | Empty states | Done: "Nothing new." |
| 12 | Retry | Done |
| 13 | Race conditions | Settings use a `version` column so a stale save cannot overwrite a newer one |
| 14 | Deduplication | Done: `collapsed_count` folds repeats ("3 in all") rather than stacking rows |
| 15 | Automated tests | Backend: model unit tests. See [TESTING.md](TESTING.md) for the gap |
| 16 | Regression | Done — including the chat test that had been left failing |
| 17 | Security review | Done: [SECURITY.md](SECURITY.md) |
| 18 | Production mocks removed | None existed; there was simply no client |
| 19 | Documentation | Done |
| 20 | Manual setup | None ([MANUAL_SETUP.md](MANUAL_SETUP.md)) |
| 21 | No critical TODO | None |
| 22 | Build/typecheck/lint/test | Done |

## Phase 18 gate

- **No fake notification feed**: there was no feed at all, and the one now
  shown is the server's rows.
- **Notifications are server-generated** from outbox events, not composed in
  the browser.
- **Unread state persists** on the server, so it is the same on a second
  device.
- **Failures do not break core flows**: the unread badge falls back to zero
  silently on Profile, while the Notifications screen itself reports the error
  properly.

**Status: COMPLETE.**

## Where it lives in the product

Notifications are reached from **Profile → Notifications**, with the unread
count beside it. Deliberately not a bottom-nav tab: the navigation is Discover,
Matches, Profile, and the locked product rules forbid adding a feed beside
them.

Tapping a notification goes where it is about — a Duo for a match, message,
invitation or moment; Matches for a like, since who liked you stays behind
Likes You.
