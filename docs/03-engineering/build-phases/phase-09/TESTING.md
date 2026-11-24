# Phase 9 testing

## Backend (`backend/tests/discovery/`)

The helpers create real students: sign-in, live check, a finished profile and two real photos uploaded to RustFS. They switch between them by session cookie. Likes and matches are inserted directly (their endpoints are Phase 10).

| File | What it proves |
|---|---|
| `test_feed.py` | **Eligible vs excluded:** a finished profile is required. Only the eligible student is shown: not self, not another college, not suspended, not without photos, not someone who never finished a profile. **Blocked users:** blocks hide both ways; reports hide for the reporter only. **Already acted:** passed, liked and matched people are gone. **Shared context and order:** the student who shares the most comes first; kinds come without weights; a stranger shares only the year; the order is stable and symmetric. **Pagination and duplicates:** 7 students in pages of 3 with decisions in between, and nobody repeats or is lost. **Cursor:** opaque, tamper-proof, owner-bound, refused after preferences change. **Filters:** "Show me" (non-binary only under Everyone), any-of within a group, AND across groups, catalogue-only values. **Count** for the filter sheet. **Empty reasons:** `none`, `filtered`, `exhausted`. **Privacy isolation:** the feed, profile view and count hold no red-flag ids or text, account ids, birth date, identity, email, score, weight, rank or moderation. **Profile view:** actionable until decided; 404 for another campus, unknown or blocked |
| `test_decisions.py` | Passing (idempotent; 409 after a like; 404 for unknown or self). Undo brings back the last pass, once; a report or block of that person ends it. Blocking (idempotent, ends a match, listed with a photo, the other side is hidden too, can't block self, audited). Unblocking (they return as new, the blocker's likes and passes are forgotten, only the blocker can undo). Reporting (stored once, detail kept for moderators, hides for the reporter only, bad reason, over-long detail and wrong subject refused, self refused, audit without the text). The report rate limit |
| `test_likes_received.py` | Pending likers newest first. Liked back, passed, matched and blocked people are left out. "Show me" applies; filters don't. Only ever your own |
| `test_shared_context.py` | The rules (no overlap, their order, interest weight tiers, intent in own words, open-ended intents, program "Other") and that the API model carries only kind and values |
| Updated | `tests/profiles/test_access.py` (the public DTO allow-list gains `id`) |

## Frontend

| File | What it proves |
|---|---|
| `services/discovery/HttpDiscoveryService.test.ts` | Cards keep the server's order and word each reason; unknown kinds are skipped; profiles are cached. Own-words intents. Count parameters. Undo returns a card or null. Pass, block, unblock and report by public id. Preferences read and saved |
| `hooks/useDiscoverDeck.test.tsx` | First page, then a refill by cursor. The empty reason; undo puts a card first. People liked on the device are skipped without looping. It starts over for new preferences and after a stale cursor. An error state with retry |
| Updated | `state/persistence.test.ts` (old passes, blocks and preferences on the device are ignored) |

## End to end: the Phase 9 milestone (`e2e/discover.spec.ts`)

Three students sign up for real on the spec's own campus. Each passes the live check, creates a profile and uploads photos (Bob and Cara in their own browsers).

1. Alice's deck shows Bob first, with the server's reasons in the card's accessible name ("You both chose Campus walk, Looking for the same thing, 2 shared interests"). Cara follows with "Same year".
2. Pass → Cara. Undo → Bob. A reload agrees (the undo was on the server).
3. Pass Bob again and reload: Bob stays gone.
4. Alice blocks Cara from the profile view. Her deck is empty ("You're all caught up."), and in Cara's own browser Alice never appears.
5. Settings → Blocked profiles → Unblock: Cara is back.
6. Preferences → Program: Civil → Save: the server applies it and Cara is shown.
7. Alice reports Cara (reason, Send report, "Thanks for telling us."): Cara leaves Alice's deck, but Bob still sees Cara.

The E2E server starts every run with no accounts and adds the spec's campus, so decks are deterministic.

Result: **17 passed** (auth 9, discover 1, onboarding 3, photos 1, verification 3).
