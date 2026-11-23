# The Last Page, Wave 1 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the new Duo home, the Games screen, game covers, the shared motion primitives and drawn marks, and the first five new games (Who's More Likely, Never Have I Ever, Stone Paper Scissors, Name Place Animal Thing, Book Cricket), end to end on the real stack.

**Architecture:** New games are Duo activity kinds on the existing server framework (one open run per Duo and kind, sealed answers in `activity_answers`, rules as pure functions, `activity.changed` outbox events). `rules.py` becomes a package so each game's rules are their own module. The app adds a games catalogue, per-game screens on a shared `GameShell`, pure display logic in `src/lib/games/`, and motion primitives in `src/components/motion/`.

**Tech Stack:** FastAPI, SQLAlchemy 2 (async), Alembic, Postgres, pytest; React 19, TypeScript strict, Vite, Tailwind 4, framer-motion 14, Vitest, Playwright.

**Spec:** `docs/02-product-and-design/specs/2026-11-20-duo-last-page-design.md`. Waves 2–5 get their own plans (`…-wave-2.md` …) written when this one is done; they build on the interfaces below.

## Global Constraints

- The server decides moves, turns, randomness (`secrets`), results and moments; the app never falls back to local data.
- No win/loss record outlives one game; a game shows "played N times" and its last result only.
- Never nag; reasons are plain and true; no streaks, scores across games, rankings.
- Two pens: the viewer's marks are rani (`--primary`), the other's are ink (`--ink` on paper); shape backs every colour.
- Motion: transform/opacity/clip-path/stroke-dashoffset only; no CSS `transition` on framer-transformed elements; no framer `drag`/`layout`; every animation has a `useReducedMotion()` path; Ink 160 ms, Flip 320 ms, Unfold 420 ms, Lift 280 ms spring.
- Text AA via `src/lib/palette.test.ts`; 44px targets; nothing under 12px; no kicker above a heading; messages about state are plain centred text, never a card.
- Strict TS, no `any`, `import type`; domain types in `src/types/`; HTTP only through `src/services/api`.
- `frontend/src/data/duoActivities.json` and `backend/app/modules/activities/content.json` stay byte-identical.
- Round keys match `^[a-z0-9-]{1,40}$` (no colons).
- Commit after each task on branch `duo-last-page`; never push.

## Review Focus

1. A member answers a round of Stone Paper Scissors that isn't the current one (late double-tap, stale screen): refused with `answer_invalid` `roundKey`, never a second throw.
2. Book Cricket: the non-batting member sends a ball, or a ball arrives after the innings ended: refused (`not_your_part` / `run_closed`); the page is rolled once per stored ball, never re-rolled on retry (same `clientCommandId`).
3. Name Place Animal Thing answered more than 90 s after opening: stored as blanks with `late: true`; a member can't open round 2 before answering round 1.
4. Duo home with no runs, no messages, no moments, partner offline: every section renders its plain empty line; nothing throws on missing `games` keys.
5. Two phones start the same new game at the same moment: one run (existing partial index), both screens show it.

---

## File Structure

Backend (`backend/app/`):
- `db/enums.py` — new `ActivityKind`/`MomentKind` members.
- `db/base.py` — `str_enum(..., length)` already sizes columns; pin `length=40` for activity kinds in `db/models/activities.py`, `db/models/rooms.py` (invitation activity), moments model.
- `migrations/versions/20261120_0035_duo_games_wave1.py` — widen + rewrite CHECKs.
- `modules/activities/rules/` (package): `__init__.py` (re-exports the public API), `common.py` (errors, rotation, `clean_text`, `Answers`), `sealed.py` (choice games, Who's More Likely, Never Have I Ever), `classic.py` (Two Truths, Guess Me, written, hangout, bingo, song swap, movie pick — moved unchanged), `sps.py`, `npat.py`, `cricket.py`, `views.py` (dispatch `view`, `_status`), `outcome.py` (`outcome_of`).
- `modules/activities/schemas.py` — new answer and run DTOs.
- `modules/activities/content.json` + `content.py` — new content.
- `modules/activities/service.py` — `rand` injection, `outcome` on completion, `end`.
- `modules/activities/router.py` — `POST …/{run_id}/end`.
- `modules/activities/summary.py` — `games(db, match_id, viewer)`.
- `modules/duos/schemas.py`, `service.py` — `DuoSnapshot.games`.
- `modules/rooms/invitations.py` — activity map + replace own pending game invitation.
- `modules/realtime/protocol.py`, `presence.py`, `gateway.py` — optional `activity` on `room:enter` / presence.
- Housekeeping job (where `invitations.expire_due` is scheduled) — `activities.service.end_idle(now)`.

Frontend (`frontend/src/`):
- `types/duo.ts` — kinds, runs, answers, `DuoGames`, presence `activity`.
- `services/activities/HttpActivityService.ts` — `toRun` cases, `end`; `ActivityService.ts` interface.
- `services/duos/HttpDuoService.ts` — `games`.
- `config/activities.ts` — `group`, `plays` per kind; `config/games.ts` — catalogue order.
- `lib/games/` — `sps.ts`, `cricket.ts`, `npat.ts`, `likely.ts`, `catalogue.ts`, `results.ts`.
- `lib/duo.ts` — `yourMoves`; `lib/duoRecommendations.ts` — `tonightsGame`.
- `components/motion/` — `InkPath.tsx`, `PageFlip.tsx`, `Unfold.tsx`, `LiftFrom.tsx`.
- `components/duo/games/` — `marks/` (one file per game + `index.ts`), `GamesIndex.tsx`, `GameRow.tsx`, `TonightPage.tsx`, `ChitBowl.tsx`, `GameCover.tsx`, `GameShell.tsx`, `ResultStub.tsx`, `boards/` as needed.
- `components/duo/home/` — `Masthead.tsx`, `YourMove.tsx`, `PlaySection.tsx`, `HangOut.tsx`, `TalkSection.tsx`, `KeptStubs.tsx` (replacing `DuoHero`, `Experiences`, `ConversationPreview`, `MomentsWall` usage on the home).
- `components/duo/activities/` — `LikelyGame.tsx`, `NeverGame.tsx`, `StonePaperScissors.tsx`, `NameGame.tsx`, `BookCricket.tsx`.
- `pages/duo/DuoHome.tsx`, `DuoActivity.tsx`, `DuoRoom.tsx`.
- `lib/palette.test.ts` — new pairings.
- `e2e/games.spec.ts` (new), `e2e/rooms.spec.ts`, `e2e/realtime.spec.ts` (updated texts).

---

## Backend

### Task 1: Kinds, columns and the migration

**Files:**
- Modify: `backend/app/db/enums.py` (ActivityKind, MomentKind)
- Modify: `backend/app/db/models/activities.py`, `backend/app/db/models/rooms.py`, the moments model (`str_enum(..., length=40)`)
- Create: `backend/migrations/versions/20261120_0035_duo_games_wave1.py`
- Modify: `backend/app/modules/rooms/invitations.py` (activity→room map: new kinds → `games`)
- Test: `backend/tests/activities/test_kinds.py`

**Interfaces:**
- Produces: `ActivityKind.WHO_MORE_LIKELY = "who_more_likely"`, `NEVER_HAVE_I_EVER = "never_have_i_ever"`, `STONE_PAPER_SCISSORS = "stone_paper_scissors"`, `NAME_PLACE_ANIMAL_THING = "name_place_animal_thing"`, `BOOK_CRICKET = "book_cricket"`; the same five in `MomentKind`.

- [ ] **Step 1: Write the failing tests** `test_new_kinds_round_trip(auth)`: insert an `ActivityRun` of each new kind and a `DuoMoment` of each new kind, commit, read back. `test_invitation_to_new_game_is_in_games_room(auth)`: invite with `{"room": "games", "activity": "book_cricket"}` → 201; with room `music` → 422.
- [ ] **Step 2: Run** `uv run pytest tests/activities/test_kinds.py -q` — FAIL (enum value / CHECK violation).
- [ ] **Step 3: Implement.** Enum members; models pin `length=40`; migration `upgrade()` alters `activity_runs.kind`, `duo_moments.kind`, `duo_invitations.activity` to `sa.String(40)`, drops and recreates their CHECK constraints (names as created in 0008/0009: read them from those migrations) with the full value lists; `downgrade()` restores the old lists and lengths. Invitation map entries.
- [ ] **Step 4: Run** the test file and `uv run alembic upgrade head && uv run alembic downgrade -1 && uv run alembic upgrade head` — PASS / no error.
- [ ] **Step 5: Commit** `feat(duo): new game kinds and wider kind columns`.

### Task 2: Split `rules.py` into a package (no behaviour change)

**Files:**
- Create: `backend/app/modules/activities/rules/{__init__,common,classic,sealed,views,outcome}.py`
- Delete: `backend/app/modules/activities/rules.py`
- Test: existing `tests/activities/*`

**Interfaces:**
- Produces (re-exported from `rules/__init__.py`, unchanged signatures): `CHOICE_KINDS`, `WRITTEN_KINDS`, `REVEAL_KINDS`, `SINGLE_ROUND`, `rotation`, `unplayed_first`, `guess_me_content`, `movie_options`, `picked_movies`, `clean_text`, `round_keys`, `clean_answer`, `complete`, `all_in`, `round_revealed`, `view`, `keeps_moment`, `not_ready`, `not_your_part`, `answer_invalid`, `ProfileAnswers`, `Answers`.
- Produces (new, in `common.py`): `Rand = Callable[[int], int]` (a `randbelow`), passed from service to `clean_answer(run, viewer, round_key, answer, answers, *, rand: Rand = secrets.randbelow, now: datetime)`.

- [ ] **Step 1:** Move code verbatim into modules by responsibility; `__init__` re-exports; add `rand` and `now` keyword params to `clean_answer` (unused by old kinds); service passes `rand=secrets.randbelow, now=now`.
- [ ] **Step 2: Run** `uv run pytest tests/activities -q` and `uv run mypy app/modules/activities` and `uv run ruff check app/modules/activities` — all PASS.
- [ ] **Step 3: Commit** `refactor(activities): rules as a package`.

### Task 3: Content for the new games

**Files:**
- Modify: `backend/app/modules/activities/content.json` and copy to `frontend/src/data/duoActivities.json` (byte-identical)
- Modify: `backend/app/modules/activities/content.py`, `frontend/src/data/duoActivities.ts`
- Test: `backend/tests/activities/test_content.py`

**Interfaces:**
- Produces JSON keys: `whoMoreLikely: {rounds: 6, questions: [{id: "wml-…", prompt: string, starter: string}] ×24}`, `neverHaveIEver: {rounds: 6, statements: [{id: "nhie-…", text: string (completes "Never have I ever …"), starter: string}] ×30}`, `nameGame: {rounds: 3, fieldMax: 40, secondsToAnswer: 60, graceSeconds: 30, letters: "ABCDEFGHIJKLMNOPRSTUVWY"}`, `stonePaperScissors: {winsNeeded: 3, maxRounds: 9}`, `bookCricket: {legalBalls: 6, maxBalls: 16}`.
- Produces `Content` fields: `likely_rounds`, `likely_ids`, `never_rounds`, `never_ids`, `name_rounds`, `name_field_max`, `name_seconds`, `name_grace`, `name_letters`, `sps_wins`, `sps_max_rounds`, `cricket_legal_balls`, `cricket_max_balls`.

- [ ] **Step 1: Write failing tests**: `test_new_content_loads` asserts `len(CONTENT.likely_ids) == 24`, `len(CONTENT.never_ids) == 30`, ids unique and prefixed, `CONTENT.name_letters` has no `Q`, `X`, `Z`; existing parity test keeps passing.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3:** Write the content in the app's voice (Indian campus, warm, a little cheeky; no After dark content here). Examples to set the register: Who's More Likely: "…to get a proxy marked for the other", "…to finish a whole Maggi at 2 AM", "…to know the canteen uncle by name"; Never Have I Ever: "…bunked a lab to watch a film", "…slept in the library", "…had Maggi for dinner three nights running".
- [ ] **Step 4: Run** `uv run pytest tests/activities/test_content.py -q` and `cmp backend/app/modules/activities/content.json frontend/src/data/duoActivities.json` — PASS / no output.
- [ ] **Step 5: Commit** `feat(activities): content for Who's More Likely, Never Have I Ever and the new games`.

### Task 4: Who's More Likely and Never Have I Ever

**Files:**
- Modify: `rules/sealed.py`, `rules/views.py`, `schemas.py`, `service.py` (`_new_content`)
- Test: `backend/tests/activities/test_sealed_games.py`

**Interfaces:**
- Produces answers: `PointAnswer {type: "point", at: "me" | "them"}` (stored as `{"at": <user id pointed at>}`), `HaveAnswer {type: "have", have: bool}`.
- Produces DTOs: `LikelyRoundOut {questionId, mine: Side, theirs: Side}` (sides from the viewer: who each pointed at), `LikelyRunOut {kind: "who_more_likely", questionIds, rounds, sealed: [{questionId, mine: Side}], partnerAnswered}`; `NeverRoundOut {questionId, mine: bool, theirs: bool}`, `NeverRunOut {kind: "never_have_i_ever", questionIds, rounds, sealed: [{questionId, mine: bool}], partnerAnswered}`.
- Behaviour: round keys are the question ids (`_new_content` picks `rounds` unplayed-first, like choice games); a round reveals when both answered (emit `revealed` like choice kinds); completes after the last; `keeps_moment` True; status like `CHOICE_KINDS` (a sealed unmatched answer = `waitingForPartner`).

- [ ] **Step 1: Write failing tests** (two real students, `matched_pair`): `test_likely_rounds_seal_then_reveal_from_each_side` (Alice points `them`, Bob points `me` → both see `mine/theirs` worded from their side: Alice `{mine:"them", theirs:"them"}`, Bob `{mine:"me", theirs:"me"}`); `test_likely_hides_partner_pick_until_both`; `test_never_completes_after_last_round_and_keeps_moment`; `test_point_answer_refused_for_never` (422 `answer_invalid`).
- [ ] **Step 2: Run** `uv run pytest tests/activities/test_sealed_games.py -q` — FAIL.
- [ ] **Step 3: Implement** in `sealed.py` alongside the choice games (`SEALED_ROUND_KINDS` = choice kinds ∪ the two), DTOs, view branches.
- [ ] **Step 4: Run** the file and the whole `tests/activities` — PASS.
- [ ] **Step 5: Commit** `feat(activities): Who's More Likely and Never Have I Ever`.

### Task 5: Stone Paper Scissors

**Files:**
- Create: `rules/sps.py`
- Modify: `rules/views.py`, `rules/__init__.py` (dispatch), `schemas.py`
- Test: `backend/tests/activities/test_sps.py`

**Interfaces:**
- Produces answer `ThrowAnswer {type: "throw", throw: "stone" | "paper" | "scissors"}`.
- Produces `SpsRoundOut {mine: Throw, theirs: Throw, winner: Side | null}`, `SpsRunOut {kind: "stone_paper_scissors", rounds: SpsRoundOut[], sealed: Throw | null, partnerThrew: bool, score: {mine: int, theirs: int}, winner: Side | "draw" | null}`.
- Rules: `round_keys(run, viewer)` = `r1…rN` where N = revealed rounds + 1 while not finished; only `rN` is answerable; tie rounds count toward the 9 but not the score; finished when a side reaches `sps_wins` or `r{sps_max_rounds}` is revealed. `outcome_of` writes `{"winner": <user id> | None, "score": {<id>: n}}`.

- [ ] **Step 1: Write failing tests:** `test_sps_round_reveals_and_scores`, `test_sps_tie_round_does_not_score`, `test_sps_first_to_three_completes`, `test_sps_nine_rounds_cap_draw` (rand-free: deterministic throws), `test_sps_only_current_round_answerable` (answer `r2` before `r1` revealed → 422 roundKey), `test_sps_retry_same_command_returns_run`, `test_both_start_sps_at_once_get_one_run` (`asyncio.gather` of two starts → same id).
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(activities): Stone Paper Scissors`.

### Task 6: Name Place Animal Thing

**Files:**
- Create: `rules/npat.py`
- Modify: `rules/views.py`, `schemas.py`, `service.py` (`_new_content` draws 3 distinct letters with `secrets.choice` from `CONTENT.name_letters`)
- Test: `backend/tests/activities/test_npat.py`

**Interfaces:**
- Produces answers `OpenAnswer {type: "open"}` (round key `r<n>-open`, stored `{"openedAt": iso}`), `NameAnswer {type: "names", name: str, place: str, animal: str, thing: str}` (each ≤ `name_field_max`, blank allowed; stored with `"late": bool`).
- Produces `NameFieldOut {mine: str, theirs: str, mineScore: int, theirsScore: int}`, `NameRoundOut {letter: str, fields: {name, place, animal, thing}: NameFieldOut}`, `NameRunOut {kind: "name_place_animal_thing", openRound: int | null, openLetter: str | null, openedAt: datetime | null, rounds: NameRoundOut[], sealed: int[] (rounds answered by me, not them), partnerAnswered: int[], totals: {mine, theirs}, winner: Side | "draw" | null}`.
- Rules: a member opens round n only after answering n−1; the letter of an unopened round is never in the view; an answer later than `name_seconds + name_grace` after `openedAt` is stored as four blanks with `late: true`; scoring per field: blank or wrong first letter (case- and accent-folded) 0, same as the other's (folded, trimmed) 5, else 10; a round reveals when both answered; completes after round 3; outcome = higher total.

- [ ] **Step 1: Write failing tests:** `test_name_letter_hidden_until_opened`, `test_name_must_answer_round_before_opening_next`, `test_name_scoring_unique_same_wrong_blank` (pure: `score_round("M", {...}, {...})`), `test_name_late_answer_stored_as_blanks` (inject `now`), `test_name_completes_after_three_rounds_with_outcome`.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement** (`score_round(letter: str, mine: dict[str, str], theirs: dict[str, str]) -> tuple[dict[str, int], dict[str, int]]` in `npat.py`). **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(activities): Name Place Animal Thing`.

### Task 7: Book Cricket

**Files:**
- Create: `rules/cricket.py`
- Modify: `rules/views.py`, `schemas.py`, `service.py` (`_new_content`: `{"order": [starter_id, other_id]}`)
- Test: `backend/tests/activities/test_cricket.py`

**Interfaces:**
- Produces answer `BallAnswer {type: "ball"}`; stored `{"page": int}` where `page = 2 * rand(199) + 2`.
- Produces `BallOut {page: int, result: "runs" | "noBall" | "out", runs: int}`, `InningsOut {batter: Side, balls: BallOut[], total: int, legalBalls: int, out: bool, done: bool}`, `CricketRunOut {kind: "book_cricket", innings: InningsOut[] (1–2), batting: Side | null, target: int | null, winner: Side | "draw" | null}`.
- Pure helpers: `ball_of(page: int) -> tuple[str, int]` (0 → out/0; 2/4/6 → runs; 8 → noBall/1), `innings_of(pages: list[int], *, legal: int, max_balls: int, target: int | None) -> InningsState`.
- Rules: round keys `b1…b16` for the current batter only; the other member answering → `not_your_part`; an innings ends on out, `legal` legal balls, `max_balls` balls, or (second innings) passing the target; nothing sealed (both see every ball at once); completes after the second innings; outcome = more runs.

- [ ] **Step 1: Write failing tests:** `test_ball_of_digits` (pure, all five digits), `test_cricket_rolls_once_and_retry_keeps_page` (inject `rand` returning 72 → page 146; same command id twice → one ball), `test_cricket_other_member_cannot_bat` (409 `not_your_part`), `test_cricket_innings_ends_on_out_then_chase`, `test_cricket_chase_ends_when_target_passed`, `test_cricket_no_ball_does_not_count_and_cap_16`, `test_cricket_ball_after_run_complete_refused` (409 `run_closed`).
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement** (the service passes `rand`; tests override via a fixture that monkeypatches `secrets.randbelow` in `service`). **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(activities): Book Cricket`.

### Task 8: Outcomes, games summary, End game, idle end, invitations

**Files:**
- Create: `rules/outcome.py`
- Modify: `service.py` (store `run.outcome = rules.outcome_of(run, members, answers)` on completion; `end(db, cipher, viewer, duo_id, run_id)`; `end_idle(db, now)`), `router.py` (`POST /{run_id}/end` → `RunOut`), `summary.py` (`games`), `modules/duos/schemas.py` (`GameSummary`, `LastResult`, `DuoSnapshot.games: dict[ActivityKind, GameSummary]`), `modules/duos/service.py`, the housekeeping scheduler, `modules/rooms/invitations.py`
- Test: `backend/tests/activities/test_games_summary.py`, `backend/tests/rooms/test_invitations.py` (add)

**Interfaces:**
- Produces `LastResult {winner: Side | "draw" | null, summary: str | null, at: datetime}`, `GameSummary {played: int, last: LastResult | null}`; `played` counts completed runs whose outcome isn't `ended`; `summary` is a short neutral string the server composes from the outcome (e.g. `"23 to 22"`, `"3–1"`, `"35 to 30"`), null for kinds without a result.
- `end`: open run → completed with `outcome = {"ended": {"by": <user id>}}`, no moment, event `completed`; already completed → returned as is.
- `end_idle(db, now)`: completes as ended every open run with `updated_at < now − 14 days`; scheduled with the existing housekeeping job.
- Invitations: posting an invitation to room `games` when the poster already has a pending one there updates that invitation's `activity` and `created_at` (not a 409); the other member's pending one still answers 409 `invitation_waiting`.

- [ ] **Step 1: Write failing tests:** `test_games_summary_counts_and_last_result_from_viewer_side` (SPS win for Alice: Alice sees `winner: "me"`, Bob `"them"`; two plays → `played: 2`), `test_ended_run_not_counted_and_frees_slot`, `test_end_idle_after_fourteen_days`, `test_reinvite_to_another_game_replaces_own_pending`.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** `uv run pytest tests/activities tests/rooms tests/duos -q` — PASS.
- [ ] **Step 5: Commit** `feat(duo): games played, last result, end game`.

### Task 9: Presence knows the game

**Files:**
- Modify: `backend/app/modules/realtime/protocol.py` (`RoomEnter.activity: ActivityKind | None = None`), `presence.py` (store/publish `activity`), `gateway.py`, `docs/03-engineering/build-phases/phase-12/EVENTS.md`
- Test: `backend/tests/realtime/test_presence_activity.py`

**Interfaces:**
- Produces: `presence:update` gains `activity` (kind or null).

- [ ] **Step 1: Write failing test** `test_room_enter_with_activity_reaches_partner` (two websocket clients; Alice sends `room:enter {room: "games", activity: "book_cricket"}` → Bob receives `presence:update` with `activity: "book_cricket"`).
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement + document.** **Step 4: Run** `uv run pytest tests/realtime -q` — PASS.
- [ ] **Step 5:** Export OpenAPI (`uv run python scripts/export_openapi.py`), then in `frontend` `npm run api:types`. **Commit** `feat(realtime): presence carries the game`.

## Frontend

### Task 10: Types, service mapping, catalogue config

**Files:**
- Modify: `frontend/src/types/duo.ts`, `frontend/src/services/activities/{ActivityService,HttpActivityService}.ts`, `frontend/src/services/duos/HttpDuoService.ts`, `frontend/src/config/activities.ts`, `frontend/src/lib/duo.ts` (presence parsing if there)
- Create: `frontend/src/config/games.ts`
- Test: `frontend/src/services/activities/HttpActivityService.test.ts` (extend)

**Interfaces:**
- Produces types: `ActivityKind` gains the five; `LikelyRound = {questionId: string; mine: Participant; theirs: Participant}`, `NeverRound = {questionId: string; mine: boolean; theirs: boolean}`; `WhoMoreLikelyRun`, `NeverHaveIEverRun`, `StonePaperScissorsRun`, `NameGameRun`, `BookCricketRun` (field names = the DTOs, camelCase, timestamps as epoch ms); answers `{type: "point"; at: Participant}`, `{type: "have"; have: boolean}`, `{type: "throw"; throw: Throw}`, `{type: "open"}`, `{type: "names"; name; place; animal; thing}`, `{type: "ball"}`; `type Throw = "stone" | "paper" | "scissors"`; `interface DuoGames = Partial<Record<ActivityKind, {played: number; last: {winner: Participant | "draw" | null; summary: string | null; at: number} | null}>>` on `Duo.games`; `DuoPresence.activity: ActivityKind | null`.
- `ActivityService.end(duoId, runId): Promise<DuoActivityRun>`.
- `ActivityInfo` gains `group: "know" | "play" | "desk" | "afterDark" | "talk" | "hangout"`, `plays: "live" | "turns" | "both"`, `available: boolean` (false for kinds of later waves; none in this wave's type union).
- `config/games.ts`: `GAME_GROUPS: readonly {id: "know" | "play" | "desk" | "afterDark"; title: string; kinds: readonly ActivityKind[]}[]` with titles "Get to know each other", "Just play", "Desk games", "After dark".

- [ ] **Step 1: Write failing tests:** `toRun` maps one DTO of each new kind (fixture objects) to the domain type; `toDuo` maps `games` (missing → `{}`).
- [ ] **Step 2: Run** `npx vitest run src/services` — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS; `npx tsc -b` — PASS.
- [ ] **Step 5: Commit** `feat(duo): types and mapping for the new games`.

### Task 11: Pure game logic (display)

**Files:**
- Create: `frontend/src/lib/games/{sps,cricket,npat,likely,results,catalogue}.ts` + `*.test.ts`

**Interfaces:**
- `sps.ts`: `beats(a: Throw, b: Throw): boolean`, `verdictLine(mine: Throw, theirs: Throw, partnerName: string): string` ("Paper covers stone. Round to you." / "…Round to Kavya." / "Same throw. This round doesn't count.").
- `cricket.ts`: `ballOf(page: number): {result: "runs" | "noBall" | "out"; runs: number}` (mirrors the server), `stampWord(ball): "TWO" | "FOUR" | "SIX" | "NO BALL" | "OUT"`, `chaseLine(run: BookCricketRun, partnerName: string): string`.
- `npat.ts`: `fold(s: string): string` (NFD, strip marks, lowercase, trim) — display only.
- `likely.ts`: `likelyLine(round: LikelyRound, partnerName: string): string` ("You both said you." / "You both said Kavya." / "You said Kavya, Kavya said you." / "You said you, Kavya said Kavya.").
- `results.ts`: `lastResultLine(kind, last, partnerName): string | null` ("Last time: Kavya won, 23 to 22", "Last time: you won, 3–1", "Last time: a draw"), `playedLine(played: number): string` ("Not played yet", "Played once", "Played 6 times").
- `catalogue.ts`: `gameCatalogue(duo: Duo, presence: DuoPresence): {group; kinds: ActivityKind[]}[]` — groups from `GAME_GROUPS`, only `available` kinds, live-capable kinds first within a group when `presence.state` is `online` or `in_activity`; `gameState(duo, kind, partnerName): {label: string; tone: "turn" | "live" | "new" | "plain"}` ("Your turn", "Kavya's turn", "New", "<length>").

- [ ] **Step 1: Write failing tests** with exact strings above and the ordering rule. **Step 2: Run** `npx vitest run src/lib/games` — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(duo): game display logic`.

### Task 12: Motion primitives

**Files:**
- Create: `frontend/src/components/motion/{InkPath,PageFlip,Unfold,LiftFrom}.tsx` + `motion.test.tsx`
- Modify: `frontend/src/lib/motion.ts` (durations `INK_MS = 160`, `FLIP_MS = 320`, `UNFOLD_MS = 420`, `LIFT` spring)

**Interfaces:**
- `<InkPath d: string; drawn: boolean; stroke: string; width: number; delay?: number />` — SVG path with `pathLength=1`, animates `strokeDashoffset` 1→0 over `INK_MS` when `drawn` turns true; reduced motion: drawn at once.
- `<PageFlip flipKey: string | number; onTurned?: () => void; children />` — the right leaf turns once per key change (rotateY 0→−178°, `FLIP_MS`), calls `onTurned` at the end (immediately under reduced motion).
- `<Unfold open: boolean; children />` — scaleY 0.08→1.04→1, rotate −4°→1°→−1°, `UNFOLD_MS`.
- `useLift(): {capture(el: HTMLElement): void; style: MotionStyle; …}` — measured-rect FLIP from a captured element to the target, transform only, `LIFT` spring; no framer `layout`.

- [ ] **Step 1: Write failing tests** (jsdom): reduced motion renders final state immediately (`strokeDashoffset` 0 for InkPath when `drawn`; `onTurned` called synchronously); `Unfold` renders children only when `open`.
- [ ] **Step 2–4:** run (FAIL) → implement → run (PASS).
- [ ] **Step 5: Commit** `feat(motion): ink, flip, unfold, lift`.

### Task 13: Game marks

**Files:**
- Create: `frontend/src/components/duo/games/marks/{ThisOrThat,WouldYouRather,GuessMe,TwoTruths,CampusBingo,WhoMoreLikely,NeverHaveIEver,StonePaperScissors,NameGame,BookCricket,Questions,CampusMemory}.tsx`, `marks/papers.tsx` (shared `<defs>` patterns: ruled, graph), `marks/index.ts`
- Test: `frontend/src/components/duo/games/marks/marks.test.tsx`

**Interfaces:**
- `GAME_MARKS: Record<ActivityKind, ComponentType<{title?: string; className?: string}>>` for every kind in the union; each renders one `<svg viewBox="0 0 64 64" role="img">` with a `<title>` when `title` is given, else `aria-hidden`. Drawings follow the approved proposal page (same paths, two pens: `var(--primary)` for "you", `hsl(var(--ink))` for "them"). Patterns use ids namespaced with `useId()` so repeated marks never collide.

- [ ] **Step 1: Write failing test:** every `ActivityKind` has a mark; two instances of the same mark on one page produce distinct pattern ids.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** `feat(duo): drawn game marks`.

### Task 14: Your move and tonight's game (selectors)

**Files:**
- Modify: `frontend/src/lib/duo.ts` (`yourMoves`), `frontend/src/lib/duoRecommendations.ts` (`tonightsGame`, Movie open from day one, `hangoutOpen`)
- Test: `frontend/src/lib/duo.test.ts`, `frontend/src/lib/duoRecommendations.test.ts`

**Interfaces:**
- `yourMoves(duo: Duo, partnerName: string, now: number): YourMove[]` where `YourMove = {kind: "invitation" | "turn" | "owed" | "resume"; title: string; detail: string; room: DuoRoomId; activity: ActivityKind | null; invitationId?: string}`, ordered: incoming pending invitation, then runs where `status === "inProgress"` and the other person has moved (turn games: it's your turn; sealed: `partnerAnswered` non-empty), then the viewer's in-progress runs; at most 3.
- `tonightsGame(viewer: Profile, partner: Profile, duo: Duo, presence: DuoPresence, now: number): {kind: ActivityKind; reason: string}` — new Duo → `this_or_that` with the shared-signal reason; partner live → a live-capable game not played yet ("Kavya's here, and you haven't played this yet."); else the unplayed game rotating by day (`Math.floor(now / 864e5)`); reasons plain and true.
- `hangoutOpen(duo: Duo): boolean` — a completed run or a room visit (today's `warmedUp` rule).

- [ ] **Step 1: Write failing tests** for each ordering case, the 3 cap, each tonight branch, and `hangoutOpen`. **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** `feat(duo): your move and tonight's game`.

### Task 15: The new Duo home

**Files:**
- Create: `frontend/src/components/duo/home/{Masthead,YourMove,PlaySection,HangOut,TalkSection,KeptStubs}.tsx`
- Modify: `frontend/src/pages/duo/DuoHome.tsx`, `frontend/src/components/duo/DuoHeader.tsx` ("<name> & you"), `frontend/src/lib/palette.test.ts`
- Delete when unused: `components/duo/home/{DuoHero,Experiences,ConversationPreview,MomentsWall}.tsx` (and their tests), `ExperiencesSheet.tsx` stays only if still referenced
- Modify: `frontend/e2e/rooms.spec.ts`, `frontend/e2e/realtime.spec.ts` (new texts)
- Test: `frontend/src/pages/duo/DuoHome.test.tsx`

**Interfaces:**
- Consumes `yourMoves`, `tonightsGame`, `hangoutOpen` (Task 14), `GAME_MARKS` (Task 13), `lastResultLine`/`playedLine` (Task 11).
- Masthead exactly as the approved proposal (v2): `h1` partner name (`font-display`, `clamp(2.4rem,13vw,3.1rem)`), "and you, since {date}" (or "matched today"), photos (partner 92×118 rotated −5°, viewer 76×98 rotated 6°, paper border 4px, `card-shadow`), one staple across both; presence line with mor dot; shared sentence (`sharedChips` de-duplicated by folded label) with marigold words; "<name>'s profile →"; container query stacks below 300px. Staple lands once per Duo (`flags` key `duoStapled:<id>`) with the stamp curve.
- Empty states are plain centred text: Talk "Nothing said yet. Start with something better than \"hey\"."; Kept "Nothing kept yet. Finish a game and it lands here."

- [ ] **Step 1: Write failing tests:** renders partner name as the heading; "Your move" absent when `yourMoves` is empty; Kept empty line; Plan a hangout shows "Opens once you've done something together" when `!hangoutOpen`; shared chips de-duplicated ("Coffee & conversation" and "Café & conversations" → one).
- [ ] **Step 2: Run** `npx vitest run src/pages/duo` — FAIL. **Step 3: Implement.** **Step 4: Run** vitest + `npm run lint` + `npx tsc -b` — PASS.
- [ ] **Step 5: Commit** `feat(duo): the new Duo home`.

### Task 16: Games screen, cover and shell

**Files:**
- Create: `frontend/src/components/duo/games/{GamesIndex,GameRow,TonightPage,ChitBowl,GameCover,GameShell,ResultStub}.tsx`
- Modify: `frontend/src/pages/duo/DuoRoom.tsx` (games → `GamesIndex`), `frontend/src/pages/duo/DuoActivity.tsx` (cover → play; registry for new kinds), `frontend/src/components/duo/activities/ActivityShell.tsx` (kept for existing screens; `GameShell` for new ones)
- Delete: `frontend/src/components/duo/rooms/GamesRoom.tsx`
- Test: `frontend/src/components/duo/games/GamesIndex.test.tsx`, `GameCover.test.tsx`

**Interfaces:**
- `GameCover {kind, duo, partner, presence, onPlay(): void, onInvite(): void}` — rules text per kind from `config/activities.ts` (`rules: readonly string[]`, added there), "About N min · live, or turns", presence line, primary "Play with <name>" (live) or "Start" + "Invite <name>".
- `ResultStub {title: string; line: string; tone: "gold" | "paper"}` — reuses `Stub`.
- `ChitBowl {kinds: ActivityKind[]; onPick(kind): void}` — `Unfold` chit; "Another" re-picks a different kind.
- `GameShell {title, kind, partner, presence, onClose, menu?: {onEnd(): void}, children}` — header with × , centred title, "⋯" menu with "End game" (confirm inline: "End this game? It won't count.").
- Opening a game from a `GameRow` (or the tonight page) captures the row's mark with `useLift().capture` and the cover's sheet animates from it (Task 12); back from the cover reverses it. `DuoRoom.tsx`'s existing card→room launch keeps working for Music and Movie.

- [ ] **Step 1: Write failing tests:** groups render in `GAME_GROUPS` order; a row shows `playedLine`/`lastResultLine`; "Your turn" tone for an in-progress run with the partner moved; chit bowl calls `onPick` with a kind from the list; cover shows "Invite Kavya" when offline.
- [ ] **Step 2–4:** FAIL → implement → PASS (vitest, lint, tsc).
- [ ] **Step 5: Commit** `feat(duo): games screen and covers`.

### Task 17: Who's More Likely and Never Have I Ever screens

**Files:**
- Create: `frontend/src/components/duo/activities/{SealedRoundsGame,LikelyGame,NeverGame}.tsx`
- Modify: `frontend/src/lib/activities.ts` (moments and starters: `likelyMoment`, `neverMoment`, `likelyStarter`, `neverStarter`), `DuoActivity.tsx`
- Test: `frontend/src/components/duo/activities/SealedRoundsGame.test.tsx`

**Interfaces:**
- `SealedRoundsGame` generalises the choose → lock in → 3·2·1 → reveal loop from `ChoiceGame` (which stays for This or That / Would You Rather) with props `{kind, options: {value, label, mark?}[], question(id): string, revealLine(round): string}`; selection circles in rani with `InkPath`.

- [ ] **Step 1–4:** tests for: lock-in disabled until a pick; waiting line wording live vs away; reveal shows both picks with the right pens; summary lists rounds. FAIL → implement → PASS.
- [ ] **Step 5: Commit** `feat(duo): Who's More Likely and Never Have I Ever screens`.

### Task 18: Stone Paper Scissors screen

**Files:** Create `components/duo/activities/StonePaperScissors.tsx` (+ `games/boards/Throws.tsx` drawings) — Test `StonePaperScissors.test.tsx`

- Interfaces: consumes `SpsRunOut` mapping, `verdictLine`, `StampCountdown`, `InkPath`. The countdown sits in the empty band below the throws (never over labels). After reveal the throws grid is unmounted (not hidden by CSS).
- [ ] **Steps 1–5:** tests (pick → lock; their throw stays hidden until revealed; verdict text; "You take it." / "Kavya takes it." on finish) → implement → PASS → commit `feat(duo): Stone Paper Scissors screen`.

### Task 19: Name Place Animal Thing screen

**Files:** Create `components/duo/activities/NameGame.tsx` — Test `NameGame.test.tsx`

- Interfaces: opening a round calls `answer("r<n>-open", {type: "open"})` once (guarded against double effects in StrictMode); four `field-paper` inputs (16px, labels visible); 60 s timer as a `scale-x` bar from the server's `openedAt` (clock-corrected), auto-submit at 0; reveal sheet: ruled paper, margin line, same answers row marigold with ink words.
- [ ] **Steps 1–5:** tests (open called once; auto-submit at 0 with fake timers; same-answer row marked) → implement → PASS → commit `feat(duo): Name Place Animal Thing screen`.

### Task 20: Book Cricket screen

**Files:** Create `components/duo/activities/BookCricket.tsx`, `games/boards/Book.tsx` — Test `BookCricket.test.tsx`

- Interfaces: `PageFlip` on each new ball; the stamp hides when a new flip starts; number lands at the end of the flip; scorecard paper strip; balls row (legal balls as circles, no-balls as small chips, OUT dark); "Open the book" disabled while a ball is on its way and when it's not your innings ("Kavya is batting"); chase line from `chaseLine`.
- [ ] **Steps 1–5:** tests (button disabled out of turn; stamp word from the last ball; chase line; result stub when complete) → implement → PASS → commit `feat(duo): Book Cricket screen`.

### Task 21: Wave verification

- [ ] **Step 1:** `cd backend && uv run pytest -q` (full suite, ~15 min; never interrupt) — PASS.
- [ ] **Step 2:** `cd frontend && npm run lint && npm run build && npx vitest run` — PASS.
- [ ] **Step 3:** Create `frontend/e2e/games.spec.ts`: two browsers in one Duo play Stone Paper Scissors to the end and Book Cricket to the end; both see the result stub and `played` goes to 1 on the Games screen. Run `npm run test:e2e -- games.spec.ts rooms.spec.ts realtime.spec.ts` — PASS.
- [ ] **Step 4:** Motion scrub (Playwright, paused + seeked animations, phone size): Lift from row to cover, Flip + stamp, Ink ring, Unfold chit, staple. Each frame read; no motion crosses text; reduced-motion run shows end states.
- [ ] **Step 5:** Performance: Chrome trace with 4× CPU throttle scrolling the Games screen and playing 6 balls of Book Cricket; no frame over 50 ms on the main thread.
- [ ] **Step 6:** Impeccable detector on changed UI files and a gstack design-review pass on the running app; fix findings.
- [ ] **Step 7:** Whole-wave code review (superpowers:requesting-code-review) — fix every Critical/Important.
- [ ] **Step 8: Commit** fixes; write the Wave 2 plan.
