# Phase 9 security and privacy review

| Risk | Control | Evidence |
|---|---|---|
| The browser picking who is shown | The candidate set, the order, exclusions and filters are all computed on the server. The app only removes a card it has just decided on, and people liked on the device (until Phase 10). | `test_only_eligible_students_are_in_the_deck`, `test_decided_people_leave_the_deck` |
| Other colleges, suspended accounts, incomplete profiles | Eligibility requires the viewer's college membership, `status = active`, a passed live check, a finished profile and a processed photo. A profile view uses the same rule. | Same, plus `test_one_profile_view` |
| Blocked people meeting | `NOT EXISTS` a block in either direction on the feed, profile view, pass, "likes received" and undo. A block ends a match. | `test_blocks_hide_both_ways…`, `test_blocking`, and the E2E (Cara never sees Alice) |
| Red flags or private data leaking | Cards are built by the same `PublicProfileResponse` builder as Phase 7, which has no red flags, birth date, identity, email or account id. Signals compare public answers only. | `test_nothing_private_or_internal_leaves_the_server` scans feed, view and count for red-flag ids and text, account ids, and forbidden keys |
| Ranking or internal features exposed | Signals are `{kind, values}` only. Scores and weights stay in the service. The cursor is AES-GCM ciphertext bound to the viewer, so it can't be read or forged. | `test_cursors_are_opaque_…`, `test_weights_stay_inside` |
| Enumerating accounts | Public ids are random (not UUIDv7 account ids). Anything not visible is a uniform 404 `profile_not_found`. | `test_one_profile_view` |
| Identity used as a hidden filter | Only the viewer's own "Show me" filters by identity. Identity is never returned. Nobody's own answers hide them (BR-40). | `test_show_me_and_filters` |
| Unbounded responses | Pages are 1–20 cards, "likes received" at most 50, and the candidate pool at most 5,000 per campus. Query-list parameters are bounded. | Schema limits |
| Abuse of reports | Rate limit of 30 per day, one report per person, reasons as an enum, detail ≤ 300 characters. The audit log keeps the reason only, never the text. | `test_reporting`, `test_reports_are_rate_limited` |
| CSRF | Every endpoint sits behind the trusted-Origin check, like the rest of the API. | Existing origin tests |
| Stale or foreign cursors | Refused with `cursor_invalid` (the app restarts the deck). | `test_cursors_are_opaque_…` |

## Logging

Discovery logs nothing about who saw whom. The audit log records blocks, unblocks and reports: who acted, on whom, and the reason for reports.

## Accepted and deferred

- Reports are stored and hide the person for the reporter, but there is no moderator tool yet (Phase 0's admin phase). MW-028 covers how they are reviewed until then.
- "Show me" is one-way, as in the app. Two-way preferences and incognito are product decisions (MW-029, BR-40).
