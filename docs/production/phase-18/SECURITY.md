# Phase 18 security (notifications & settings)

## Ownership

Every notification route is scoped to the signed-in user: the list, the unread
count, marking one read and marking all read all filter by `user_id` from the
session, never from the request. Marking another student's notification read is
not expressible — the id is matched together with the owner.

## What a notification may say

`NotificationOut` carries a `title`, a `body`, a `kind` and a `source_id`.
The bodies are written server-side and deliberately stay vague about people:

- A like says that someone liked you, **not who**. Who liked you is behind
  Likes You, which is a paid-plan surface; a notification naming them would
  route around it.
- A message notification does not carry the message text.

`source_id` points at a Duo or a match the student is already a member of, so
following it goes through the same membership checks as opening the Duo
directly. A tampered `source_id` in the client cannot open anything, because
the Duo route authorizes on its own.

## Settings, and the fallback that was a privacy bug

`read_settings` had:

```python
except (OSError, Exception) as exc:
    log.warning("read_user_settings_failed", ...)
# ...falls through to defaults, including incognito=False
```

A failed read therefore reported **incognito off** for a student who had turned
it on. Two consequences: the switch showed the wrong position, and because the
settings screen saves what it is showing, the next save would have turned that
student's own privacy off.

The "no row yet → defaults" path is legitimate and kept; the error swallow is
gone, so a failed read is a failure.

## Incognito (decision D3)

Enforced in SQL, not in the client: `_visible()` in
`discovery/service.py` excludes a candidate whose `user_settings.incognito` is
true unless they have already liked the viewer. A student cannot be made
discoverable by anything the browser does.

## Optimistic concurrency

`user_settings.version` increments on write, so two devices saving at once
cannot silently drop one set of changes.

## Logging

Notification bodies are not logged. The outbox consumers log the event kind and
ids, not the content.
