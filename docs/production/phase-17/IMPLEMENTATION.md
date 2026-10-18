# Phase 17 implementation (confessions wall)

## What this pass changed

The backend was written and sound. Two things were wrong around it: one route
could not work at the database level, and the app never called any of them.

### Backend

| File | Change |
|---|---|
| migration `b4d9f0a71c62` | Widens `reports.subject_type` and `moderation_cases.subject_type` from `VARCHAR(7)` to `VARCHAR(10)`, and adds `ix_confessions_author_id` and `ix_confessions_college_id`. |

That is the whole backend change. The service, rules and router were already
correct — `'confession'` simply could not be stored, so reporting a confession
failed and decision D8 could never fire. The check constraints had been widened
to allow the value while the column had not, which is the kind of mistake
`alembic check` exists to catch; it was reporting the drift, and the test that
runs it was failing.

### Frontend

| File | Change |
|---|---|
| `services/confessions/HttpConfessionService.ts` | **New.** The wall against the API, with the report reasons mapped to the moderation vocabulary (`spam` → `fake_or_spam`). |
| `services/confessions/ConfessionService.ts` | `list(sort)` instead of `list()`; `post(text)` instead of `post(text, username)` — the server takes the author from the session. |
| `hooks/useConfessions.ts` | Rewritten: loading, error-with-retry, and optimistic changes that roll back when the server refuses. |
| `pages/Confessions.tsx` | The tab drives the request, so the order is the server's; added the error state. |
| `components/confessions/ConfessionCard.tsx` | "Anonymous", tint derived from the confession id. |
| `components/confessions/ComposerSheet.tsx` | "Posting anonymously". |
| `services/confessions/LocalConfessionService.ts`, `data/confessions.ts`, `services/latency.ts` | **Deleted.** |

## Why the sort moved to the server

The page used to fetch one list and re-rank it on the device for the "Most
loved" tab. On a paginated wall that ranks only the posts that page happened to
contain, which is not "most loved" — it is "most loved among the fifty newest".
The server already supported `sort`, so the tab now selects it.

## Why optimistic changes now roll back

The old hook did `void confessionService.toggleLove(id)` — fire and forget. On
a device wall that was harmless. Against a server it leaves a love counted on
screen that nobody else can see, and the next load silently contradicts it.
Each optimistic handler now snapshots the list, and restores it with the
error if the call fails.

Posting is the exception: it is awaited rather than optimistic, because the
server checks the text and may refuse it for naming someone, and the composer
has to be able to say so.

## Anonymity, resolved against the server

The server returns a constant alias for every confession (D7). The UI had been
built for posting under your own handle, so every card would have read
"@student" with the same avatar letter.

The UI now matches: "Anonymous", a neutral icon, and the card tint derived from
the **confession's** id. Tinting by author, or showing a stable per-author
pseudonym, was rejected — either would let a reader group one student's posts
together, which is what anonymity is for.

The composer no longer takes a `username` prop at all, so there is nothing to
accidentally display.
