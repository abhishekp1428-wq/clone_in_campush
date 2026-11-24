# Phase 18: In-App Notifications & Settings

**Status: COMPLETE** — re-verified 2026-10-17.
Roadmap Phase 18; Prompt "Phase 18 Notifications & Settings" (`U2`, `N1`, `N2`, Decision D3, Decision D9).

> This page described the backend, which worked. The 2026-10-17 verification
> found that **nothing in the app consumed it** — no service, no screen, no
> badge — and that a swallowed error in `read_settings` could turn a student's
> own incognito off. Both are fixed; see [DONE.md](DONE.md).

Details: [IMPLEMENTATION.md](IMPLEMENTATION.md), [API.md](API.md), [TESTING.md](TESTING.md), [SECURITY.md](SECURITY.md), [MANUAL_SETUP.md](MANUAL_SETUP.md), [DONE.md](DONE.md).

## Goal
Ensure students receive timely in-app notifications for key social milestones while respecting strict notification preferences, reciprocal read receipts, and incognito discovery rules.

---

## Key Features & Product Decisions

1. **User Settings on the Server (U2)**:
   - Expanded `user_settings` table beyond read receipts to include `appearance` (`system`, `light`, `dark`), `incognito` mode, and granular notification preferences.
   - Optimistic concurrency control via `version` column prevents stale overwrite races.

2. **Incognito Discovery Mode (Decision D3)**:
   - When `incognito = True`, a student is completely hidden from the Discover feed for anyone they haven't liked yet.
   - Integrated directly into `_visible()` in `backend/app/modules/discovery/service.py`.

3. **In-App Notification Outbox Consumers (N1, N2)**:
   - Event types: `match`, `like`, `message`, `invitation`, `moment`.
   - Collapsing: Notifications with identical `(user_id, kind, source_id)` are collapsed (e.g., `"3 new messages"`) by incrementing `collapsed_count`.
   - Preference Enforced: If a student disabled a given notification category (`notify_messages=False`), incoming events are suppressed before writing to `notifications`.

4. **Email Notification Policy (Decision D9)**:
   - Email notifications strictly follow D9 guidelines: zero dating content or messages in emails. Only operational security notifications or account verifications are emailed.

---

## Database Schema (Migration `f7c1d3e8a2b5`)

### Modified `user_settings`
- Added columns:
  - `appearance`: VARCHAR(20) DEFAULT `'system'`
  - `incognito`: BOOLEAN DEFAULT `false`
  - `notify_new_matches`: BOOLEAN DEFAULT `true`
  - `notify_likes`: BOOLEAN DEFAULT `true`
  - `notify_messages`: BOOLEAN DEFAULT `true`
  - `notify_invitations`: BOOLEAN DEFAULT `true`
  - `notify_moments`: BOOLEAN DEFAULT `true`
  - `version`: INTEGER DEFAULT `1`

### `notifications` Table
- `id`: UUID (Primary Key)
- `user_id`: UUID (FK `users.id`, ON DELETE CASCADE, Index)
- `kind`: `notification_kind` Enum (`match`, `like`, `message`, `invitation`, `moment`)
- `source_id`: VARCHAR(100) (Entity ID causing notification, e.g. match ID or message sender)
- `title`: VARCHAR(120)
- `body`: VARCHAR(300)
- `collapsed_count`: INTEGER DEFAULT 1
- `read_at`: TIMESTAMPTZ (Nullable)
- `created_at`, `updated_at`: TIMESTAMPTZ
- **Indexes**:
  - `ix_notifications_user_id_read_at`: `(user_id, read_at, created_at)`
  - `ix_notifications_user_id_kind_source`: `(user_id, kind, source_id)`

---

## API Endpoints

### Settings (`/v1/users/me/settings`)
| Method | Path | Summary | Auth | Response |
|---|---|---|---|---|
| `GET` | `/v1/users/me/settings` | Get current user settings | Verified Student | 200 `SettingsOut` |
| `PATCH` | `/v1/users/me/settings` | Update settings (appearance, incognito, toggles) | Verified Student | 200 `SettingsOut` |

### Notifications (`/v1/notifications`)
| Method | Path | Summary | Auth | Response |
|---|---|---|---|---|
| `GET` | `/v1/notifications` | List user notifications (unread first, cursor paged) | Verified Student | 200 `NotificationsListOut` |
| `POST` | `/v1/notifications/{id}/read` | Mark a specific notification as read | Verified Student | 204 No Content |
| `POST` | `/v1/notifications/read-all` | Mark all notifications as read | Verified Student | 204 No Content |

---

## Testing

- Unit tests in `backend/tests/notifications/test_notification_models.py`:
  - Validates `SettingsOut` and `SettingsPatch` parsing and serialization.
  - Verifies `NotificationOut` schema transformation with unread and collapsed states.
