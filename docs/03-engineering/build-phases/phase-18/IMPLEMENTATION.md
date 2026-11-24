# Phase 18 implementation (notifications & settings)

## What this pass changed

The backend was already written and working. The gap was that **nothing used
it**: the endpoints appeared in `openapi.json` and in the generated
`schema.gen.ts`, and no module imported them.

### Backend

| File | Change |
|---|---|
| `users/settings.py` | Removed the swallow-all around `read_settings`. "No row yet" still returns defaults; a failed read is now a failure, because reporting `incognito: false` to someone who had turned it on would show the wrong switch and the next save would undo their privacy. |
| migration `b4d9f0a71c62` | `ix_notifications_user_id` — every read is "this student's notifications". |

### Frontend (new)

| File | Purpose |
|---|---|
| `services/notifications/NotificationService.ts` | The interface. |
| `services/notifications/HttpNotificationService.ts` | The implementation. |
| `hooks/useNotifications.ts` | The list, the unread count, and optimistic marking that rolls back on refusal. Plus `useUnreadNotifications` for the badge. |
| `pages/Notifications.tsx` | The screen: loading, error-with-retry, empty, and the rows. |

Wired into `app/routes.ts`, `app/AppScreens.tsx` (behind the same session,
onboarding and verification guards as the rest of the app), `services/index.ts`
and `pages/Profile.tsx`.

## Where it lives, and why not a tab

Profile → Notifications, with the unread count beside the entry. The product
rules lock the navigation to Discover, Matches and Profile and explicitly
forbid adding a feed beside them, so a fourth tab was not an option. Profile is
where Settings, Preferences and Likes & plan already live, which makes it the
natural home.

## Tapping a notification

`destinationOf(kind, sourceId)`:

- `match`, `message`, `invitation`, `moment` → that Duo (its id is its match's
  id).
- `like` → Matches, **not** a profile. Who liked you is behind Likes You, and
  routing straight there from a notification would hand over the one thing that
  surface exists to gate.

## Two different failure policies, deliberately

- **The Notifications screen** reports a failure with a retry. The student
  asked for this screen, so it owes them an honest answer.
- **The badge on Profile** falls back to zero silently. Profile is about
  something else, and an error banner there for a missing count would be worse
  than a count that is briefly absent.

## Marking read

Optimistic: the row dims and the badge drops immediately, then the request
goes. If the server refuses, both are put back from a snapshot taken before the
change. The previous pattern elsewhere in this commit was fire-and-forget,
which left a read state on screen that no other device would agree with.
