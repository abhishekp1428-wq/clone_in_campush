# Phase 14: API

Every endpoint needs a verified student who is one of the Duo's two members,
while it's open and they can interact: **404** `duo_not_found` for anyone else,
**410** `duo_ended` once it ended. State-changing calls need the app's origin.
Problems are RFC 9457 (`code`, and `fields` for field problems).

Base path: `/v1/duos/{duoId}/activity-runs`.

## The run, as the member sees it (`RunOut`)

Common fields:

| Field | Meaning |
|---|---|
| `id`, `kind` | The run, and which activity |
| `status` | From this member's side: `inProgress` (their move), `waitingForPartner`, `readyToReveal` (both in; "Reveal"), `completed` |
| `startedBy` | `me` or `them` |
| `startedAt`, `updatedAt`, `completedAt` | Times |
| `version` | Goes up with every change: of two copies, the higher is newer |
| `moment` | `{id, kind, createdAt}` once the run left a moment, else null |

Per kind:

| `kind` | Fields |
|---|---|
| `this_or_that`, `would_you_rather` | `questionIds`; `hand` (a This or That played as one hand: nothing revealed until both have answered every card); `rounds` `[{questionId, mine, theirs, mineFlag, theirsFlag}]` (revealed: both picked or, in a hand, both hands in); `sealed` `[{questionId, mine, flag}]` (the member's own, not revealed yet); `partnerAnswered` (question ids they picked on that the member hasn't: no pick; always empty in a hand); `partnerProgress` (how many they've answered, never which) |
| `two_truths` | `author` (`me`/`them`); `statements` (null until written); `lieIndex` (the author always; the guesser only after guessing); `guess` |
| `guess_me` | `questionIds`; `prompts` `[{questionId, options}]` (about the other member); `rounds` `[{questionId, options, guess, answer}]` (the member's guesses, with the real answer); `partnerAnswered` |
| `our_questions`, `campus_memory` | `questionId`; `mine`; `theirs` (only once completed); `partnerAnswered` |
| `first_hangout` | `mine`, `theirs` `{where, mood, when}`; `partnerAnswered`; `saved` |
| `campus_bingo` | `mine`, `theirs` (bingo item ids); `partnerAnswered` |
| `song_swap` | `mine` (the member's pick for the other), `theirs` (for them); `partnerAnswered` |
| `movie_pick` | `rounds` `[{optionIds, mine, theirs, partnerPicked}]` (`theirs` once both picked that round); `chosenId`; `together` |

## Endpoints

| # | Method and path | Body | Answer | Problems |
|---|---|---|---|---|
| AC1 | `POST /v1/duos/{duoId}/activity-runs` | `{kind}` | 201 a new run, or 200 the Duo's open run of that kind | 409 `nothing_to_guess` (Guess Me with no shared profile answers); 429 |
| AC2 | `POST …/{runId}/answers` | `{clientCommandId, roundKey, answer}` | 201 the run after sealing; 200 the run when this command id was already sealed (a retry) | 404 `run_not_found`; 409 `already_answered`, `run_closed`, `not_your_part`; 422 `answer_invalid` (`fields`), `client_command_id_reused`; 425 `not_ready` (a Two Truths guess before the statements) |
| AC3 | `POST …/{runId}/reveal` | — | 200 the completed run with both answers and its moment (again: the same) | 425 `not_ready` |
| AC4 | `POST …/{runId}/save-plan` | — | 200 the run with `saved: true`; any other plan in the Duo is unpinned | 422 `not_a_plan`; 425 `not_ready` (not revealed yet) |
| AC5 | `GET …/activity-runs?kind=&status=open\|completed&limit=` | — | `{items: RunOut[]}`, most recently changed first (limit 1–100, default 50) | — |
| AC5 | `GET …/{runId}` | — | the run | 404 `run_not_found` |
| — | `POST …/{runId}/rounds` | `{after}` | 200 the movie pick with round `after + 1` (the same one if it already exists) | 409 `run_closed`, `no_more_rounds` (five rounds); 422 `not_a_movie_pick`; 425 `not_ready` (round `after` isn't revealed) |
| — | `POST …/{runId}/choose` | `{movieId}` | 200 the completed movie pick (`chosenId`, `together`) with its moment | 409 `run_closed` (another film was chosen); 422 `answer_invalid` (not a film either of you picked in a revealed round) |

`clientCommandId`: 8–64 letters, digits, `-` or `_`. `roundKey`: a question
id, `answer`, `picks`, `marks`, `pick`, `statements`, `guess`, or `r1`, `r2`…

## Answers (`answer`, by `type`)

| `type` | Fields | For | Rules |
|---|---|---|---|
| `choice` | `choice` 0 or 1; `flag` (default false: "I'll defend this") | This or That, Would You Rather | round key = a question id of the run; `flag` once per member in a This or That hand (a second is 409 `flag_used`), anywhere else 422 `flag_not_allowed` |
| `guess` | `guess` | Guess Me (an option index); Two Truths (a statement index) | within the options; Two Truths: the guesser only, after the statements |
| `statements` | `statements` (3), `lieIndex` | Two Truths | the author only; 3–120 characters each, no control characters, all different |
| `text` | `text` | Our Questions, Campus Memories | 3–200 characters after trimming; line breaks allowed, other control characters not |
| `hangout` | `where`, `mood`, `when` | First Hangout | 1–2 each, from that step's choices, no repeats |
| `bingo` | `marks` | Campus Bingo | at least one, bingo item ids, no repeats |
| `track` | `trackId` | Song Swap | a demo catalogue track |
| `movie` | `movieId` | a movie pick round | one of that round's films |

## Also changed

- `GET /v1/duos/{duoId}` gains `activity` `{runs, readyAt}` and
  `savedPlanRunId`.
- `GET /v1/matches` items gain `activity` `{runs, readyAt}`.
- Realtime events: see `docs/03-engineering/build-phases/phase-12/EVENTS.md` (`activity:*`).
