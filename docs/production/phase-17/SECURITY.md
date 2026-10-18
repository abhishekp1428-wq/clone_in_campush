# Phase 17 security (confessions wall)

## Anonymity (decision D7)

`author_id` is stored, because three things need it: answering "mine", allowing
the author to delete, and letting moderation act. It is **never serialised**.
`ConfessionOut` carries the text, the time, the counts, `mine`, `lovedByMe`
and a constant alias — no author id, no name, no handle, no college-relative
identifier.

The app now matches that. The card reads "Anonymous" and takes its tint from
the **confession's** id. Tinting by author, or showing a stable per-author
pseudonym, would let a reader group one student's posts together, which defeats
the point; it is deliberately not done.

## What the server refuses to publish

Anonymity is worthless if the text identifies the author, so the rules are
server-side (`confessions/rules.py`) and the composer's checks are only a
courtesy:

- 10–280 characters after whitespace normalisation and control-character
  stripping.
- `@handles`, 10-digit phone numbers (with spaces or hyphens) and email
  addresses are refused with `422 unprocessable`.

A client that skips the composer gets the same answer.

## College scoping

Every read is filtered by the **viewer's own** `college_id`, taken from their
verified membership, never from the request. A student cannot read or post to
another college's wall, and `sort=mine` is additionally filtered to their own
`author_id`.

## Authorization on writes

| Action | Rule |
|---|---|
| Post | A verified student, to their own college only |
| Love | Atomic, idempotent toggle; `loves_count` updated in the same transaction |
| Delete | The original author only (or moderation) |
| Report | Any student; the post leaves that viewer's wall at once |

## Reporting, and the bug that blocked it

Reporting fed `ReportSubject.CONFESSION` into `reports.subject_type`, which was
`VARCHAR(7)`. `'confession'` is ten characters, so **every** report failed at
the database with *value too long*. The check constraint had been widened to
allow the value while the column had not, so the mistake looked like a working
feature until an insert was attempted.

Because reporting failed, decision D8 — auto-hide once three students report a
post — could never fire. Migration `b4d9f0a71c62` widens both columns, and the
reported route now reaches the same moderation queue as every other report.

## Abuse surface

- Posting and reporting go through the shared rate limiter.
- A reported post is hidden from the reporter at once, so harassment does not
  have to stay on screen while a moderator looks.
- `confessions.college_id` and `author_id` are now indexed, so the wall and
  "mine" are index reads rather than sequential scans — the cheapest form of
  denial of service against this screen is gone.

## What is not protected against

An author who writes something only they could know identifies themselves. No
filter can prevent that, and the Guidelines page says so.
