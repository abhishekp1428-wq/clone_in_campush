# Phase 13: Done

Checked on 2026-09-28.

## The 17 conditions

| # | Condition | Status |
|---|---|---|
| 1 | Backend implementation | Done: `app/modules/chat`, settings, realtime handlers, typing, message moderation |
| 2 | Database | Done: migration `3f9c1d7e2b58`; `alembic check` is clean |
| 3 | API and event contract | Done: [API.md](API.md); Phase 12's EVENTS.md gains the chat events |
| 4 | Frontend integration | Done: `chatService`, `settingsService`, conversation state, `DuoChat`, Matches and the Duo home |
| 5 | Mock/local replaced | Done: simulated replies, typing and message reactions removed (`nextReply`, `messageReaction`, `pendingReply`, `deliverReply`, `message_reaction`); messages are no longer saved on the device |
| 6 | Loading states | A pending message shows "Sending…"; the chat shows what it has while the server answers |
| 7 | Empty states | The existing "start with something more interesting than 'hey'" openers when there are no messages |
| 8 | Error states | "Couldn't send. Tap to retry" (the same client id, so never twice); a failed reaction reverts; 410 ends the Duo |
| 9 | Authentication and authorisation | Done: members of an open Duo only, over REST and socket |
| 10 | Server validation | Done: text rules, client id pattern, emoji, read point |
| 11 | Security | Done: [SECURITY.md](SECURITY.md) |
| 12 | Automated tests pass | Done: pytest 617, Vitest 110, Playwright 22 ([TESTING.md](TESTING.md)) |
| 13 | Regression | Done: full pytest, Vitest and Playwright runs |
| 14 | Documentation | Done: this folder, EVENTS.md, `frontend/ARCHITECTURE.md`, the Privacy page |
| 15 | No TODO left | None in Phase 13's code |
| 16 | No silent fallback to fake data | None: nothing is ever invented when the server doesn't answer |
| 17 | Nothing simulated speaks for a real student | Done for chat: every message, reaction, "typing…" and "Read" is the other student's own. Activity answers remain simulated until Phase 14, and the Duo settings say so |

## Phase 13 gate

- Two real students chat with no duplicates under retry (`e2e/chat.spec.ts`,
  `test_a_retry_never_duplicates_a_message`).
- No simulated reply can appear.

**Status: COMPLETE.**
