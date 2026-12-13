# Phase 14: Duo activities

**Status: COMPLETE** (2026-09-28). Roadmap Phase 15.

Details: [IMPLEMENTATION.md](IMPLEMENTATION.md), [API.md](API.md), [TESTING.md](TESTING.md), [SECURITY.md](SECURITY.md), [MANUAL_SETUP.md](MANUAL_SETUP.md), [DONE.md](DONE.md).

## Goal

Fair games between two real people. No answer is visible before both students
lock theirs in, and nothing in production simulates the partner.

## Plan (as carried out)

### Content: one source of truth

- The activity content (questions, options, hangout choices, bingo squares,
  limits, and the demo catalogue's track and film ids) is one JSON package:
  `frontend/src/data/duoActivities.json`.
- The server reads a byte-identical copy
  (`backend/app/modules/activities/content.json`). A test fails when the two
  differ, and another checks the track and film ids against the demo catalogue.
- The app's `data/duoActivities.ts` gives the JSON its types. Guess Me's
  answer pools come from the onboarding catalogue, which both sides already
  keep in step (the server gains the intent labels, with a test).

### Data (migration 0008)

- **`activity_runs`**: one play of an activity.
  - `content` is what the server picked (question ids, options, film rounds).
    It never holds an answer.
  - `status`: `open`, `ready` (both in, waiting for "Reveal") or `completed`.
  - A partial unique index allows **one open run per Duo and kind**, so
    starting one that's open resumes it, even when both start at once.
  - `saved_at` pins a first-hangout plan; `version` goes up with each change.
- **`activity_answers`**: each member's answer per round.
  - Encrypted with `FieldCipher` (purpose `activity-answer`, bound to the run).
  - Unique per (run, member, round) and per client command id, so a retry
    never answers twice.
- **`duo_moments`**: something done together, unique per (Duo, source key).
  Created in the same transaction as the reveal. Phase 16 completes moments.

### API (AC1 to AC5)

- AC1 `POST /v1/duos/{id}/activity-runs` `{kind}`: start, or resume the open
  run. The server picks the questions.
- AC2 `POST …/{runId}/answers` `{clientCommandId, roundKey, answer}`: seal one
  answer. The same command id again returns the run (200).
- AC3 `POST …/{runId}/reveal`: both answers once both are in; otherwise
  **425 `not_ready`**. It completes the run and keeps its moment; asking again
  returns the same.
- AC4 `POST …/{runId}/save-plan`: pin a revealed first-hangout plan.
- AC5 `GET …/activity-runs?kind=&status=&limit=` and `GET …/{runId}`.
- For "What should we watch?": `POST …/{runId}/rounds {after}` (another round;
  the same one if both ask) and `POST …/{runId}/choose {movieId}`.
- `GET /v1/matches` and the Duo snapshot gain an activity summary (runs, and
  when one became ready to reveal); the snapshot also gives the saved plan.

### The rules of each activity

| Activity | Rounds | Revealed when |
|---|---|---|
| This or That | one per card, ten cards | all of them at once, when both have answered every card (a run from before that: as Would You Rather) |
| Would You Rather | one per question | each question, as soon as both have picked; done after the last |
| Guess Me | one per question, about the other's real profile answers | each guess, to the guesser (the right answer is the other's own profile answer); done when both finish |
| Two Truths | the **real author** writes three statements and marks the lie; the other guesses | the guess; the lie stays sealed until then |
| Our Questions, Campus Memories, First Hangout, Campus Bingo, Song Swap | one answer each | "Ready?" once both are in; "Reveal" (AC3) shows both |
| What should we watch? | rounds of films | each round once both picked; done when one of you settles on a film |

Choice games keep a moment only if something matched or it's the first of its
kind; every other finished activity keeps one.

### Realtime

`activity:started`, `activity:answered` (who answered which round, **never
what**), `activity:ready`, `activity:revealed`, `activity:completed`,
`activity:updated`. Outbox events carry ids; the gateway builds each member's
view from the sealed answers when it delivers, so nothing unrevealed can reach
the other member.

### Frontend

- Runs come from the server. The Duo loads them when it opens; each activity
  screen starts or resumes its run (`useRun`) and seals answers with a command
  id. Runs are never saved on the device.
- The screens keep their design. What changed is what they wait for: the other
  person's real answer (their presence decides between "… is answering…" and
  "Waiting for …"). Two Truths gains the step where you write your three.
- **Removed**: `MockDuoPartnerService`, `DuoPartnerService`, the partner
  scripts, the partner scheduler (its answers, reactions, queue replies,
  invitations and invitation replies), the partner's hidden answers in app
  state (M-25) and the simulated screening reactions.
- Rooms (queue, reactions, the film, invitations) stay on the device until
  Phase 15, and nothing there acts for the other person. The Duo settings say
  what isn't shared yet.
- Duos saved by earlier builds held what the simulated partner "did". That
  history is cleared once and never uploaded (the `sealed` mark).
- MW-032 is closed.
