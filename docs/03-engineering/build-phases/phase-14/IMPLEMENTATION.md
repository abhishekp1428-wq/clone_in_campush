# Phase 14: Implementation

## Database (migration `a4e7c2d9f610`, `20260928_0008_duo_activities.py`)

| Change | Why |
|---|---|
| `activity_runs` (`match_id`, `kind`, `status`, `started_by_id`, `content`, `outcome`, `saved_at`, `version`, `ready_at`, `completed_at`) | One play of an activity. `content` is what the server picked (question ids, Guess Me options, film rounds), never an answer. `outcome` holds a movie pick's chosen film |
| Partial unique index `uq_activity_runs_open_kind` on `(match_id, kind) WHERE status <> 'completed'` | One open run per Duo and kind. Starting uses `INSERT … ON CONFLICT DO NOTHING` against it, so two starts at once make one run |
| `activity_answers` primary key `(run_id, user_id, round_key)`, unique `(run_id, user_id, client_command_id)` | A round is answered once; a retried command returns the first |
| `activity_answers.payload` | AES-GCM ciphertext (purpose `activity-answer`, owner: the run's id) of the checked answer as JSON |
| `duo_moments` (`match_id`, `kind`, `source_key`, `run_id`), unique `(match_id, source_key)` | One moment per source (`run:<id>`), inserted with `ON CONFLICT DO NOTHING` in the reveal's transaction |

## Backend (`app/modules/activities`)

- **`content.py`** loads `content.json` (the app's package) into typed data:
  question ids, rounds, options, limits, hangout choices, bingo squares, track
  and film ids.
- **`rules.py`**: the rules as pure functions.
  - Picking: `fresh_order` (now in `rules/common.py`) deals least recently
    played first: questions the Duo hasn't had, in a random order, then the
    ones it had longest ago, ties in a random order. `service._last_seen` gives
    it, in one SQL aggregate, when the Duo last had each question (an ended run
    wasn't played). The randomness is one `secrets.SystemRandom()`; the run
    stores what it was dealt. This or That takes that order a card a theme: the
    first of each of its nine themes, then the first `tiebreak` card
    (`rules/this_or_that.py`).
    - `guess_me_content` picks questions both members can be asked about and
      builds each guesser's options from the *other's* real profile answer and
      three they didn't pick, drawn per run, the answer in a place drawn per run.
    - `movie_options` offers a random draw of films not picked earlier in the run.
  - `clean_answer` checks an answer against the run:
    - the round must be the member's (Two Truths: the author writes, the
      other guesses, else 409 `not_your_part`);
    - the answer type must fit the activity;
    - text is NFC-normalised with limits and no control characters;
    - statements are distinct, with the lie among them;
    - picks come from the catalogue;
    - a guess before the statements exist is 425 `not_ready`.
  - `view` builds the DTO for one member. It is the only place a run becomes a
    response or an event, and it adds the other member's answer only where the
    activity reveals it.
  - `complete`, `all_in`, `round_revealed` and `keeps_moment` decide the
    transitions.
- **`service.py`**:
  - `start` resumes the open run or inserts one (`on_conflict_do_nothing` on
    the partial index, with the index's literal predicate).
  - `answer` locks the run row, replays a known command id, refuses a second
    answer to a round (409) or a closed run (409), refuses a Free student's
    contact details in any words the other member will read (`rules.words_in`;
    chat's 422 `contact_details_refused`, `chat/contact.py`), stores the
    ciphertext, and then emits events in the same transaction:
    - `answered`, always (in a This or That hand with no round key);
    - `revealed` when a round is now answered by both (never in a hand: its
      picks all come with `completed`);
    - `ready` when both are in for an activity revealed together;
    - `completed` (with its moment) when the last round is in.
  - `reveal` locks the run: `ready` becomes `completed` with its moment; an
    open run gets 425; a completed one returns as it is.
  - `save_plan` (one plan per Duo, under the Duo's lock), `next_round`
    (idempotent by `after`, at most five rounds) and `choose_movie` (a film
    either of you picked in a revealed round; `together` when both picked it
    last round).
  - `list_runs`, `get_run`.
- **`summary.py`** doesn't import the Duo service, so the snapshot and matches
  can use it: the activity summary per Duo (runs, and when one became ready to
  reveal), and the saved plan.
- **`router.py`** has limits: starting, 60 a minute; answers and other actions,
  120 a minute, per student.
- **Realtime** (`realtime/publisher.py`): `activity.changed` → for each member,
  `activity:answered` / `activity:ready` (no answer), or the run as that member
  may see it (`activity:started`, `activity:revealed`, `activity:completed`,
  `activity:updated`). Events for a Duo that has ended since are dropped.
- **Elsewhere.**
  - `profiles/catalog.py` gains `INTENT_LABELS` (the app's words, with a test).
  - `core/errors.py` gains `too_early` (425).
  - The Duo snapshot gains `activity` and `savedPlanRunId`; `GET /v1/matches`
    gains `activity`.

## Frontend

- **Content.** `data/duoActivities.json` is the package; `data/duoActivities.ts`
  types it (checked at load) and keeps the exports the screens use. The
  simulated partner's `leans` and the fallback Two Truths are gone.
- **`services/activities`**: `ActivityService` and `HttpActivityService`
  (`toRun` turns each DTO into the app's run type; `toActivitySummary`). An
  answer's command id is also its `Idempotency-Key`, so the client may retry it.
- **Types** (`types/duo.ts`): each run type is the viewer's shape (`sealed`,
  `partnerAnswered`, nullable `theirs`, Two Truths' `author`). `PartnerEvent`,
  `TimedRun` and `Duo.partnerEvents` are gone; `Duo.activity` is the server's
  summary.
- **State** (`state/duo/activities.ts`):
  - `withServerRun` keeps the higher version.
  - When a run finishes, the first time this device learns of it, it words the
    server's moment (under the server's id) and applies a song swap to the
    queue and a chosen film to the Movie Room.
  - A starter is suggested only for a finish the viewer saw happen.
  - `social.ts` exposes `withActivityRun(s)` and `withSavedPlan`.
- **Provider** (`AppProvider`):
  - `loadActivities`, `startActivity`, `answerActivity`, `revealRun`,
    `savePlan`, `nextMovieRound` and `chooseMovie`. A 410 ends the Duo.
  - `activity:*` events: `activity:answered` and `activity:ready` re-read the
    run; the others carry it.
  - Runs are re-read after a reconnect.
- **Screens.**
  - `useRun` starts or resumes the run as a screen opens, seals answers
    (keeping the command id until one goes through), and reports errors.
    `ActivityLoading` and `ActivityProblem` show loading and failures in the
    shell's style.
  - Choice games reveal round by round when the other person has picked. Their
    presence decides the waiting words.
  - Guess Me shows the server's options.
  - Two Truths has a "write your three" step, the author's waiting and result
    views, and the guesser's existing view.
  - The written answers, First Hangout, Campus Bingo and Song Swap lock in,
    wait, then "Ready? → Reveal".
  - "What should we watch?" has sealed rounds, another round, and choosing a
    film.
  - `live` is the other person's real presence in that room (it replaces the
    simulated "pace").
- **Removed.**
  - `MockDuoPartnerService`, `DuoPartnerService` and `data/partnerScripts.ts`.
  - The partner scheduler: `scheduler.ts` only expires invitations now.
  - `schedule`, `maybeScheduleInvite` and the partner's queue replies, track
    reactions, invitation replies and screening reactions.
  - The client-side question pickers.
  - "That scene…" no longer claims "you both reacted"; the shared moment needs
    the other person's own reaction (Phase 15).
- **Storage.**
  - Runs and the activity summary are never saved.
  - Every Duo saved from now on is marked `sealed`. One without the mark (saved
    before Phase 14) has its moments, starter, queue, reactions, film and
    invitations dropped once: they came from the simulated partner.
- **Copy.** The Duo settings now say every activity answer is the other
  person's own, and that room invitations, the queue and the film don't reach
  them yet. The Privacy page says answers are kept encrypted on the server and
  shown to the other person only once revealed.
