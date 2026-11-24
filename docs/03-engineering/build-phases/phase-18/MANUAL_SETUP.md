# Phase 18 manual setup (notifications & settings)

**None for in-app notifications.** They are generated from outbox events and
read from the database; no provider, account or environment variable is
involved.

## Related items already tracked

| ID | Why it matters here |
|---|---|
| MW-036 | A CloudWatch alarm on `outbox_event_failed`. Notifications are produced by outbox consumers, so a stuck outbox means students stop being told about matches and messages |
| MW-037 | Running the outbox worker as its own ECS service (`OUTBOX_WORKER=external`) keeps delivery steady while the API scales |

## Not implemented, and not configured

There is **no** email or push notification. Email is used only for sign-in
codes (Phases 4–5). Web push would need a VAPID key pair and a service worker;
neither exists, and no screen offers it. Phase 21+.
