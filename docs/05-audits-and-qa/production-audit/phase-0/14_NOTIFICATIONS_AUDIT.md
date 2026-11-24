# 14 · Notifications Audit

> **Status: historical.** A snapshot of the repository on 2026-09-24, when it was a frontend-only prototype with no backend. It does not describe the app as it is now. For the current documentation, start at [docs/README.md](../../../README.md).

> Phase 0 · audit date 2026-09-24 · labels per [00](00_EXECUTIVE_SUMMARY.md#evidence-labels).

## 1. What exists today (CURRENT, VERIFIED)

| Channel / element | Exists? | Evidence |
|---|---|---|
| In-app notification feed | **No** (an earlier "Notifications" screen was removed during the Discover → Match → Duo redesign; persisted `notifications` from old builds are ignored) | `state/persistence.ts:2-3` |
| In-app toasts | Yes: Radix toasts for local confirmations (e.g. "Welcome back", "Discovery demo reset") | `components/ui/toast.tsx`, `use-toast.ts`; `SignUpScreen.tsx:116`; `Settings.tsx:378` |
| Unread state | Partial and local: per-Duo `lastSeenAt` and `momentsSeenAt` drive "new" badges; Matches sections show activity | `social.ts:242-253`; `lib/duo.ts` |
| Mark read | Local `markDuoSeen` / `markMomentsSeen` | `AppProvider` |
| Email | **No** (no OTP email either) | `MockOtpService.ts` |
| Push (web push, service worker) | **No** (no service worker, no manifest) | `public/` contents |
| Browser notifications (Notification API) | **No** | grep: 0 uses |
| Notification preferences | Stored toggles: matches, messages, likes, suggestions (defaults true/true/true/false) and a per-Duo mute. **Not applied anywhere** (no notifications exist) | `persistence.ts:53-63`; `Settings.tsx:270-271`; `DuoSettingsSheet.tsx:49-50` |
| New-match notification | Only the in-session Match Moment for the viewer; the other person is never notified (doesn't exist) | `MatchMoment.tsx` |
| Duo invite notification | In-Duo `Invitations` banner (simulated partner) | `duo/home/Invitations.tsx` |
| Message notification | None outside the Duo (conversation preview, typing bubble) | — |
| Activity notification | In-Duo status ("waiting", "ready to reveal") | `ActivityShell.tsx` |
| Payment notification | None | — |
| Security notification (new login, email change) | None | — |

**Summary:** no notification system exists. The settings toggles are placebo (M-36).

## 2. Required notification design (TARGET)

| Notification | Trigger (server) | In-app (feed + socket) | Email (SES) | Push (P2) | Respects |
|---|---|---|---|---|---|
| OTP code | A1 / A3 | — | **Yes** (via Cognito → SES) | — | — (transactional) |
| New match | L1 creates a Duo | `match:new` + feed | Optional digest | Yes | `notifications.matches` |
| Someone likes you | L1 (non-mutual) | Feed (aggregated: "3 people like you") | Optional digest | Optional | `notifications.likes` |
| New message | MS2 | `message:new`; badge on Matches | No (or digest after N hours) | Yes | `notifications.messages`, Duo mute |
| Duo invitation | DU4 | `invitation:new` + feed | No | Yes | `notifications.messages` (or a new category), Duo mute |
| Invitation expired / answered | expiry job / DU5 | `invitation:updated` | No | No | — |
| Activity answered / ready to reveal | AC2 / both sealed | `activity:ready` + feed | No | Yes | Duo mute |
| New shared moment | AC3 / reactions | `moment:created` | No | Optional | Duo mute |
| Duo ended | MA2 / B1 | `duo:ended` (neutral wording; never reveals a block) | No | No | — |
| Photo approved / rejected | Media worker | feed | Optional | Optional | — |
| Report outcome (to the reporter) | AD2 | feed (generic "we reviewed your report") | Optional | No | — |
| Account warning / suspension | AD2 / AD4 | `session:revoked` + feed | **Yes** | — | — (mandatory) |
| Payment success / failure / renewal / expiry | PY5 webhooks | `entitlement:updated` + feed | **Yes** (receipt, failure, pre-renewal where required) | Optional | — (transactional) |
| New sign-in / security events | A2 on a new device | feed | **Yes** | — | — (security) |
| Data export ready / deletion scheduled | U3 / U4 | feed | **Yes** | — | — |
| "Suggestions" | (product-defined) | feed | No | Optional | `notifications.suggestions` (default off; must never nag, per AGENTS.md) |

**Architecture (PROPOSED):**
1. Domain events are written to the **outbox** in the same transaction.
2. A dispatcher (BullMQ worker) fans out to:
   - the in-app `Notification` row + socket `notification:new` to `user:{id}`;
   - SES email (templated, localised, with unsubscribe links for non-transactional mail);
   - web push (VAPID, P2).
3. **Dedupe** with `(userId, dedupeKey)`. **Aggregate** likes. **Quiet hours** (optional). **Respect preferences and Duo mute.**
4. Unread counts are served in U1 and MA1.

## 3. Notification flow (PROPOSED)

```mermaid
flowchart LR
  E["Domain command<br/>(like, message, invite, reveal, payment, moderation)"] --> TX[("Postgres transaction<br/>state + OutboxEvent")]
  TX --> D["Dispatcher worker"]
  D --> P{"Preferences, Duo mute,<br/>block check, dedupe"}
  P -->|"in-app"| N[("Notification row")] --> S["Socket.IO user:{id}<br/>notification:new"]
  P -->|"email"| SES["Amazon SES<br/>(templates, suppression list)"]
  P -->|"push (P2)"| WP["Web Push (VAPID)"]
  S --> UI["Client badges / feed (N1, N2)"]
```

## 4. Gaps

- The client has no notification UI (feed, badges beyond Duo "new" markers). A product/design decision is needed: a feed screen conflicts with the 4-tab rule. **Recommendation:** badges on Matches + in-Duo indicators + email/push. Avoid adding a tab (AGENTS.md: don't add tabs).
- No service worker. Web push on iOS requires an installed web app (INFERRED; confirm), so push is P2.
- SES production access, domain authentication (SPF, DKIM, DMARC) and bounce/complaint handling are prerequisites for **any** email, including OTP ([09](09_EXTERNAL_INTEGRATION_MATRIX.md)).
