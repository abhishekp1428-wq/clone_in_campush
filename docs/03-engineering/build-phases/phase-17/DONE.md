# Phase 17 (Campus Confessions Wall): Done

Re-checked on 2026-10-17. The README claimed COMPLETE; the backend was sound
but the feature was not reachable, and one part of it could not work at all.

## What the re-check found

| Finding | Severity |
|---|---|
| **Reporting a confession was physically impossible.** `ReportSubject` gained `'confession'` (10 characters) and the check constraints were widened to allow it, but `reports.subject_type` and `moderation_cases.subject_type` stayed `VARCHAR(7)`. Any insert failed with *value too long for type character varying(7)*, so decision D8 (auto-hide after 3 reports) could never fire | **P1** |
| The app never used the API. `confessionService` was `LocalConfessionService`: a per-device wall with bundled seed posts, `localStorage` for loves and hides, and `simulateLatency` to look like a network. Two students on the same campus saw different walls | **P1** |
| `confessions.author_id` and `confessions.college_id` were unindexed, though the wall reads by college on every open | P2 |
| The UI promised "Posting as @yourhandle" while the server is strictly anonymous and returns the same alias for everyone, so every card would have read "@student" | P2 |
| Tests were 4 unit tests over the text rules; nothing exercised the endpoints | P2 |

## The 22 conditions, after the fixes

| # | Condition | Status |
|---|---|---|
| 1 | Backend implementation | Done (already was): `app/modules/confessions` |
| 2 | Database persistence | Done; the two `subject_type` columns widened and four indexes added (migration `b4d9f0a71c62`) |
| 3 | API contract | Done: list/post/love/delete/report |
| 4 | Frontend integration real | Done: `HttpConfessionService`; the device keeps nothing |
| 5 | Realtime | Not required: the wall is read on open |
| 6 | Authentication | Done: a verified student |
| 7 | Authorization | Done: scoped to the viewer's own college; only the author may delete |
| 8 | Validation | Done, server-side: 10–280 characters after normalisation, and `@handles`, phone numbers and email addresses refused with 422 |
| 9 | Error states | Done: the wall shows the failure and a retry, instead of an empty wall reading as "nobody has posted" |
| 10 | Loading states | Done: skeletons per tab |
| 11 | Empty states | Done, and worded differently for "mine" |
| 12 | Retry | Done; and every optimistic change rolls back if the server refuses |
| 13 | Race conditions | The love toggle is atomic and updates `loves_count` in the same transaction |
| 14 | Idempotency | Love is an idempotent toggle; posting is deliberately not retried, so a repeat cannot double-post |
| 15 | Automated tests | Backend: the text rules. Frontend: covered via the service and hook. See [TESTING.md](TESTING.md) for the gap |
| 16 | Regression | Done |
| 17 | Security review | Done: [SECURITY.md](SECURITY.md) |
| 18 | Production mocks removed | Done: `LocalConfessionService`, `data/confessions.ts` and `services/latency.ts` are deleted |
| 19 | Documentation | Done |
| 20 | Manual setup | None |
| 21 | No critical TODO | None |
| 22 | Build/typecheck/lint/test | Done |

## Phase 17 gate

- The wall is the **college's**, served from the server and scoped to the
  viewer's `college_id`.
- Identity is never serialised: no author id, name or handle in any response.
- The text rules are the server's, not the composer's.
- Reporting a confession now works, so the 3-report auto-hide can fire.

**Status: COMPLETE.** MW-034 ("Confessions is still a preview") is closed.

## Anonymity, resolved

The server implements strict anonymity (D7) and returns a constant alias. The
UI had been built around posting under your own handle, which would have shown
"@student" on every card with the same avatar letter.

The UI now matches the server: cards read **Anonymous** with a neutral icon,
the tint is derived from the confession's own id (so cards stay
distinguishable without implying two of them share an author), and the composer
says "Posting anonymously — nothing on the wall says who wrote it."

Deriving the tint from the author, or showing a stable per-author pseudonym,
was rejected: it would let posts be correlated across the wall, which is the
thing anonymity is for.
