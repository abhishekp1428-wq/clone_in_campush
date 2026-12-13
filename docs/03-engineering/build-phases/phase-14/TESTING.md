# Phase 14: Testing

## Backend (pytest)

| File | What it proves |
|---|---|
| `tests/activities/test_content.py` | The server's content package is the app's, byte for byte; Song Swap's and the movie pick's ids are the demo catalogue's; ids are unique and every section is well formed |
| `tests/activities/test_activities.py` | One open run per kind: starting again resumes it (200, same questions); two starts at once make one run; the next run asks unplayed questions |
| | Choice rounds reveal only when both picked (the other sees `partnerAnswered`, never the pick); a pick waiting for the other is "waiting"; the game completes with its moment |
| | A choice game with nothing in common keeps a moment only the first time |
| | A retry with the same command id returns the run (200) and stores one answer; another answer to the round is 409; the same id for a different round is 422 |
| | **Simultaneous final answers complete once** (one `completed` event, one moment); simultaneous answers make one `ready`, and simultaneous reveals one `revealed` and one moment |
| | Written answers stay sealed until the reveal (`theirs` null, even when ready); an early reveal is 425 `not_ready`; revealing again returns the same; a closed run refuses answers (409) |
| | Written answers are checked (too short, too long, control characters, wrong type, unknown round) and encrypted at rest |
| | **The real partner writes Two Truths**: the guesser sees the statements, never the lie until guessing; a guess before the statements is 425; each side's part is theirs only (409 `not_your_part`) |
| | Two Truths statements are checked (count, repeats, length, the lie's index) |
| | Guess Me asks about the other's real profile answers; options come without the answer; a guess reveals it to the guesser only |
| | First Hangout picks are checked; saving before the reveal is 425; the saved plan is on the Duo snapshot |
| | Bingo marks and Song Swap tracks must come from the catalogue |
| | Movie pick: sealed rounds, another round (the same for both asking at once, without the films already picked), choosing a film one of you picked, `together` |
| | Only members of an open Duo can play (outsider 404; after a block 410) |
| | Matches and the Duo snapshot show the activity summary (runs; `readyAt` while one waits for "Reveal") |
| | Nothing of an answer goes into the outbox; the outbox has exactly `started, answered, answered, ready, revealed` for a written answer |
| `tests/activities/test_sealed.py` | **The contract**: Alice answers every kind. Before the reveal, nothing Bob's app receives contains any of her answers: the list, each run, starting again, a too-early reveal (425), an invalid answer (422), the Duo snapshot, the matches and every socket event. The whole debug log never contains an answer, before or after the reveal |
| `tests/realtime/test_activity_events.py` | `activity:started` reaches both, each as they see it; `activity:answered` has exactly its id fields (no answer); `activity:ready`; `activity:revealed` gives each their own and the other's answer; choice rounds reveal live and the game completes with its moment |
| `tests/profiles/test_catalog.py` | The server's intent labels are the app's |

The migration test counts three more tables.

## Frontend (Vitest)

- `services/activities/HttpActivityService.test.ts`:
  - each kind's DTO becomes the app's run, with the other side hidden until
    revealed;
  - start and list;
  - an answer's command id is its idempotency key;
  - 425 `not_ready` reaches the caller.
- `state/duo/activities.test.ts`:
  - the newest version of a run wins;
  - a finished run leaves the server's moment (worded, once), and a starter
    only for a finish the viewer saw;
  - no moment when the server kept none;
  - a song swap fills the queue; a chosen film goes to the Movie Room;
  - a saved plan is pinned;
  - the screen's current run;
  - Duos saved before Phase 14 lose their simulated history once, and runs are
    never read back;
  - Duos are saved sealed, without runs or the conversation.
- The Duo and matches service tests read the activity summary and the saved
  plan.

## Browser (Playwright)

`e2e/activities.spec.ts` (Phase 14 milestone, campus `e2e-activities.ac.in`).
Two browsers, Alice and Bob:

1. **This or That.** Both get the same cards. Live: Alice answers all ten and
   flags one; Bob is told only how many she has answered. He answers his, and
   both see the reveal, her stand as the headline. In turns: Alice plays while
   Bob is away, Bob plays later and gets the reveal, and Alice gets hers when
   she comes back.
2. **Our Questions.** Both see the same question. Alice locks in and waits.
   - Bob is told she answered, and her words are nowhere in his page.
   - Alice reloads: her run resumes, still waiting.
   - Bob answers: "Ready?" on both. Alice reveals, and both see both answers.

## Results

| Check | Result |
|---|---|
| ruff, ruff format, mypy strict | clean |
| pytest | **643 passed** (617 before this phase) |
| Alembic check | clean |
| Smoke boot | pass |
| eslint, `tsc -b`, `vite build` | clean |
| Vitest | **124 passed** (110 before) |
| Playwright (Edge, real stack) | **23 passed** (22 before) |
