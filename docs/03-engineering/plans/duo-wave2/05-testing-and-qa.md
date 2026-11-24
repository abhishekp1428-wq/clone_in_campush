# 05 — Testing and QA

The test plan for every layer of Wave 2: where each test lives and how it runs, every test by task, what guards Wave 1, the edge cases, security, performance, visual and motion QA, CI, and the acceptance criteria. Run it at every gate.

This document **collects** the tests that [03-backend-guide.md](03-backend-guide.md) and [04-frontend-guide.md](04-frontend-guide.md) specify, and gives each its status. Their values are the values in 03 and 04. Where this document repeats one, 03 or 04 wins if the two ever differ; report the difference. The one thing defined here is the screen checklist SC1–SC15 (§2.1), which 01 and 04 point to.

Read [00-ground-rules.md](00-ground-rules.md) (§3.10, §7, §8) first. The working order and the gates are in [06-execution-checklist.md](06-execution-checklist.md). Unknowns are in [07-risks-and-open-questions.md](07-risks-and-open-questions.md) §5.

**Rulings applied here** (the architect's rulings of 2026-11-23, which bind every document; [07 §7](07-risks-and-open-questions.md#7-the-architects-rulings-of-2026-11-23) lists them all):
- W2-01 owns `frontend/src/components/duo/games/marks/papers.tsx` (`GraphPaper` gains `size`, default 64) and `frontend/src/lib/motion.ts` (`FINISH_HOLD_MS = 1000`; `LAST_BALL_HOLD_MS = FINISH_HOLD_MS`). Wave 2 screens hold a finish seen live for `FINISH_HOLD_MS` (G-1, G-4).
- Rough Sketch's timer warning is **"10 seconds left."**, Wave 1's digit form (G-2).
- W2-01 adds **three** palette rows (G-3).
- W2-01 is two commits. Between them exactly one test is red: `tests/rooms/test_invitations.py::test_each_activitys_room_is_the_apps`. Gate 1 is checked after both commits and is fully green (B-1).
- `_broken` in `tests/activities/test_run_list.py` forwards keyword arguments (B-2).
- The migration up/down/up runs against `campus_crush_test` with an explicit `DATABASE_URL`, never the development database (B-3).
- The 100-run list latency target is ≤ 500 ms. No baseline exists; W2-12 measures it and records it (U-5).
- Inside a lane, the screen is looked at on the lane's harness page; the real app with two students is checked at Gates 2b and 3 (C-1, §7.5).
- Full suites run at every gate in the main checkout; lanes run only their slice (C-5, §3).

**Baseline numbers** (the baseline `f68d92d`, from the final verification before it was merged with `main`): backend full suite 1284 passed; vitest 1142 passed; `tsc -b`, lint, build and `check:bundle` clean. e2e: the Duo, games, rooms and realtime specs pass; the sign-up and onboarding specs fail on this machine only (§1.5). At the hardening tip `1658067` the full suite also reported 1 skipped, with ruff, format and mypy clean and `npm audit` 0. Every Wave 2 gate ends with **0 failed**, no skip the baseline didn't have, and the passed counts above the baseline by the new tests.

---

## 1. Test strategy by layer

| Layer | Where the tests live | What it proves | Runs with |
|---|---|---|---|
| Backend unit | `backend/tests/activities/test_turns.py` (all pure); the "Pure" tests at the top of each `test_<game>.py` | Pure rules: replay, ids, limits, folding, content drawing | pytest, no database calls |
| Backend integration | `backend/tests/activities/test_*.py` (API tests), `backend/tests/realtime/test_activity_events.py`, `backend/tests/rooms/`, `backend/tests/db/test_migrations.py` | The flow through HTTP, the database, the outbox, the socket and the logs | pytest, against a real Postgres and Redis |
| Frontend unit | `frontend/src/lib/games/<game>.test.ts`, `lib/games/{turns,results,catalogue}.test.ts`, `lib/{duo,duoRecommendations,palette}.test.ts`, `state/duo/activities.test.ts`, `services/activities/HttpActivityService.test.ts` | Pure words, geometry, mapping, merge rules | Vitest (jsdom) |
| Frontend component | `frontend/src/components/duo/activities/<Game>.test.tsx`, `GameFinish.test.tsx`, `useRun.test.tsx`, `useTurnMove.test.tsx`, `components/duo/games/boards/{rovingFocus,SketchPad}.test.tsx`, `pages/duo/DuoActivity.test.tsx` | Screens and hooks, through Testing Library | Vitest (jsdom) |
| End to end | `frontend/e2e/games.spec.ts` (and the Wave 1 specs beside it) | Two students in two Edge browsers on the real API | Playwright |
| Visual and motion QA | Not committed (§7) | What a person sees, frame by frame | Edge, a local Playwright script |
| Performance | Not committed (§6) | The list's time, payload sizes, main-thread tasks at 4× CPU | pytest timing; Edge with CPU throttling |
| Security | Inside the backend integration tests (§5) | Secrecy, authorization, validation | pytest |

### 1.1 Backend unit tests (pure rules)

- **Where.** Each game's pure tests sit at the top of its own `backend/tests/activities/test_<game>.py`, under "Pure" in 03 §4. The turn engine's are all of `backend/tests/activities/test_turns.py` (03 §3.7).
- **Conventions** (03 §3.7, §4):
  - Build an in-memory `ActivityRun(kind=…, content={"order": [str(a), str(b)]})` or `Match(user_low_id=a, user_high_id=b)`, with `a, b = uuid.uuid4(), uuid.uuid4()`, and an `answers` dict directly. No database, no client.
  - Assert refusals with `pytest.raises(AppError)` on `.status`, `.code` and `.fields`.
  - Randomness is injected (`rand=lambda n: 0`, `rand=lambda n: n - 1`). Nothing pure reads the clock: `now` is passed in.
  - Drop Four's pure tests use owners `"A"` / `"B"`; "A0 B1" means A drops in column 0, then B in column 1. In Tic-tac-toe, "X0 O3" means X plays cell 0, then O plays cell 3.
- **Run** (one file, then the slice): see §1.2's commands.

### 1.2 Backend integration tests (API, database, realtime)

- **Where.** The API half of each `test_<game>.py`, plus the shared files W2-01 owns ([01 §8](01-blueprint.md#8-file-ownership)).
- **Fixtures** (03 §4 "Conventions for all five"):
  - `auth` (the app harness, `tests/auth/conftest.py:98`) and `open_harness(db_engine, log_level="DEBUG")` (`tests/auth/conftest.py:83`) when a test reads the logs with `capsys`, as `tests/activities/test_run_list.py:45-77` and `tests/activities/test_sealed.py:59` do.
  - `matched_pair(auth)` (`tests/duos/conftest.py:49`; both students on an unlimited plan). Alice is `pair.a` and starts unless a test says otherwise.
  - `client_of(auth, pair.a)` (`tests/chat/conftest.py:20`), an `httpx.AsyncClient` signed in as that student.
  - Builders in `tests/activities/conftest.py`: `runs_url`, `start`, `send_answer`, `answered`, `run_of`, and W2-01's `move`, `word_pick`, `letter`, `sketch`, `word_guess` (03 §2.12).
  - Realtime from `tests/realtime/conftest.py`: `subscribed`, `ready` (a socket), `deliver(auth)` (runs the outbox).
  - Time: monkeypatch `service._now` (`service.py:374-376`). Randomness at start: `secrets` is `service`'s own module global, so a test can replace it (`test_cricket.py:33-45`).
  - The outbox: `select(OutboxEvent.payload).where(OutboxEvent.topic == "activity.changed")`, as `test_activities.py:502-522` does.
- **Every finish test asserts** (03 §4): the stored `outcome`; exactly one `DuoMoment` with this `run_id` and `kind == MomentKind.<KIND>`; the completed view's `moment` is not `None`; the outbox changes for the run are exactly `["started", "answered", …, "completed"]` (no `revealed`, no `ready`); and `games[kind]` from `GET /v1/duos/{id}`.
- **Order-sensitive tests start runs through the API**, never by direct insert in one transaction: direct inserts get equal `created_at` (03 §2.10).
- **Isolation.** One pytest session per database (00 §5; 07 R-40). The main checkout uses `campus_crush_test` and Redis 15. Each lane uses its own database and Redis index (03 §7.2).

**Commands, the main checkout** (Git Bash, from `C:/Users/abhay/Desktop/AI/Campus Crush/backend`):

```bash
.venv/Scripts/python.exe -m pytest tests/activities/test_turns.py -q                                    # one file
.venv/Scripts/python.exe -m pytest tests/activities tests/rooms tests/realtime tests/db/test_migrations.py -q   # the Gate 1 slice
.venv/Scripts/python.exe -m pytest -q                                                                 # the full suite: 15–30 min, prints nothing until the end; never interrupt it
```

**Commands, a lane** (Git Bash, from the lane's `backend/`; Tic-tac-toe shown, the others in 03 §7.2):

```bash
export TEST_DATABASE_URL=postgresql+asyncpg://campus_crush:campus_crush_local_only@localhost:5432/campus_crush_test_ttt
export TEST_REDIS_URL=redis://localhost:6379/6
PY="C:/Users/abhay/Desktop/AI/Campus Crush/backend/.venv/Scripts/python.exe"
"$PY" -m pytest tests/activities/test_ttt.py -q
"$PY" -m pytest tests/activities -q
```

Never `uv run` in a lane: a worktree has no `.venv` (03 §7.3).

**Pass output.** pytest's last line is `N passed` (plus the baseline's skips on the full suite: `1 skipped` at `1658067`) with no `failed` and no `error`.

### 1.3 Frontend unit tests (pure `lib/games/*` and state)

- **Where.** Next to the file under test: `frontend/src/lib/games/<game>.test.ts` beside `<game>.ts` (04 §1.2).
- **Conventions.**
  - Every word a screen shows is a function in `lib/games/<game>.ts`, tested with the table in 04 (§5.4, §6.4, §7.4, §8.4, §9.4). The partner is "Kavya".
  - **AD-11 (EXISTING rule).** No test asserts a locale-formatted date literal. Compute it: `formatShortDate(COMPLETED_AT).replace(/ /g, "\u00a0")`. `formatShortDate` uses the default locale ([07 R-37](07-risks-and-open-questions.md#24-tests-ci-and-environment)).
  - Write every no-break space as the escape `\u00a0`, never the character. `lib/sourceText.test.ts` fails on a literal one anywhere under `src/`.
- **Run** (from `frontend/`): `npx vitest run src/lib/games/ttt.test.ts`; the full suite is `npx vitest run`.

### 1.4 Frontend component tests (screens and hooks)

- **Where.** `frontend/src/components/duo/activities/<Game>.test.tsx` beside each screen; `components/duo/games/boards/SketchPad.test.tsx` beside the pad (04 §1.2).
- **The harness** (04 §4.11), copied from `StonePaperScissors.test.tsx:10-25`:
  - `vi.mock("./useRun", () => ({ useRun: () => ({ ...handle, answer, end, restart, refresh }) }))` with a mutable `handle`. `refresh` is added for every Wave 2 screen.
  - `@/state/useApp` mocked as `useApp: () => ({ setStarter, clock: NOW })`.
  - A hoisted `useReducedMotion` flag: `true` by default; `false` for SC5, SC6 and the Hold test.
  - Ink is counted by spying `Element.prototype.animate` (`Object.defineProperty`, cleaned up with `Reflect.deleteProperty`, as `components/motion/motion.test.tsx:50-61` does) and keeping only calls whose keyframes contain `strokeDashoffset` (R-29). If framer's opacity tweens reach the spy (07 U-1), the filter leaves them out. Never weaken the assertion.
  - `COMPLETED_AT = Date.parse("2026-11-21T18:00:00Z")`; `NOW = Date.parse("2026-11-21T20:00:00Z")`; "4 minutes ago" is `NOW - 240_000`.
  - Every stub line is computed: `` `${stubLine}\u00a0· ${formatShortDate(COMPLETED_AT).replace(/ /g, "\u00a0")}` ``.
- **Run** (from `frontend/`): `npx vitest run src/components/duo/activities/TicTacToe.test.tsx src/lib/games/ttt.test.ts`; then the full `npx vitest run`, `npx tsc -b`, `npm run lint`.

**Pass output.** Vitest prints `Test Files  N passed (N)` and `Tests  M passed (M)` with no `failed`. `npx tsc -b` and `npm run lint` print nothing and exit 0.

### 1.5 End-to-end tests

- **Where.** `frontend/e2e/*.spec.ts`. Wave 2 adds one test to `frontend/e2e/games.spec.ts` (W2-12, the only e2e file Wave 2 owns).
- **Conventions:**
  - Microsoft Edge (`channel: "msedge"`, `frontend/playwright.config.ts`).
  - One worker, specs in sequence.
  - Two students in two browsers, matched and on a paid plan, through `games.spec.ts`'s `matchedPair`.
  - Import `test` and `expect` from `./support/test`. That fixture fails a spec on any console error. A spec that provokes an HTTP error on purpose declares it with `browserErrors.allowStatus(<status>)`; one that cuts the network declares `browserErrors.allowNetworkFailures()` (`e2e/support/test.ts`). AD-12: a spec that exercises a retry declares `browserErrors.allowStatus(409)`.
  - Assert the words on the page with `shown(page, …)` (it skips the live region), and rows with `toHaveAccessibleDescription(/^Played once\b/)`, as `games.spec.ts` does.
  - Date regexes accept either day order (AD-11; `e2e/games.spec.ts:122-124`).
- **Stores.** API on port 8010, web on 5174 (override with `E2E_WEB_PORT`), database `campus_crush_e2e`, Redis 14, email in `backend/.e2e-mail` (`e2e/support/server.ts`). Playwright starts both servers itself (`reuseExistingServer: false`), so both ports must be free.
- **Run** (from `frontend/`, Docker up):
  - `npm run test:e2e -- games.spec.ts` (one spec);
  - `npm run test:e2e` (all, about 17 minutes).
  - If 5174 is taken (the product owner's own dev server), prefix the command with `E2E_WEB_PORT=5295` (06 §2.5).
- **Flaky rule** (00 §7). Under load `onboarding`, `photos` and `realtime` can time out. Rerun that spec alone, e.g. `npm run test:e2e -- realtime.spec.ts --timeout=150000`, before calling it a bug. Report both runs.
- **The camera failure on this machine** (00 §7). The specs that take a new student through sign-up and onboarding fail here because Edge's synthetic camera track ends mid-flow and the page then gets `NotFoundError`. It reproduces on `1658067`, before any of the baseline's later changes, so it is the machine, not a regression, and not Wave 2's concern. Record those specs with their error at each gate, check that every Duo, games, rooms and realtime spec passed, and leave the camera specs to CI. Any other failure is real.
- **Nothing touches `src` while e2e runs.** Playwright serves the app from Vite's dev server, so a saved file mid-run reloads the page under a spec. Finish the run, then edit.

### 1.6 Visual and motion QA, performance, security

- Visual and motion QA: §7, with [04 §11](04-frontend-guide.md#11-visual-qa-per-screen).
- Performance: §6.
- Security: §5.

### 1.7 Rules for every new test

1. Written first, run, and seen failing **for the right reason** before the code:
   - an unknown kind, a missing field or a missing module (W2-01);
   - `NotImplementedError` from a stub (the rules tasks);
   - a missing export or element (the screen tasks).

   Paste the failing line into the task report.
2. Named exactly as 03 / 04 / §2.1 name it. Where 04 gives values but no `it` title, the title is yours, stated in plain words. §2 marks these "(title: yours)".
3. No test asserts nothing. No `it.skip`, `test.skip`, `xfail` or `.only` is committed.
4. Values are 03's and 04's. Never loosen a value to make a test pass. If a value looks wrong, stop and report it (00 §6).
5. Boards and screens never type a timing, a colour or a game parameter. EXISTING guards catch the first two in boards:
   - `lib/motion.test.ts` "are named in lib/motion.ts, not typed into a game screen" scans every `.tsx` under `components/duo/games/`;
   - `lib/palette.test.ts` "has no literal colour in a drawing, so a token change reaches all of them" bans `hsl(<digit>` there.

---

## 2. Test inventory per task

**Marks.**
- **NEW**: written in Wave 2.
- **CHANGED**: an existing test updated, with its reason.
- **EXISTING-MUST-STAY-GREEN**: untouched, and red means Wave 2 broke something.

Paths are under `backend/` or `frontend/src/` unless written in full.

### 2.1 The screen checklist, SC1–SC15 (the definition)

Every screen task writes each test below **under this name**, with its screen's values (04 §5.6, §6.6, §7.6, §8.6, §9.6). A row is skipped only where §2 says N/A. This is the old plan's Screen checklist, corrected:
- SC5 and SC6 count only `strokeDashoffset` calls (R-29);
- SC10's radio groups use `moveRadio`, not `radioStep` (M8);
- SC13 uses Ruling 34's three actions and computes the day (AD-11).

| # | Test name | Asserts |
|---|---|---|
| SC1 | `opens on the error, with Try again, when the game couldn't start` | no run, no error → "Opening the game…" (`GameLoading`); no run + error → a `role="alert"` shows it; Try again calls `restart` |
| SC2 | `shows a failed send as plain centred text in every phase that sends` | per listed phase: the error is a `role="alert"` `<p>` with `text-center`, inside no `ring-*` / `border` box |
| SC3 | `shows a failed End game in every phase that offers it` | per listed phase: `end` resolves `null` with the error set → the alert shows and the screen stays; `end` resolving a run calls `onClose` (Ruling 16) |
| SC4 | `offers no End game on a finished run, and opens on the finish` | completed run: no "Game menu" (⋯) button; the finish heading shows |
| SC5 | `restores itself on reload: own state checked, nothing animated` | a run with moves / own state at first render: accessible names and `aria-pressed` / `aria-checked` as stored; reduce off; **no** `strokeDashoffset` `animate` call |
| SC6 | `animates only what arrives while you watch` | rerender with one new move or guess: exactly the `strokeDashoffset` calls the screen's values give (one per new mark) |
| SC7 | `sends one command for a double tap` | two quick activations of the send pill → `answer` once; boards also: three quick taps on one target → `answer` once |
| SC8 | `drops a stale pick when its turn has passed` | a pick, then a rerender where the turn moved on without this screen sending (another device, a lost response): no pick shown, send disabled, nothing sent |
| SC9 | `announces each move and the finish in a live region there from the start` | an `aria-live="polite"` node exists, empty, at first render; then holds the screen's move line; then the finish heading |
| SC10 | `moves with the arrow keys, acts with Enter or Space, one tab stop` | the screen's grid or group: arrows move focus, exactly one `tabIndex=0`; boards: Enter (or Space) on a target picks it, again on the picked target sends it (Ruling 27) |
| SC11 | `words the wait truthfully, with her real name` | partner "Kavya": the screen's exact lines for live, away after your move, away before her first, stepped away |
| SC12 | `shows the server's result, never its own` | a completed run whose marks suggest another result shows the server's winner |
| SC13 | `finishes on GameFinish` | heading and stub line exact, the day computed with `formatShortDate` and its spaces `\u00a0`; Rematch → `restart`; Talk about it → `onTalk`; Back to games → `onClose`; an ended run shows "This game was ended. It won't count.", no stub, and no "Your move." |
| SC14 | `never stretches a pen` | no element in the render has `preserveAspectRatio="none"` |
| SC15 | `sends with a second tap on the picked target, and moves the pick with a tap elsewhere` | boards only: tap A → A pressed; tap B → B pressed, A not; tap B → `answer("m<n>", {type: "move", at: B})` |

Two more tests every screen writes:
- **Ended as you moved** (FD-13, Review Focus 3): `lands on the ended finish when the game was ended as you moved`.
- **Hold** (FD-1 as amended by G-4; title: yours): fake timers, reduce off. The run goes completed and not ended → the board stays and the last mark (and line) inks; after `FINISH_HOLD_MS` (1000 ms) the finish heading shows. With reduce on, the finish shows at once. Rough Sketch has no hold.

Each screen's SC values are in §2.5, §2.7, §2.9, §2.11 and §2.13.

### 2.2 W2-01 Foundation, backend commit

Values: [03 §2.14](03-backend-guide.md#214-w2-01s-backend-tests), [§3.7](03-backend-guide.md#37-tests-testsactivitiestest_turnspy-pure-w2-01).

| File | Test | Proves | Key values | Mark |
|---|---|---|---|---|
| `tests/activities/test_kinds.py` | `test_wave2_kinds_round_trip` | FR-F1: a run and a moment of each new kind store and read back | `WAVE2_KINDS = ("tic_tac_toe", "dots_and_boxes", "drop_four", "petals", "rough_sketch")`; inserted directly as `test_new_kinds_round_trip` does; kind sets equal `set(WAVE2_KINDS)` | NEW |
| | `test_invitation_to_a_wave2_game_is_in_games_room` (parametrized over `WAVE2_KINDS`) | FR-F2 | room `games` → 201; room `music` → 422, `code == "invitation_invalid"`, `fields == {"activity": "wrong_room"}` | NEW |
| | `test_wave2_kinds_join_no_round_collection` | R-06: none goes READY or reveals per round | none of the five in `rules.SINGLE_ROUND`, `SEALED_ROUND_KINDS`, `CHOICE_KINDS`, `REVEAL_KINDS`, `WRITTEN_KINDS` | NEW |
| | `test_each_kind_check_in_the_database_allows_exactly_its_enum` (`:124`) | AD-4: the CHECKs equal the enums | red once §2.1's enums land; green once 0036 is right | EXISTING-MUST-STAY-GREEN |
| | `test_a_run_of_every_kind_can_be_stored` (`:144`) | AD-4: covers the five automatically | — | EXISTING-MUST-STAY-GREEN |
| | `test_the_database_refuses_a_kind_it_does_not_know` (`:83`), `test_new_kinds_round_trip` (`:31`), `test_invitation_to_new_game_is_in_games_room` (`:56`) | Wave 1 kinds and the unknown-kind refusal (`'carrom'`) unchanged | — | EXISTING-MUST-STAY-GREEN |
| `tests/activities/test_content.py` | `test_wave2_content_loads` | FR-F3 | `CONTENT.petals_wrong == 7`, `petals_offers == 3`, `sketch_guesses == 3`, `sketch_max_points == 600`, `sketch_max_bytes == 24576`, `sketch_max_coordinate == 1000`, `sketch_draw_seconds == 60` | NEW |
| | `test_private_words_are_well_formed` | FR-F3 | `len(PRIVATE.petals_words) == 60`; `len(PRIVATE.sketch_words) == 80`; `{w.hint for w in PRIVATE.petals_words} == set(PETALS_HINTS)`; `load_private(PRIVATE_PACKAGE) == PRIVATE` | NEW |
| | `test_a_malformed_private_file_is_refused` (10 cases) | FR-F3; the message names list and index, never the word | each edits a copy at `tmp_path / "private_content.json"`: `"PRO XY"`, `"proxy"`, `"AB"`, `"ABCDEFGHIJK"`, hint `"slang"` → `match="petals\.words\[0\]"`; `words[1] = words[0]` → `petals\.words\[1\]`; `"Cycle 2"`, `"A"`, `"A" * 25` → `roughSketch\.words\[0\]`; `words[0].upper().replace(" ", "")` as `words[1]` → `roughSketch\.words\[1\]`; each also asserts the refused word is **not** in the message | NEW |
| | `test_private_words_never_reach_the_app` | AD-3, private content | the shared package's `petals` and `roughSketch` have no `words` key; no file under `frontend/src` contains `private_content` | NEW |
| | `test_the_servers_package_is_the_apps_byte_for_byte` (`:21`), `test_the_package_is_well_formed`, `test_the_real_package_loads_as_it_is`, `test_no_opener_repeats_across_the_whole_package` (`:229`) | parity; R-07 | — | EXISTING-MUST-STAY-GREEN |
| `tests/activities/test_turns.py` (new file) | `test_order_and_keys` | the engine's ids | `order_of(run) == (a, b)`; `move_key(3) == "m3"` | NEW |
| | `test_moves_come_in_key_order_and_stop_at_a_gap` | `moves_of` | `(a,"m1")={"at":4,…}`, `(b,"m2")={"at":0,…}`, `(a,"m4")={"at":8,…}` → two moves `[Move(a, 4, …), Move(b, 0, …)]`; `T = "2026-11-21T18:00:00+00:00"` | NEW |
| | `test_clean_move_refuses_in_order` | FR-F4, 02 §2.3 order | with `(a,"m1")` stored: viewer `c` → 409 `not_your_part`; viewer `b` + `ChoiceAnswer` → 422 `{"answer": "wrong_type"}`; viewer `a`, `m2`, `mover=b` → 409 `not_your_part`; viewer `b`, `m3`, `mover=b` → 422 `{"roundKey": "unknown"}`; viewer `b`, `m2`, `problem=lambda at: "taken"` → 422 `{"at": "taken"}`; `problem=lambda at: None`, `at=4` → `{"at": 4, "madeAt": now.isoformat()}` with `now = datetime(2026, 11, 21, 18, 5, tzinfo=UTC)` | NEW |
| | `test_a_retried_move_is_compared_not_replayed` | FR-F4, R-14 | `(a,"m1")={"at":4,"madeAt":T}`, viewer `a`, `m1`, `mover=b`, `problem=lambda at: "taken"`: `at=4` → `{"at": 4, "madeAt": T}`; `at=0` → `{"at": 0, "madeAt": T}`; the same with `mover=None` | NEW |
| | `test_move_outs_are_from_the_viewers_side` | `move_outs` | viewer `b` → `[MoveOut(by="them", at=4, …), MoveOut(by="me", at=0, …)]` | NEW |
| `tests/activities/test_games_summary.py` | `test_last_result_names_a_winner_without_a_score` (parametrized) | FR-F5 | runs inserted directly (COMPLETED, `completed_at`, `content`, `outcome`), then `GET /v1/duos/{id}`. `tic_tac_toe` `{"winner": <alice>, "line": [0, 1, 2]}` → Alice `{"winner": "me", "summary": None, "score": None, "at": …}`, Bob `"them"`; `{"winner": None, "line": None}` → both `"draw"` | NEW |
| | `test_an_outcome_without_a_winner_has_no_result` | Ruling 26 | `rough_sketch` `{"guessed": True, "tries": 2}` → `played == 1`, `last.winner is None`, `summary is None`, `score is None`, `at` set | NEW |
| | `test_games_summary_counts_and_last_result_from_viewer_side` (`:44`), `test_a_game_without_a_result_has_a_date_only` (`:74`), `test_ended_run_not_counted_and_frees_slot` (`:91`), `test_end_idle_after_fourteen_days` (`:121`), `test_an_idle_end_is_nobodys` (`:142`) | Wave 1 results byte-identical (R-04); ended runs never count | — | EXISTING-MUST-STAY-GREEN |
| `tests/activities/test_run_list.py` | the helper `_broken` (`:33-42`) | B-2: `rules.view` takes `listed` | becomes `def view(run: ActivityRun, *rest: Any, **named: Any) -> RunOut` returning `real(run, *rest, **named)` | CHANGED (B-2, 03 §2.11) |
| | `test_a_run_whose_view_fails_is_left_out_of_the_list_and_logged_once` (`:45`), `test_a_left_out_run_keeps_the_page_boundary` (`:80`), `test_a_run_whose_view_fails_is_still_an_error_on_its_own` (`:115`) | AD-2 | pass unchanged after `_broken` changes | EXISTING-MUST-STAY-GREEN |
| | `test_an_unread_answer_is_a_placeholder_and_never_decrypted` | FR-F6, AD-5 (W2-01's half) | a `rough_sketch` run plus an `ActivityAnswer(round_key="sketch", client_command_id="unread-test-01", payload=b"not-a-ciphertext", …)`; `service._answers(…, unread=lambda row: row.round_key == "sketch")` → `{run.id: {(alice_id, "sketch"): {}}}` and no `activity_answer_unreadable` in the log; without `unread` → `{run.id: {}}` and that line once | NEW |
| `tests/realtime/test_activity_events.py` | `test_a_view_that_fails_for_one_member_skips_only_their_event` | FR-F6, PD-3 | `rules.view` raises `KeyError(SECRET)` for Bob only; Alice starts `our_questions`; `deliver(auth)` → Alice gets `activity:started` with `run.id == run["id"]`; `bob_live.silent("activity:started")`; exactly one `activity_run_view_failed` warning, with that run id and kind `our_questions`; `SECRET` nowhere in the log | NEW |
| | `test_a_written_answer_goes_from_started_to_revealed_live` (`:20`), `test_choice_rounds_reveal_live_and_the_game_completes` (`:60`), `test_a_game_ended_after_two_weeks_quiet_reaches_both` (`:84`) | Wave 1 events through the listed `view_for` | — | EXISTING-MUST-STAY-GREEN |
| `tests/rooms/test_invitations.py` | `test_each_activitys_room_is_the_apps` (`:27`) | FR-F2: the room map equals the app's | **red between W2-01's two commits (B-1), the only red test allowed**; green after the app commit | EXISTING-MUST-STAY-GREEN (at Gate 1) |
| | `test_an_activity_with_no_room_is_refused_cleanly` (`:34`) | B3 net | — | EXISTING-MUST-STAY-GREEN |
| `tests/realtime/test_presence_activity.py` | all four (`:14`, `:54`, `:64`, `:95`) | presence with an activity; unknown or roomless kinds refused | — | EXISTING-MUST-STAY-GREEN |
| `tests/db/test_migrations.py` | `test_migrations_match_models` (`:14`), `test_schema_round_trip` (`:19`) | 0036 up, down (head → base → head) | — | EXISTING-MUST-STAY-GREEN |

### 2.3 W2-01 Foundation, app commit

Values: [04 §2](04-frontend-guide.md#2-the-foundations-frontend-steps-w2-01).

| File | Test | Proves | Key values | Mark |
|---|---|---|---|---|
| `services/activities/HttpActivityService.test.ts` | "maps each wave 2 run" | FR-F7 | one DTO fixture per kind from 02 §5.7 → the domain object; `madeAt` as epoch ms (`Date.parse`); nulls kept; `hasDrawing` mapped; strokes `[{points: [[0,0,0],[500,500,400]]}, {points: [[10,990,900]]}]` as `[x, y, t]` tuples | NEW |
| | the unknown-kind fixture `"not_a_real_game"` (`:271`) | an unknown kind is skipped with one warning | — | EXISTING-MUST-STAY-GREEN |
| `lib/games/results.test.ts` | `scoredFinish` (title: yours) | AD-7 / FR-F9, Wave 1 words | `("dots_and_boxes", "me", {mine: 9, theirs: 7}, "Kavya")` → `{heading: "You take it.", stubTitle: "You won", stubLine: "Dots & Boxes · 9\u00a0to\u00a07"}`; `("tic_tac_toe", "them", null, "Kavya")` → `{"Kavya takes it.", "Kavya won", "Tic-tac-toe"}`; `("drop_four", "draw", null, "Kavya")` → `{"Nobody takes it.", "A draw", "Drop Four"}`; `("dots_and_boxes", "draw", {mine: 8, theirs: 8}, …).stubLine` → `"Dots & Boxes · 8\u00a0to\u00a08"`; `("stone_paper_scissors", "me", {mine: 3, theirs: 1}, …).stubLine` → `"Stone Paper Scissors · 3–1"` | NEW |
| | `lastResultLine` and `playedLine` tests | the Games row words | — | EXISTING-MUST-STAY-GREEN |
| `components/duo/activities/GameFinish.test.tsx` (new file) | four tests (titles: yours) | AD-7 | `COMPLETED_AT`. (1) A `Finish` → the h1, the stub title, the line `"Tic-tac-toe\u00a0· " + formatShortDate(COMPLETED_AT).replace(/ /g, "\u00a0")` (`findByText`, a render later) and "Kept in your Duo.". (2) `markFinishSeen` called with the run id. (3) `finish={null}` → "This game was ended. It won't count.", no stub, no "Kept in your Duo.", `markFinishSeen` not called. (4) Rematch → `onAgain`; Talk about it → `onTalk`; Back to games → `onDone` | NEW |
| `components/duo/activities/StonePaperScissors.test.tsx` | "is yours: You take it., the last pair, a gold stub, and no End game" (`:430`), "says a game that was ended won't count, and offers no End game" (`:483`), "is a finish, not an ended game, on a draw" (`:512`) | AD-7's call sites: words identical | — | EXISTING-MUST-STAY-GREEN |
| `components/duo/activities/NameGame.test.tsx` | "is yours: You take it., your total first on a gold stub, and no End game" (`:828`, `100\u00a0to\u00a080` at `:836`), "says a game that was ended won't count, and offers no End game" (`:868`) | the same | — | EXISTING-MUST-STAY-GREEN |
| `components/duo/activities/BookCricket.test.tsx` | "says a game that was ended won't count, and offers no End game" (`:660`), "lets the last ball land and be seen before the finish" (`:682`), "with reduced motion, goes straight to the finish once the last ball is in" (`:714`) | the call site; `LAST_BALL_HOLD_MS = FINISH_HOLD_MS` keeps cricket's hold (G-4) | — | EXISTING-MUST-STAY-GREEN |
| `components/duo/activities/SealedRoundsGame.test.tsx` | the whole file, including "a game that was ended" (`:419`) | `finish={null}` at `SealedRoundsGame.tsx:126` | — | EXISTING-MUST-STAY-GREEN |
| `pages/duo/DuoActivity.test.tsx` | "opening a game whose finish you didn't see (Ruling 31)" block (`:388`) | `GameFinish` keeps `runId` (R-09) | — | EXISTING-MUST-STAY-GREEN |
| | "opens an unseen finished Tic-tac-toe run on its screen, not the cover" | FR-F10, Ruling 31 | a completed, not-ended `tic_tac_toe` run nobody marked seen → "This game isn't open yet." and no Start button | NEW |
| `lib/games/turns.test.ts` (new file) | the `turnLine` table, "just now", a date at 8 days, `left` with `turn: "me"`; the `initialsOf` table (titles: yours) | FR-F12 | 04 §2.9's eight `turnLine` rows (e.g. me + away + her move 4 min ago → `{"Your move.", "Kavya played 4m ago. They'll see your move next time they're here."}`; them + live → `{"Kavya's move.", "Kavya is choosing…"}`); "Just now" → "played just now"; 8 days → "played on " + `formatShortDate(madeAt)`; FD-12: `left` + `turn: "me"` reads as away. `initialsOf`: `("Shashank","Kavya")` → `{S, K}`; `("Shashank","Sana")` → `{Sh, Sa}`; `("Shashank","Shanaya")` → `{You, S}`; `("Yash","Yashika")` → `{You, Y}`; `("Al","A")` → `{You, A}`; `("You","Kavya")` → `{Y, K}`; `("You","Yash")` → `{Yo, Ya}`; `("Alice Rao","Bob Kapoor")` → `{A, B}` | NEW |
| `components/duo/activities/useTurnMove.test.tsx` (new file) | seven behaviours (titles: yours) | FR-F12, Ruling 27, SC8's mechanism | `pick` / `tap` do nothing while `turn !== "me"`; two moves made: `tap(4)` picks 4 and resolves `false`, `tap(4)` again sends `("m3", {type: "move", at: 4})`; `tap(0)` after `tap(4)` moves the pick; three quick `tap(4)` send once; `play()` twice before the first resolves sends once; the pick clears when `moves.length` or `run.id` changes; `latest` is `null` on first render, then the new move. `useSteppedAway`: live `true` → `false` gives `true`; live again gives `false`; a new `runId` resets it | NEW |
| `components/duo/games/boards/rovingFocus.test.tsx` (new file) | `gridStep` vectors; the hook (titles: yours) | FD-8 | `gridStep(3, 9)`: `(0,"ArrowRight") === 1`, `(2,"ArrowRight") === null`, `(1,"ArrowDown") === 4`, `(7,"ArrowDown") === null`; `gridStep(9, 26)`: `(25,"ArrowRight") === null`, `(17,"ArrowDown") === null`; `gridStep(7, 7)`: `(3,"ArrowDown") === null`, `(6,"ArrowRight") === null`; one `tabIndex` 0; ArrowRight moves focus and the tab stop; Ctrl+ArrowRight does nothing; clicking target 4 makes it the tab stop; ArrowDown on the last row calls `preventDefault` and keeps focus | NEW |
| `lib/games/catalogue.test.ts` | "keeps the config's groups and only available games" (`:13`) | AD-8, FR-F13 | mock `@/config/activities` with `drop_four` unavailable and every other game available; the play group equals `GAME_GROUPS`' play list without `drop_four` | CHANGED (AD-8) |
| | `partnerMoved` / `gameState` for each of the five kinds (title: yours) | AD-14, PD-6, FR-F11 | 04 §2.5's six rows: `turn "me"` + acted + `startedBy "me"` → true, "Your turn"; `"me"` + not acted + `"them"` → true, "Your turn"; `"me"` + acted + `"them"` → true; `"me"` + not acted + `"me"` → false, "Your move"; `"them"` → false, "Kavya's turn"; `null` → false, the game's length | NEW |
| | the other `gameCatalogue` / `gameState` tests | Wave 1 rows | — | EXISTING-MUST-STAY-GREEN |
| `lib/duo.test.ts` | `yourMoves` for each of the five kinds (title: yours) | AD-14, FR-F11 | the same six rows: true → "Your turn in <Title>"; the not-acted, `startedBy "me"` row → "<Title> · in progress"; `"them"` / `null` → none | NEW |
| | "lists a turn game where the other person has moved" (`:70`) and the rest | Wave 1 | — | EXISTING-MUST-STAY-GREEN |
| `lib/duoRecommendations.test.ts` | "still offers something once everything is played" (`:94`) | AD-8, FR-F13 | marks `GAME_GROUPS.flatMap((group) => group.kinds)` played | CHANGED (AD-8) |
| | "skips turn-only games when the partner is here" (`:71`) | R-10: the five sit after `book_cricket` | — | EXISTING-MUST-STAY-GREEN |
| `state/duo/activities.test.ts` | "keeps a loaded drawing when a copy without it arrives" (the old plan's title) | AD-6, FR-F8 | strokes `S`: held V3 with `S` + incoming V3 `strokes: null, hasDrawing: true` → `S` kept; held V3 `S` + incoming V4 `strokes: null` with a new guess → `S` **and** the guess; held V3 `strokes: null` + incoming V3 with `S` → `S` taken; held V3 `S` + incoming V4 `S` → `S`; incoming V2 when V3 held → ignored | NEW |
| | "keeps the newest version of a run and ignores an older copy" (`:83`), "changes nothing for a second copy of the same version (the live event and the answer's response)" (`:196`) | the rest of `withServerRun` unchanged | — | EXISTING-MUST-STAY-GREEN |
| `components/duo/activities/useRun.test.tsx` | "clears its own failure when it next succeeds" | PD-4, R-33 | `refreshActivity` rejects → `error` is that failure's words; it resolves → `error` is `null` | NEW |
| | "useRun refresh" block (`:325-385`), "fetches that run when the server says it was sealed already (a retry whose first try got through)" (`:445`), "useRun after a lost answer" block (`:165`) | AD-9 (EXISTING); a failed answer's error never cleared by `refresh` | — | EXISTING-MUST-STAY-GREEN |
| `lib/palette.test.ts` | three named rows (04 §2.13) | AD-13, G-3 | "ink initials on a rani disc: your Drop Four discs" `ink` on `primary` 5.10 ≥ 4.5; "paper initials on an ink disc: their Drop Four discs" `paper` on `ink` 16.85 ≥ 4.5; "rani's pen on the Duo's board: the ring round a Petals offer, a fallen petal" `primary` on `duoBoard` 4.91 ≥ 3 | NEW |
| | "keeps rani off muted paper: its pen there is under 3:1" (`:184`), "gives bg-paper the same tokens as on-paper" (`:195`), "rani's pen on paper" (`:176`), "has no literal colour in a drawing, so a token change reaches all of them" (`:75`) | AD-13 | — | EXISTING-MUST-STAY-GREEN |
| `components/duo/games/marks/marks.test.tsx` | "has a mark for every activity kind" (`:19`) | the five marks: one 64-unit svg, `role="img"`, both pens, `useId` ids | — | EXISTING-MUST-STAY-GREEN |
| `lib/motion.test.ts`, `lib/sourceText.test.ts` | "are named in lib/motion.ts, not typed into a game screen"; "writes every no-break space as \u00a0, never the invisible character" | no typed timings in boards; no literal NBSP | — | EXISTING-MUST-STAY-GREEN |
| `state/AppProvider.games.test.tsx`, `components/duo/games/GamesIndex.test.tsx` | "ignores a live run of a kind this build doesn't know" (`:263`); the whole `GamesIndex` file | unknown kinds; the Games screen | — | EXISTING-MUST-STAY-GREEN |
| (check) | `git grep -n "useRun" -- frontend/src/components/duo/activities/{TicTacToe,DotsAndBoxes,DropFour,Petals,RoughSketch}.tsx` | stubs never start a run (R-11) | prints nothing (exit 1) | — |

### 2.4 W2-02 Tic-tac-toe rules

File `tests/activities/test_ttt.py` (NEW). Values: [03 §4.1](03-backend-guide.md#41-tic-tac-toe-w2-02).

| Test | Proves | Key values |
|---|---|---|
| `test_ttt_replay_finds_the_first_line` (pure) | FR-T3 | `replay((a,b), [0,3,1,4,2])` → `line == (0,1,2)`, `winner == a`, finished, `mover is None`; `[0,1,2,4,3,5,7,6,8]` → `line is None`, `winner is None`, finished; `[4]` → `mover == b`, not finished |
| `test_ttt_a_move_making_two_lines_reports_the_first` (pure) | `LINES` order | `[0,1,3,2,5,6,8,7,4]` → `line == (3,4,5)` (not `(0,4,8)`), `winner == a` |
| `test_ttt_new_content_swaps_x` (pure) | FR-T1, AD-1 | `earlier=[]`, viewer `b` → `{"order": [str(b), str(a)]}`; `earlier=[{"order": [a,b]}]` → `{"order": [b,a]}` for viewer `a` and `b`; two earlier runs `[a,b]`, `[b,a]` → `{"order": [a,b]}` |
| `test_ttt_starter_is_x_and_turns_alternate` | Ruling 25, `madeAt` | `service._now` = `datetime(2026,11,21,18,0,tzinfo=UTC)`; Alice `mark "x"`, `turn "me"`, `inProgress`, `board == [None]*9`; Bob `"o"`, `"them"`, `waitingForPartner`; after Alice `m1` at 4, Bob `board[4] == "them"`, `turn "me"`, `moves == [{"by": "them", "at": 4, "madeAt": "2026-11-21T18:00:00Z"}]` |
| `test_ttt_refusals` | FR-T2, R-16, R-17, R-18 | Bob `m1`@0 → 409 `not_your_part`; Alice `m1`@4 → 201; Alice `m2`@0 → 409 `not_your_part`; Bob `m2`@4 → 422 `{"at": "taken"}`; Bob `m2`@9 → 422 `{"at": "out_of_range"}`; Bob `m2`@40 → 422 `validation_failed`; Bob `m3`@0 → 422 `{"roundKey": "unknown"}`; Bob `m2` choice → 422 `{"answer": "wrong_type"}`; Alice `m1`@0 new id → 409 `already_answered`; Bob's `board[0] is None`, `len(moves) == 1` |
| `test_ttt_retry_same_command_returns_run` | idempotency | `"cmd-ttt-0001"` twice → 201 then 200, the same `version`, one answer row |
| `test_ttt_reused_command_id_for_another_cell_is_refused` | R-14 | `"reuse-id-0001"`: `m1`@4 → 201; `m1`@0 → 422 `client_command_id_reused`; `m3`@0 → 422 `client_command_id_reused`; Bob's `board[0] is None` |
| `test_ttt_two_devices_sending_one_move_land_once` | the row lock | two Alice clients, `m1`@4 and `m1`@0 under `asyncio.gather` → sorted `[201, 409]`, the 409 `already_answered`; one row; one mark |
| `test_ttt_three_in_a_line_wins` | FR-T3, FR-T4, a finish | X0 O3 X1 O4 X2 → Alice `completed`, `winner "me"`, `line [0,1,2]`, `turn None`; Bob `"them"`; outcome `{"winner": <alice>, "line": [0,1,2]}`; one moment; outbox `["started", "answered"×5, "completed"]`; Alice `games["tic_tac_toe"] == {"played": 1, "last": {"winner": "me", "summary": None, "score": None, "at": …}}` |
| `test_ttt_full_board_without_a_line_is_a_draw` | draw | X0 O1 X2 O4 X3 O5 X7 O6 X8 → both `"draw"`, `line None`; outcome `{"winner": None, "line": None}`; Alice `last.winner == "draw"` |
| `test_ttt_win_on_the_ninth_move_is_a_win_not_a_draw` | Review Focus 2 | X0 O1 X2 O4 X5 O3 X7 O6 X8 → Alice `"me"`, `line [2,5,8]` |
| `test_ttt_move_after_the_end_or_an_end_game_is_refused` | Review Focus 3 | after X0 O3 X1 O4 X2, Bob `m6`@5 → 409 `run_closed`; game 2 ended at once by Alice; Bob `m1`@0 → 409 `run_closed` |
| `test_ttt_retry_of_the_winning_move_after_the_end_is_a_retry` | R-15 | `m5`@2 with `"win-cmd-0001"` → 201 `completed`; resent → 200, same `version` |
| `test_ttt_an_ended_run_has_no_turn` | FR-T5 | Alice `m1`@4, Alice ends → both `completed`, `ended True`, `turn None`, `winner None`, `line None`, `board[4]` drawn; no moment; no `games["tic_tac_toe"]` |
| `test_ttt_rematch_swaps_x_whoever_starts_it` | FR-T1 | game 1 Alice X wins; Alice starts game 2 → Alice `"o"`, `turn "them"`, Bob `"x"`, `turn "me"`; Bob wins as X (Bob 0, Alice 3, Bob 1, Alice 4, Bob 2); Bob starts game 3 → Bob `"o"`, `turn "them"`, Alice `"x"` |
| `test_ttt_an_ended_game_still_swaps_x` | AD-1, FR-T7 | Alice starts (X), `m1`@4, Bob ends; Alice starts again → Alice `"o"`, Bob `"x"`, Bob `turn "me"` |
| `test_ttt_moves_are_heard_live` | realtime | Bob's `activity:answered` has exactly `{"type", "duoId", "runId", "kind", "roundKey", "by", "at"}`, `roundKey "m1"`, `by "them"`, `kind "tic_tac_toe"`; after a win Bob's `activity:completed` `run.winner == "them"`, `run.turn is None` |

All NEW. EXISTING-MUST-STAY-GREEN: the rest of `tests/activities` (the lane's slice).

### 2.5 W2-03 Tic-tac-toe screen

`lib/games/ttt.test.ts` (NEW): 04 §5.4's table:
- `TTT_PLACES`, nine places;
- `cellName(4, null, "x", "Kavya")` → "Row 2, column 2, empty"; `(0, "me", "x", …)` → "Row 1, column 1, your X"; `(2, "them", "x", "Kavya")` → "Row 1, column 3, Kavya's O";
- `tttMoveLine` → "Kavya took the middle." / "You took the top left corner.";
- `markLine("x")` → "You're X", `"o"` → "You're O";
- `tttMoment` → "You took it, three in a line" / "Kavya took it, three in a line" / "A draw, every square taken" (detail "You played X"), or the placeholder for winner null.

`components/duo/activities/TicTacToe.test.tsx` (NEW), values from [04 §5.6](04-frontend-guide.md#56-tests):

| SC | Key values |
|---|---|
| SC1 | "Opening the game…"; error "Couldn't connect." as `role="alert"`; Try again → `restart` |
| SC2 | phase "your move": cell 4, Play here, `answer` → `null` with `error` |
| SC3 | phases "your move", "their move" |
| SC4 | completed run: no "Game menu"; the finish heading |
| SC5 | moves `[me 0, them 4]`, `mark "x"` → cell 1 "Row 1, column 1, your X", cell 5 "Row 2, column 2, Kavya's O"; none pressed; no `strokeDashoffset` call |
| SC6 | one more move (them at 8) → exactly one `strokeDashoffset` call |
| SC7 | after picking 4: two quick Play here → `answer` once; three quick taps on cell 4 → once |
| SC8 | two moves, pick cell 0; rerender with three moves (yours at 8, another device) → nothing pressed, Play here disabled, no `answer` |
| SC9 | empty at first render; "Kavya took the middle."; finish `winner: "them"` → "Kavya takes it." |
| SC10 | cell 0, ArrowRight → 1, ArrowDown → 4, one `tabIndex=0`; Enter → cell 4 `aria-pressed="true"`; Enter again → `answer("m3", {type: "move", at: 4})` |
| SC11 | 04 §2.9's `turnLine` rows, rendered |
| SC12 | your marks on 0, 1, 2; server `winner "them"`, `line [3,4,5]` → "Kavya takes it." |
| SC13 | win → "You take it.", "You won", `"Tic-tac-toe\u00a0· " + day`; draw → "Nobody takes it.", "A draw"; Rematch → `restart`; Talk about it → `onTalk` (`setStarter` not called); Back to games → `onClose`; ended → the ended line, no stub, no "Your move." |
| SC14 | no `preserveAspectRatio="none"` |
| SC15 | tap 4 → pressed; tap 0 → 0 pressed, 4 not; tap 0 → `answer("m3", {type: "move", at: 0})` |
| Ended as you moved | Play here → `null`, "This activity has finished."; run arrives `completed`, `ended: true`, `winner: null`, `turn: null` → the ended line; no cell pressed, no Play here, no ⋯, no "Your move." |
| Hold (title: yours) | win seen live: the board stays and the line inks; after `FINISH_HOLD_MS` the heading; reduce on → at once |
| Aside (title: yours) | `mark "o"` → "You're O" in the header |

### 2.6 W2-04 Dots & Boxes rules

File `tests/activities/test_dots.py` (NEW). Values: [03 §4.2](03-backend-guide.md#42-dots--boxes-w2-04).

| Test | Proves | Key values |
|---|---|---|
| `test_dots_ids` (pure) | FR-D1 | `box_lines(0) == (0,4,20,21)`; `box_lines(15) == (15,19,38,39)`; `boxes_of(0) == (0,)`; `boxes_of(4) == (0,4)`; `boxes_of(21) == (0,1)`; `boxes_of(24) == (3,)`; `boxes_of(39) == (15,)` |
| `test_dots_every_line_in_order_ends_level` (pure) | Review Focus 1, FR-D3 | `replay((a,b), range(40))` → `b` owns 0–3 and 8–11, `a` owns 4–7 and 12–15; finished; `mover None`; `closed[-1] == [15]` |
| `test_dots_closing_a_box_goes_again` | FR-D2 | Alice 0, Bob 20, Alice 4, Bob 21 → Bob `boxes[0] "me"`, `turn "me"`, `score {"mine":1,"theirs":0}`, `moves[-1]["closed"] == [0]`, `moves[0]["closed"] == []`; Alice `m5` → 409 `not_your_part` |
| `test_dots_one_line_closing_two_boxes_counts_both` | Review Focus 1 | Alice 0, Bob 4, Alice 20, Bob 1, Alice 5, Bob 22, Alice 21 → Alice `boxes[0] == boxes[1] == "me"`, `score {"mine":2,"theirs":0}`, `moves[-1]["closed"] == [0,1]`, `turn "me"` |
| `test_dots_refusals` | FR-D5 | after Alice 0: Bob `m2`@0 → 422 `{"at": "taken"}`; Alice `m2`@1 → 409 `not_your_part`; Bob `m3`@1 → 422 `{"roundKey": "unknown"}`; Bob `m2`@40 → 422 `validation_failed`; `"reuse-id-0001"` Bob `m2`@1 → 201, then `m2`@2 → 422 `client_command_id_reused` |
| `test_dots_full_game_completes_level` | FR-D3, FR-D4, OQ-1 default A | lines 0…39, senders `ABABABABABABABABABABABBBBBAAAAABBBBBAAAA`; 40th: `completed`, `turn None`; both `"draw"`, `score {"mine":8,"theirs":8}`; outcome `{"winner": None, "score": {<alice>: 8, <bob>: 8}}`; one moment; outbox `["started", "answered"×40, "completed"]`; Alice `last == {"winner": "draw", "summary": "8 to 8", "score": {"mine": 8, "theirs": 8}, "at": …}` |
| `test_dots_retry_of_the_last_line_after_the_end_is_a_retry` | R-15 | the 40th line with `"last-line-0001"`; resent → 200, same `version` |
| `test_dots_an_ended_run_has_no_turn` | ended view | Alice 0, Bob 20, Alice 4, Bob 21, Alice ends → `turn None`, `winner None`; Bob `score {"mine":1,"theirs":0}`; `boxes[0]` still Bob's |

All NEW.

### 2.7 W2-05 Dots & Boxes screen

`lib/games/dots.test.ts` (NEW): 04 §6.4's table:
- `lineDots(4)` → `[6, 7]`; `lineDots(20)` → `[1, 6]`;
- `linePath(0)` → `"M42 42H96"`; `linePath(20)` → `"M42 42V96"`;
- `lineName`;
- `lineTarget(0)` → `"42,42 69,15 96,42 69,69"`; `lineTarget(20)` → `"42,42 69,69 42,96 15,69"`;
- `dotsStep`: `(0,"ArrowRight")` → 1; `(3,"ArrowRight")` → null; `(0,"ArrowDown")` → 20; `(20,"ArrowRight")` → 21; `(24,"ArrowDown")` → 7; `(4,"ArrowUp")` → 20; `(20,"ArrowUp")` → 0; `(19,"ArrowDown")` → null;
- `dotsMoveLine`, `dotsTurnLine` and `dotsMoment` as tabled in 04.

`components/duo/activities/DotsAndBoxes.test.tsx` (NEW), values from [04 §6.6](04-frontend-guide.md#66-tests):

| SC / test | Key values |
|---|---|
| SC1, SC4, SC14 | as §2.5 |
| SC2 | "your move", including an extra turn |
| SC3 | "your move", "their move" |
| SC5 | drawn lines' names ("…, yours", "…, Kavya's") and box initials restored; no `strokeDashoffset` call |
| SC6 | one new line closing a box → exactly one `strokeDashoffset` call |
| SC7 | the pill, and a triple tap on line 4 → `answer` once |
| SC8 | pick line 4; rerender where your extra turn was played from another device → none pressed, "Draw this line" disabled |
| SC9 | "Kavya closed a box and goes again.", then "You take it." |
| SC10 | lines via `dotsStep`; Enter picks, Enter again sends; Space `defaultPrevented` |
| SC11 | 04 §2.9's lines plus `dotsTurnLine`'s |
| SC12 | boxes drawn yours, server `winner "them"` → "Kavya takes it." |
| SC13 | "You take it." / "You won" / `"Dots & Boxes · 9\u00a0to\u00a07\u00a0· " + day` |
| SC15 | lines 4 then 20 |
| Ended as you moved; Hold | as §2.5 |
| "gives every line a padded target" | each of the 40 diamonds spans 54 units along and across its line (≥ 51 px at 288 px); every box's four quarter points fall in exactly one diamond |
| "draws the pick dashed at full opacity" | the pick path has `stroke-dasharray="6 8"` and no `opacity` below 1 (R-25) |

### 2.8 W2-06 Drop Four rules

File `tests/activities/test_drop_four.py` (NEW). Values: [03 §4.3](03-backend-guide.md#43-drop-four-w2-06).

| Test | Proves | Key values |
|---|---|---|
| `test_drop_four_lines_in_every_direction` (pure) | FR-4-2 | across A0 B0 A1 B1 A2 B2 A3 → `[(0,0),(1,0),(2,0),(3,0)]`; down A2 B0 A2 B0 A2 B1 A2 → `[(2,0),(2,1),(2,2),(2,3)]`; ↗ A0 B1 A1 B2 A3 B2 A2 B3 A6 B3 A3 → `[(0,0),(1,1),(2,2),(3,3)]`; ↘ A6 B5 A5 B4 A3 B4 A4 B3 A0 B3 A3 → `[(3,3),(4,2),(5,1),(6,0)]` |
| `test_drop_four_full_board_without_four_is_a_draw` (pure) | draw | `[0,2,1,3,4,6,5] * 6`, owners alternating from A → `settle(columns, 5) == (None, True)`; `replay` → finished, `winner None`, `line None`, `mover None` |
| `test_drop_four_full_board_with_four_through_the_last_disc_is_a_win` (pure) | Review Focus 2 | row 5 columns 4 and 5 set to A → `settle(columns, 4) == ([(2,5),(3,5),(4,5),(5,5),(6,5)], True)` |
| `test_drop_four_disc_falls_to_the_lowest_free_row` | gravity | Alice 3, Bob 3 → Alice `columns[3] == ["me","them"]`, Bob `["them","me"]`; others `[]` |
| `test_drop_four_refusals` | FR-4-1 | A0 B0 A0 B0 A0 B0 → Alice `m7`@0 → 422 `{"at": "full"}`; `m7`@7 → 422 `{"at": "out_of_range"}`; Bob `m7`@1 → 409 `not_your_part`; Alice `m8`@1 → 422 `{"roundKey": "unknown"}`; `"reuse-id-0001"` `m7`@1 → 201, then `m7`@2 → 422 `client_command_id_reused` |
| `test_drop_four_four_across_wins` | FR-4-3 | A0 B0 A1 B1 A2 B2 A3 → Alice `"me"`, `line [{"column":0,"row":0},…,{"column":3,"row":0}]`, `turn None`; Bob `"them"`; outcome `{"winner": <alice>, "line": [[0,0],[1,0],[2,0],[3,0]]}`; one moment; outbox `["started","answered"×7,"completed"]`; Alice `last.winner "me"`, `score None`, `summary None` |
| `test_drop_four_full_board_is_a_draw` | draw through the API | the 42 moves alternating → both `"draw"`, `line None`, `turn None`; outcome `{"winner": None, "line": None}`; `last.winner "draw"` |
| `test_drop_four_retry_of_the_winning_disc_after_the_end_is_a_retry` | R-15 | A3 with `"win-disc-0001"`; resent → 200, same `version` |
| `test_drop_four_an_ended_run_has_no_turn` | ended view | Alice 3, Alice ends → `turn None`, `winner None`, `line None`; Alice `columns[3] == ["me"]` |

All NEW.

### 2.9 W2-07 Drop Four screen

`lib/games/dropFour.test.ts` (NEW): 04 §7.4:
- `columnName(3,3)` → "Column 4, 3 free"; `(0,6)` → "Column 1, full";
- `dropMoveLine` → "Kavya dropped into column 4." / "You dropped into column 1.";
- `dropFourMoment`: them, 11 moves → `{"Kavya took it, four in a line", "11 discs"}`; me → "You took it, four in a line"; draw → `{"A draw, the board full", "42 discs"}`; the placeholder for winner null.

`components/duo/activities/DropFour.test.tsx` (NEW), values from [04 §7.6](04-frontend-guide.md#76-tests):

| SC / test | Key values |
|---|---|
| SC1–SC4, SC14 | as §2.5 |
| SC5 | column names and disc initials restored; no `strokeDashoffset` call |
| SC6 | one new disc → exactly one `strokeDashoffset` call |
| SC7 | the pill, and a triple tap on column 3 → `answer` once |
| SC8 | pick column 3; rerender with your move from another device → nothing picked, "Drop it" disabled |
| SC9 | "Kavya dropped into column 4.", then "Kavya takes it." |
| SC10 | `gridStep(7, 7)`; Space picks, Space again sends |
| SC11 | 04 §2.9's lines |
| SC12 | four of yours across, server `winner "them"` → "Kavya takes it." |
| SC13 | "You take it." / "You won" / `"Drop Four\u00a0· " + day`; draw → "Nobody takes it." |
| SC15 | columns 3 then 5 |
| Ended as you moved; Hold | as §2.5 |
| "puts an initial on every disc" | each disc's text is its owner's initial from `initialsOf("Shashank", "Kavya")` |

### 2.10 W2-08 Petals rules

File `tests/activities/test_petals.py` (NEW). Values: [03 §4.4](03-backend-guide.md#44-petals-w2-08).

| Test | Proves | Key values |
|---|---|---|
| `test_petals_state` (pure) | FR-P3 | `state_of("PROXY", [])` → `pattern [None]*5`, `wrong 0`; `["O","E"]` → `[None,None,"O",None,None]`, `wrong 1`; `["P","R","O","X","Y"]` → found, finished, `wrong 0`; `("BUNK", ["A","C","D","E","F","G","H"])` → `wrong 7`, finished, not found; `("FACHCHA", ["A","C","H","F"])` → found, `pattern == list("FACHCHA")` |
| `test_petals_offers_prefer_words_the_duo_has_not_been_offered` (pure) | FR-P1, AD-1, PD-1 | `earlier` = offers of `words[3:30]` and `words[30:]` (as `{word, hint}`); for `rand` `lambda n: 0` and `lambda n: n - 1` → offer words `== {w.word for w in words[:3]}`, each with its hint, `setter == str(viewer)`, `guesser == str(other)`; all words in `earlier` → three distinct words from the list |
| `test_petals_offers_three_words_to_the_setter_only` | AD-3 | Alice: three distinct `{word, hint}` from `PRIVATE.petals_words`, `turn "me"`, `word None`, `pattern None`; the same three on a second `GET` and after Bob's start resumes (200); Bob: `offers`, `word`, `hint`, `pattern` `None`, `turn "them"`, `waitingForPartner` |
| `test_petals_word_never_reaches_the_guesser_before_the_end` | Review Focus 4 | Alice `word_pick(1)` → Alice `word == offers[1]["word"]`, `offers None`, `hint == offers[1]["hint"]`; Bob's response text has none of the three offers quoted (`'"' + w + '"'`); Bob `hint` set, `pattern == [None]*len(word)`; Bob guesses `sorted(set(word))` → Bob's last view `word == offers[1]["word"]`, text still has neither unpicked offer quoted |
| `test_petals_refusals` | FR-P2 | before the pick: Bob `g1` `letter("A")` → 425 `not_ready`; Bob `word_pick(0)` → 409 `not_your_part`; Alice `g1` → 409 `not_your_part`; Alice `word_pick(3)` → 422 `validation_failed`. After: Bob `g1` `L1` `"reuse-id-0001"` → 201; `g1` `L2` same id → 422 `client_command_id_reused`; `g1` `L2` new id → 409 `already_answered`; `g2` `L1` → 422 `{"letter": "repeated"}`; `g3` `L2` → 422 `{"roundKey": "unknown"}`; Alice `word_pick(0)` new id → 409 `already_answered`; Bob `g2` `letter("a")` → 422 `validation_failed`; Bob `g2` `{"type":"move","at":0}` → 422 `{"answer": "wrong_type"}` |
| `test_petals_seven_wrong_letters_end_it_for_the_setter` | FR-P3, FR-P5 | seven letters not in the word → Bob `completed`, `winner "them"`, `wrong 7`, `word` shown, `turn None`; Alice `"me"`; outcome `{"winner": <alice>, "found": False, "wrong": 7}`; one moment; outbox `["started","answered"×8,"completed"]`; Bob `g8` → 409 `run_closed` |
| `test_petals_every_letter_found_wins_for_the_guesser` | FR-P3 | `sorted(set(word))` → Bob `"me"`, every guess `hit`, `pattern == list(word)`, `wrong 0`; outcome `{"winner": <bob>, "found": True, "wrong": 0}`; Bob `last == {"winner": "me", "summary": None, "score": None, "at": …}` |
| `test_petals_retry_of_the_last_letter_after_the_end_is_a_retry` | R-15 | `"last-letter-0001"`; resent → 200, same `version` |
| `test_petals_an_ended_run_shows_the_word_and_no_turn` | FR-P4 | after the pick, Bob ends → Bob `turn None`, `winner None`, `word == offers[1]["word"]`; unpicked offers absent from Bob's text |
| `test_petals_ended_before_the_pick_shows_no_word` | FR-P4 | Bob ends before the pick → Bob `word`, `hint`, `pattern`, `offers` `None`; Alice `offers None`, `word None` |
| `test_petals_an_ended_runs_offers_are_not_offered_again` | AD-1, R-21 | run 1's offers `O1`; Bob ends; Alice starts → `O2` with `{o["word"] for o in O1}.isdisjoint({o["word"] for o in O2})` |
| `test_petals_words_reach_only_whom_they_should` | AD-3, R-19 | the secrecy scan, §5.1 |

All NEW.

### 2.11 W2-09 Petals screen

`lib/games/petals.test.ts` (NEW): 04 §8.4's table:
- `petalsLeftLine` 0–7 (e.g. 2 → "Two petals gone, five left");
- `hintLine`, `offerLine`, `offersLabel`;
- `pickHeading` / `PICK_DETAIL` / `giveLabel`, `wordGivenLine`;
- `keyName`, `petalsGuessLine`, `petalsWaitLine`, `daisyName`;
- `blanksName(["P","R",null,"X",null])` → "P R blank X blank";
- `petalsFinish`: found, guesser → `{"You found it.", "You won", "Petals · 3\u00a0left"}`; found, setter → `{"Kavya found it.", "Kavya won", "Petals · 3\u00a0left"}`; gone, guesser → `{"The petals ran out.", "Kavya won", "Petals"}`; gone, setter → `{"Your word held.", "You won", "Petals"}`; ended → `null`;
- `petalsMoment`.

`components/duo/activities/Petals.test.tsx` (NEW; **SC15 N/A**: letters send on tap), values from [04 §8.6](04-frontend-guide.md#86-tests):

| SC / test | Key values |
|---|---|
| SC1, SC4, SC14 | as §2.5 |
| SC2 | "picking a word" (Give Kavya this word), "guessing" (a key) |
| SC3 | "picking a word", "watching (setter)", "waiting for the word", "guessing" |
| SC5 | setter after the pick: the word, no offers; guesser keys read `keyName`; the daisy shows `7 − wrong` petals on the flower; no `strokeDashoffset` call, no `data-falling` |
| SC6 | a new miss while watching → exactly one `strokeDashoffset` call (that key's strike) and exactly one petal with `data-falling` |
| SC7 | two letters tapped before the first resolves → one `answer`; a double tap on "Give Kavya this word" → one |
| SC8 | offer 1 checked; the run arrives with the word given from another device → no offers, nothing sent |
| SC9 | guesser: "No E. Six petals left.", then the finish heading; setter: "Kavya tried A. It's in your word." |
| SC10 | offers via `moveRadio`; letters via `gridStep(9, 26)`, Enter guesses; typing "E" focuses E and calls no `answer` |
| SC11 | setter: live "Kavya is guessing…"; away, no guesses "Kavya hasn't guessed yet. They play whenever they're next here."; away after guesses "Kavya guesses whenever they're next here."; guesser before the word: live "Kavya is picking your word…", away "Kavya hasn't picked your word yet."; stepped away "Kavya stepped away." / "The game is saved." |
| SC12 | completed, full `pattern`, server `winner` = the setter (you) → "Your word held." |
| SC13 | `petalsFinish` values, with `"\u00a0· " + day`; ended → the ended line |
| Ended as you moved | a key → `null`, "This activity has finished."; the run arrives ended → the ended finish, no keys |
| Hold | as §2.5, after the seventh miss |

### 2.12 W2-10 Rough Sketch rules

File `tests/activities/test_sketch.py` (NEW). Values: [03 §4.5](03-backend-guide.md#45-rough-sketch-w2-10).

| Test | Proves | Key values |
|---|---|---|
| `test_sketch_limits_come_from_content` (pure) | content, not magic numbers | `SketchLimits.from_content(CONTENT) == SketchLimits(600, 1000, 60000, 24576)` |
| `test_sketch_bytes_limit` (pure) | the 24 KB guard (AD-15) | `check_strokes([[[1,1,1]] * 10], SketchLimits(600, 1000, 60000, 50))` → `answer_invalid` `{"strokes": "too_large"}` (83 bytes) |
| `test_sketch_checks_run_in_order` (pure) | refusal order | 601 points that also have `x = 1001` → `too_many_points`; one point `[1001, 5, -1]` → `out_of_bounds` |
| `test_sketch_guess_matching` (pure) | FR-S3 | true: `("samosas","Samosa")`, `(" SAMOSA! ","Samosa")`, `("water-bottle","Water bottle")`, `("libraries","Library")`, `("benches","Bench")`, `("glass","Glasses")`, `("Café","Cafe")`; false: `("samos","Samosa")`, `("chai","Samosa")`, `("","Samosa")` |
| `test_sketch_words_do_not_repeat_in_a_duo` (pure) | FR-S1, AD-1 | `earlier = [{"word": w} for w in PRIVATE.sketch_words[1:]]` → `word == PRIVATE.sketch_words[0]` for both `rand`s; all in `earlier` → a word in the list |
| `test_sketch_word_is_the_drawers_alone` | AD-3 | Alice `word in PRIVATE.sketch_words`, `turn "me"`, `has_drawing False`; same word on `GET` and after Bob's start resumes; Bob `word None`, `strokes None`, `hasDrawing False`, `turn "them"`; Bob's text, casefolded, has no `'"' + word.casefold() + '"'` |
| `test_sketch_strokes_reach_the_guesser_once_sent` | single-run strokes | `[[[0,0,0],[500,500,400]], [[10,990,900]]]` → Bob's `GET` `strokes == [{"points": [[0,0,0],[500,500,400]]}, {"points": [[10,990,900]]}]`, `hasDrawing True`, `turn "me"`; Alice's response the same strokes, `turn "them"` |
| `test_sketch_strokes_stay_out_of_the_run_list` | Ruling 32 | before: Bob's list item `hasDrawing False`, `strokes None`; after: both items `strokes None`, `hasDrawing True`; `GET …/{run}` and Alice's response carry strokes |
| `test_sketch_listed_view_of_a_full_drawing_is_under_2_kb` | AD-5 | 600 one-point strokes `[[1000,1000,60000]]` → 201; Bob's item `len(json.dumps(item, separators=(",", ":"))) < 2048`, `strokes None`; Bob's `GET` 600 strokes |
| `test_sketch_list_never_decrypts_the_drawing` | AD-5, FR-F6 | `service._decrypt` wrapped to record `row.round_key`: the list records no `"sketch"`; `GET …/{run}` records `"sketch"` once |
| `test_sketch_strokes_stay_out_of_every_event` | AD-5 | every `activity:*` has no `run` key (`answered`) or `run.strokes is None` and `run.hasDrawing is True` (`completed`, both members) |
| `test_sketch_refuses_a_drawing_over_the_limits` (parametrized) | Review Focus 5, FR-S2 | each leaves zero `ActivityAnswer` rows: 300 + 301 points → `too_many_points`; `[[1001,5,0]]`, `[[-1,5,0]]`, `[[5,1001,0]]` → `out_of_bounds`; `[[0,0,500],[1,1,400]]`, `[[0,0,900]]` then `[[1,1,800]]`, `[[0,0,60001]]`, `[[0,0,-1]]` → `time`; schema: `[0, 0]`, `strokes: []`, a 601-point stroke → `validation_failed` |
| `test_sketch_right_guess_ends_it` | FR-S6 | Bob `g1` "zzz", `g2` the word → `guessed True`, guesses `[{"text":"zzz","right":False},{"text":<word>,"right":True}]`, `turn None`, word shown; outcome `{"guessed": True, "tries": 2}`; one moment; outbox `["started","answered"×3,"completed"]`; Alice `games["rough_sketch"] == {"played": 1, "last": {"winner": None, "summary": None, "score": None, "at": …}}` |
| `test_sketch_three_misses_end_it` | end | "zzz", "qqq", "xxx" → `guessed False`, Bob sees `word`, `turn None`; outcome `{"guessed": False, "tries": 3}`; Bob `g4` → 409 `run_closed` |
| `test_sketch_refusals` | FR-S2, FR-S3, B-4 | Bob `sketch` → 409 `not_your_part`; Alice `g1` → 409 `not_your_part`; Bob `g1` before the drawing → 425 `not_ready`; `"reuse-id-0001"` drawing → 201, other strokes same id → 422 `client_command_id_reused`; Alice `sketch` new id → 409 `already_answered`; Bob `g2` first → 422 `{"roundKey": "unknown"}`; `g1` `"   "` → 422 `{"text": "too_short"}`; `g1` `"a\u0007b"` → 422 `{"text": "invalid"}`; `g1` letter answer → 422 `{"answer": "wrong_type"}` |
| `test_sketch_retry_of_the_last_guess_after_the_end_is_a_retry` | R-15 | `"last-guess-0001"`; resent → 200, same `version` |
| `test_sketch_an_ended_run_shows_the_word_and_no_turn` | FR-S6 | Bob ends before the drawing → `turn None`, `guessed None`, word shown, `hasDrawing False` |
| `test_sketch_an_ended_runs_word_is_not_drawn_again` | AD-1 | run 1's word `W1`; Bob ends; Alice starts → run 2's word `!= W1` |
| `test_sketch_word_reaches_only_whom_it_should` | AD-3 | the secrecy scan, §5.1 |

All NEW.

### 2.13 W2-11 Rough Sketch screen

`lib/games/sketch.test.ts` (NEW): 04 §9.4's table, with G-2 applied:
- `REPLAY_GAP_MS` 400;
- `replayPlan` → `[{delay: 0, duration: 500}, {delay: 900, duration: 100}]`; a one-point stroke has duration 80;
- `strokePath` → `"M0 0L10 20"` / `"M5 5h0.1"`;
- `sentenceWord` → "samosa", "water bottle", "ID card";
- `DRAW_PROMPT` "Draw it. Sixty seconds from your first line.", `INK_OUT` "That's all the ink.", `TIME_UP` "Time's up. Send it when you're ready.", **`TEN_SECONDS` "10 seconds left."** (G-2);
- `secondsAside(42)` → "42s";
- `guessesLeftLine`, `sentLine`, `sketchWaitLine`, `drawingName`, `sketchGuessLine`;
- `sketchFinish`: in 2, guesser → `{"You got it.", "Got it", "Rough Sketch · Samosa in\u00a02\u00a0guesses"}`; not guessed → `{"The word was samosa.", "Not this time", "Rough Sketch · Samosa"}`; ended → `null`;
- `sketchMoment`.

`components/duo/games/boards/SketchPad.test.tsx` (NEW; `getBoundingClientRect` stubbed to 200 × 200, `performance.now` mocked):

| Test | Key values |
|---|---|
| "turns a drag into one stroke in board units with times" | down (0,0), move (100,100), up → one stroke `[[0,0,0],[500,500,t]]` |
| "stops taking ink at the point limit and says so" | "That's all the ink." |
| "stops at sixty seconds after the first touch" | "Time's up. Send it when you're ready." |
| "Clear empties the sheet and resets the clock" | `onStart(null)`, no strokes |

`components/duo/activities/RoughSketch.test.tsx` (NEW; **SC15 N/A**; SC10 replaced for the pointer-only pad), values from [04 §9.6](04-frontend-guide.md#96-tests):

| SC / test | Key values |
|---|---|
| SC1, SC4 | as §2.5 |
| SC2 | "drawing" (Send it), "guessing" (Guess) |
| SC3 | "drawing", "drawer waiting", "guesser waiting", "guessing" |
| SC5 | the drawer after sending sees the drawing, no pad; a guesser with a guess sees it drawn, guesses restored; no `strokeDashoffset` call |
| SC6 | strokes arriving while the guesser watches, no guesses yet → one `strokeDashoffset` call per stroke (the spy returns `{finished: Promise.resolve(), cancel() {}}`); opening with a guess made → none |
| SC7 | a double tap on Send it → one `answer`; on Guess → one |
| SC8 | a typed "chai" clears when a guess arrives from another device; strokes drawn here are replaced by a drawing sent from another device, and Send it goes |
| SC9 | guesser: "Kavya sent the drawing.", "Not it. Two guesses left.", then the finish heading; drawer: "Kavya guessed chai. Not it." |
| SC10 → "guesses with Enter in the field", "Watch it again works with Enter" | the pad is pointer-only (R-27) |
| SC11 | drawer waiting: live "Kavya is guessing…", away "Sent. Kavya guesses whenever they're next here."; guesser before the drawing: live "Kavya is drawing…", away "Kavya hasn't drawn yet. You guess once they send it."; stepped away "Kavya stepped away." / "The game is saved." |
| SC12 | completed, `guessed: false`, last guess text is the word → "The word was samosa." |
| SC13 | `sketchFinish` values, with `"\u00a0· " + day` |
| SC14 | every sheet `viewBox="0 0 1000 1000"`, nothing `preserveAspectRatio="none"` |
| "fetches the run once when it arrives without its drawing" | AD-6, Ruling 32: `hasDrawing: true`, `strokes: null` → `refresh` once, "Opening the drawing…"; rerenders with the same copy don't call it again |
| "offers Try again when the drawing couldn't load" | `refresh` → `null` with the error → the alert and Try again, which calls `refresh` again |
| "doesn't replay a fetched drawing once a guess exists" | no `strokeDashoffset` call |
| Clock (title: yours) | fake timers: the first touch starts "60s"; at 50 s the live region says **"10 seconds left."** (G-2); at 60 s "Time's up. Send it when you're ready." and `answer` not called |
| Ended as you moved | Send it → `null`, "This activity has finished."; the run arrives ended → the ended finish, no pad |

No Hold: Rough Sketch goes straight to its finish (04 §4.2).

### 2.14 W2-12 Merge and verification

| File / check | Test | Proves | Key values | Mark |
|---|---|---|---|---|
| `frontend/e2e/games.spec.ts` | `two students play Tic-tac-toe to the end` | the spec's "Testing and proof", end to end | `matchedPair`; Alice opens Tic-tac-toe from its row and starts (she is X); she plays cells 0, 1, 2 and Bob 3, 4, each move confirmed by a **second tap on the cell** (Ruling 27), found by name (e.g. "Row 1, column 1, empty") and seen on the other browser; Alice's finish "You take it." with stub "You won", Bob's "Alice Rao takes it." with "Alice Rao won"; the row then reads `/^Played once\b/` for both, with "Last time: you won" for Alice (FR-T4). `browserErrors.allowStatus(409)` only if the test exercises a retry (AD-12) | NEW |
| `frontend/e2e/games.spec.ts` | "two students play Stone Paper Scissors and Book Cricket to the end, and each counts once" (`:74`); "a round of Name Place Animal Thing: both open the letter, both hand in, one sheet for both" (`:209`) | Wave 1 finishes, rows, the run list | — | EXISTING-MUST-STAY-GREEN |
| `frontend/e2e/activities.spec.ts`, `rooms.spec.ts`, `realtime.spec.ts`, `duos.spec.ts` | "two students play This or That and Our Questions, sealed until both are in"; "an invitation to the Music Room, and play and pause shared between two students"; "two students in one Duo see each other live, and a block ends it at once"; "a Duo is the server's: its address, its mute, a report, and its end" | sealed games, rooms, realtime, the Duo | — | EXISTING-MUST-STAY-GREEN |
| every other `frontend/e2e/*.spec.ts` | the full `npm run test:e2e` | CI's e2e job | — | EXISTING-MUST-STAY-GREEN |
| List latency (§6.1) | measured, not committed | U-5 | 100 completed `drop_four` runs, five timed `GET …/activity-runs?limit=100`; p50 and max recorded against ≤ 500 ms | measurement |
| Main-thread tasks (§6.3) | measured, not committed | spec Goals | no task over 50 ms at 4× CPU | measurement |

---

## 3. Regression suite

Wave 2 extends shared machinery. These EXISTING tests and specs guard what it could break. **The full suites run at every gate** (06 §4):
- the full `npx vitest run` at Gates 1, 2a, 2b and 3;
- the full backend `pytest -q` at Gates 1, 2b and 3;
- the full `npm run test:e2e` at Gates 1 and 3.

At Gate 2a, inside a lane, only the lane's slice runs: parallel full suites would share the S3 test bucket (07 U-2), and lanes start no e2e run (01 §5).

| What Wave 2 touches | What could break | EXISTING guards (must stay green) |
|---|---|---|
| Kinds, the CHECKs, migration 0036 | Wave 1 inserts refused; a CHECK drifts from its enum; downgrade loses data | `test_kinds.py`: `test_each_kind_check_in_the_database_allows_exactly_its_enum`, `test_a_run_of_every_kind_can_be_stored`, `test_the_database_refuses_a_kind_it_does_not_know`, `test_new_kinds_round_trip`; `test_migrations.py`: `test_migrations_match_models`, `test_schema_round_trip` |
| `ACTIVITY_ROOM`, presence | invitations or presence of Wave 1 games | `test_invitations.py` (whole file, incl. `test_each_activitys_room_is_the_apps`, `test_an_activity_with_no_room_is_refused_cleanly`); `test_presence_activity.py` (four tests) |
| Content (both JSON copies) | parity, the opener rule | `test_content.py`: `test_the_servers_package_is_the_apps_byte_for_byte`, `test_the_package_is_well_formed`, `test_the_real_package_loads_as_it_is`, `test_no_opener_repeats_across_the_whole_package` |
| Dispatch (`classic`, `sealed`, `views`, `outcome`), `_new_content` | Wave 1 rules, retries, sealing | `test_activities.py` (whole file, incl. `test_a_retry_returns_the_run_and_never_answers_twice`, `test_simultaneous_final_answers_complete_exactly_once`, `test_only_members_of_an_open_duo_can_play`, `test_nothing_about_answers_goes_into_the_outbox`); `test_sealed.py`, `test_sealed_games.py`, `test_sps.py`, `test_npat.py`, `test_cricket.py` |
| The shared earlier-runs filter (AD-1: Wave 1 keeps `NOT_ENDED`) | an ended Wave 1 game counted as played | `test_ending.py`: `test_an_ended_game_leaves_its_questions_unplayed`, `test_an_ended_game_is_not_an_earlier_play_of_its_kind` (and the rest of that file) |
| The run list, `views(listed=True)`, `view_for`, the publisher | the list or an event fails for one bad run | `test_run_list.py` (three tests, with B-2's `_broken`); `test_activity_events.py` (three Wave 1 tests); `test_events.py`, `test_room_events.py` |
| `summary._last_result` | Wave 1 "Last time" lines | `test_games_summary.py` (five tests, unchanged); `results.test.ts` `lastResultLine`, `playedLine` |
| The 14-day idle end | a turn game never ends, or ends twice | `test_games_summary.py`: `test_end_idle_after_fourteen_days`, `test_an_idle_end_is_nobodys`; `test_ending.py`: `test_two_weeks_quiet_keeps_the_answer_sealed`, `test_the_idle_sweep_ends_a_batch_at_a_time_longest_quiet_first`; `test_activity_events.py`: `test_a_game_ended_after_two_weeks_quiet_reaches_both` |
| `GameFinish` and its four call sites (AD-7) | Wave 1 finish words, Ruling 31, Talk about it | SPS, NPAT, Book Cricket finish tests (§2.3); `SealedRoundsGame.test.tsx`; `DuoActivity.test.tsx` "(Ruling 31)" block; e2e `games.spec.ts` and `activities.spec.ts` |
| `withServerRun` (AD-6) | version ordering, moments fired twice | `state/duo/activities.test.ts` (whole file); `AppProvider.games.test.tsx` (whole file) |
| `useRun` (PD-4) | lost answers, `already_answered`, quiet refresh | `useRun.test.tsx` (whole file: "useRun after a lost answer", "useRun refresh", "useRun sending an answer again", "answered") |
| `partnerMoved`, `GAME_GROUPS`, catalogue | Games row labels, Tonight's pick, the home rail | `catalogue.test.ts`, `duo.test.ts`, `duoRecommendations.test.ts` (Wave 1 rows), `GamesIndex.test.tsx`, `DuoHome.test.tsx` |
| Marks, tilts, icons, `papers.tsx` (G-1) | Wave 1 covers drawn differently | `marks.test.tsx`; Gate 1's look at the Games screen (§7) |
| `lib/motion.ts` (G-4) | Book Cricket's hold | `BookCricket.test.tsx` "lets the last ball land and be seen before the finish", "with reduced motion, goes straight to the finish once the last ball is in"; `lib/motion.test.ts` |
| Palette | contrast | `palette.test.ts` (whole file) |
| Mapping (`runOf`) | Wave 1 runs mapped differently; unknown kinds | `HttpActivityService.test.ts` (whole file) |
| OpenAPI, `schema.gen.ts` | the contract | CI's diff steps (§8) |
| Lazy screens | a chunk that can't load | `npm run check:bundle` (§8) |

---

## 4. Edge cases and failure and recovery

| Case | Server side | App side | Seen at a gate |
|---|---|---|---|
| **Stale or out-of-turn move** | `test_clean_move_refuses_in_order`; `test_ttt_refusals` (Bob `m1` → `not_your_part`; Bob `m3` → `roundKey: unknown`, R-16); `test_dots_refusals` (the other's extra turn); `test_drop_four_refusals`; `test_petals_refusals`, `test_sketch_refusals` (wrong role) | SC8 on each board; `useTurnMove.test.tsx` "the pick clears when `moves.length` or `run.id` changes" | — |
| **Double tap** | `test_ttt_retry_same_command_returns_run` (same id → 200, one row) | SC7 on every screen; `useTurnMove.test.tsx` (three quick `tap(4)` → one send; `play()` twice → one) | e2e: one move per two taps |
| **Lost response, then `already_answered`** | `test_ttt_two_devices_sending_one_move_land_once` (`[201, 409]`); `test_a_retried_move_is_compared_not_replayed`; every `…_retry_of_the_…_after_the_end_is_a_retry` (R-15) | EXISTING `useRun.test.tsx`: "Stone Paper Scissors: a lost last throw, then 'already answered' on the retry, shows that game's finish and starts no new one" (`:275`), "fetches that run when the server says it was sealed already…" (`:445`), "retries a failed answer under the same command id, so the server never counts it twice" (`:401`); SC8 (no stale pick once the run shows the move) | — |
| **Reload mid-game** | every view renders any prefix of moves (ended-run tests) | SC5 on every screen (state restored, nothing animated; AD-10) | Gate 3: reload each game mid-play in Edge; marks drawn, still |
| **Unseen finish** | — | FR-F10 `DuoActivity.test.tsx` test; EXISTING "useRun on a finish you didn't see" block; SC4; Rough Sketch "fetches the run once when it arrives without its drawing" | Gate 3: finish a game on Bob's browser, open it on Alice's: its finish once, then the cover |
| **An ended game** | `test_ttt_move_after_the_end_or_an_end_game_is_refused` (`run_closed`); each `…_an_ended_run_…` test; `test_petals_ended_before_the_pick_shows_no_word` | SC13's ended case; "lands on the ended finish when the game was ended as you moved"; SC3; SC4 | Gate 3: Bob ends mid-game while Alice holds a pick |
| **Partner on another device** | `test_ttt_two_devices_sending_one_move_land_once` | SC8 (Tic-tac-toe, Dots & Boxes extra turn, Drop Four; Petals word given elsewhere; Rough Sketch guess and drawing from elsewhere); the AD-6 merge tests | e2e: the second browser |
| **Offline** | — | SC1, SC2 (a failed call shows `Problem` as plain centred text); EXISTING `useRun.test.tsx` "retries a failed answer under the same command id…" | Gate 3, Edge offline (§7.4): "You seem to be offline. Check your connection and try again." (`services/api/errors.ts:139`) shows as plain centred text, the pick stays; back online the same tap sends once and lands |
| **The 14-day idle end** | EXISTING idle tests (§3). `end_idle` is kind-agnostic ([02 §4.4](02-architecture.md#44-end-game-and-the-14-day-idle-end)). Each new kind's ended view is tested through End game; an idle end differs only in `by: null`. 03 specifies no Wave 2 idle test. | the ended finish (SC13) | — |
| **Oversized drawing** | `test_sketch_refuses_a_drawing_over_the_limits` (nothing stored); `test_sketch_bytes_limit`; `test_sketch_checks_run_in_order`; EXISTING `tests/foundation/test_http.py::test_body_size_limit` (413 above 1 MiB) | `SketchPad.test.tsx` "stops taking ink at the point limit and says so"; "stops at sixty seconds after the first touch" | — |
| **Unknown kind** | EXISTING `test_the_database_refuses_a_kind_it_does_not_know`, `test_unknown_activity_is_a_protocol_violation`, `test_a_game_with_no_room_is_a_protocol_violation`, `test_an_activity_with_no_room_is_refused_cleanly` | EXISTING `HttpActivityService.test.ts` (`not_a_real_game`), `AppProvider.games.test.tsx` "ignores a live run of a kind this build doesn't know", `DuoActivity.test.tsx` "says plainly, on a game's page, that it can't open what it doesn't know" | — |
| **One bad run in the list** | EXISTING `test_run_list.py` (three); NEW `test_a_view_that_fails_for_one_member_skips_only_their_event`, `test_an_unread_answer_is_a_placeholder_and_never_decrypted` | — | — |
| **A reconnect mid-Rough Sketch** | `test_sketch_strokes_stay_out_of_the_run_list` (the reload carries no strokes) | the AD-6 merge tests; "fetches the run once when it arrives without its drawing" | Gate 3: reconnect (offline, then online) on the guesser's browser mid-game; the drawing stays (01 Gate 3) |

---

## 5. Security tests

### 5.1 Secrecy (AD-3)

**The tests:** `test_petals_words_reach_only_whom_they_should` (W2-08) and `test_sketch_word_reaches_only_whom_it_should` (W2-10).

**Shape** ([03 §5.3](03-backend-guide.md#53-secrecy-ad-3-and-its-tests)). They mirror `tests/activities/test_sealed.py:37-159` (the `Seen` collector, `open_harness(db_engine, log_level="DEBUG")`, `capsys`, `subscribed`, a `ready` socket for Bob) and `test_activities.py:502-522` (the outbox scan).

**Sentinels.** Real words can appear legitimately in logs or text; these can't, so any find is a leak:
- `monkeypatch.setattr(petals, "PRIVATE", PrivateContent(petals_words=(PetalsWord("QUOKKAJAM", "campus slang"), PetalsWord("ZEPHYRWICK", "everyday word"), PetalsWord("JUXTAFLOP", "campus slang")), sketch_words=PRIVATE.sketch_words))`. Exactly three words, so all three are offered.
- `monkeypatch.setattr(sketch, "PRIVATE", PrivateContent(petals_words=PRIVATE.petals_words, sketch_words=("Quokka jamboree",)))`.
- The guess text `"velvet otter"`.

Every comparison is casefolded.

| Channel | What the test collects for Bob (the guesser) | Assertion before the secret may be seen | After completion |
|---|---|---|---|
| REST, single run | Bob's start (resume) response, `GET …/activity-runs/{run}`, every answer response | no sentinel | the picked word / sketch word may appear; **the two unpicked offers never** |
| REST, refused calls | Petals: `word_pick` (409), `g1` before the pick (425). Sketch: `sketch` (409), `g1` before the drawing (425) | no sentinel in any body | — |
| The run list | `GET …/activity-runs` | no sentinel; Sketch items `strokes: null` | as REST |
| The Duo and matches | `GET /v1/duos/{id}`, `GET /v1/matches` | no sentinel (the summary reads only `winner` / `score`) | still none |
| Socket events | every `activity:*`, including `activity:started` (Bob's listed view) and `activity:completed` | no sentinel; Sketch `run.strokes is None` | unpicked offers never |
| The run fetched after each `activity:answered` | what the app does | as REST | as REST |
| Outbox | `str(payloads).casefold()` of every `activity.changed` row | none of the words; no `"strokes"` key | the same, always |
| Logs | the captured DEBUG stdout and stderr | none of the words, nor `"velvet otter"` | the same, always |

**Also asserted:**
- **Per game.** The quoted-word checks: `test_petals_word_never_reaches_the_guesser_before_the_end` (`'"' + w + '"'`) and `test_sketch_word_is_the_drawers_alone` (`'"' + word.casefold() + '"'`). The ended views: `test_petals_an_ended_run_shows_the_word_and_no_turn`, `test_petals_ended_before_the_pick_shows_no_word`, `test_sketch_an_ended_run_shows_the_word_and_no_turn`.
- **Strokes.** `test_sketch_strokes_stay_out_of_the_run_list`, `test_sketch_strokes_stay_out_of_every_event`, `test_sketch_list_never_decrypts_the_drawing`.
- **Private content.** `test_private_words_never_reach_the_app`. `test_a_malformed_private_file_is_refused` checks the refused word is not in the message.
- **A failing view.** `test_a_view_that_fails_for_one_member_skips_only_their_event` (`SECRET` nowhere in the log).

**Code checks** (run at each rules task's gate and in the W2-12 review; from the repo root):

```bash
git grep -nE 'raise [A-Za-z_]+\(f["'"'"']' -- backend/app/modules/activities/rules/            # prints nothing: no message is built from a value
git grep -nE '\blog(ger)?\.(debug|info|warning|error|exception)' -- backend/app/modules/activities/rules/   # prints nothing: rules never log
```

Both print nothing at the baseline.

### 5.2 Authorization

| Rule | Test |
|---|---|
| Members only: 404 for a non-member, 410 for an ended Duo | EXISTING `test_activities.py::test_only_members_of_an_open_duo_can_play` (kind-agnostic, `member_duo`) |
| Turn ownership under the row lock | `test_clean_move_refuses_in_order`; `test_ttt_refusals`, `test_dots_refusals` (Alice during Bob's extra turn → 409), `test_drop_four_refusals`; `test_ttt_two_devices_sending_one_move_land_once` |
| Role ownership | `test_petals_refusals` (guesser `word_pick`, setter `letter` → 409 `not_your_part`); `test_sketch_refusals` (guesser `sketch`, drawer `word_guess` → 409) |
| Nothing acts for the other; the server stamps `madeAt` | `test_ttt_starter_is_x_and_turns_alternate` (`madeAt` from `service._now`); `MoveAnswer` has no time field (schema; [02 §5.2](02-architecture.md#52-answers-requests)) |

### 5.3 Validation

| Bound | Test |
|---|---|
| Schema refusals are `validation_failed` (R-18) | `test_ttt_refusals` (`at` 40); `test_dots_refusals` (`at` 40); `test_petals_refusals` (`choice` 3, `letter "a"`); `test_sketch_refuses_a_drawing_over_the_limits`'s schema cases (`[0, 0]`, `strokes: []`, a 601-point stroke) |
| Board bounds (R-17) | `out_of_range` in `test_ttt_refusals` (9) and `test_drop_four_refusals` (7) |
| Drawing limits, in order, nothing stored | `test_sketch_refuses_a_drawing_over_the_limits`, `test_sketch_checks_run_in_order`, `test_sketch_bytes_limit` |
| Guess text (`clean_text`) | `test_sketch_refusals`: `"   "` → `{"text": "too_short"}`, `"a\u0007b"` → `{"text": "invalid"}` |
| Another game's answer type | `{"answer": "wrong_type"}` in `test_ttt_refusals`, `test_petals_refusals`, `test_sketch_refusals`, `test_clean_move_refuses_in_order` |
| Body cap 1 MiB | EXISTING `tests/foundation/test_http.py::test_body_size_limit` |

### 5.4 Rate limits

Wave 2 adds no limit ([03 §5.5](03-backend-guide.md#55-rate-limits)). Moves, picks, letters, drawings, guesses and End game use `ANSWER_LIMIT` (120 per 60 s); starts use `START_LIMIT` (60 per 60 s). 03 specifies no Wave 2 rate-limit test. The checks:
- `git diff <GATE1>..duo-wave2 -- backend/app/modules/activities/router.py` prints nothing. `<GATE1>` is the commit recorded at Gate 1 (06 §4.1).
- The heaviest game is 40 moves across both students, so no game can trip a limit.
- The EXISTING limiter tests elsewhere stay green in the full suite, e.g. `tests/duos/test_duos.py::test_seen_and_mute_are_rate_limited`.

### 5.5 Logs and error bodies (the log and error policy)

The policy in `docs/04-operations/SECURITY.md` ("Logging and error reporting") binds every Wave 2 test and log call ([03 §5.6](03-backend-guide.md#56-what-is-never-logged)). Its EXISTING tests live in `backend/tests/security/` and stay green; Wave 2 adds none to that folder.

| Rule | EXISTING guard | What Wave 2 does |
|---|---|---|
| No log call passes a key the policy masks (`answer`, `text`, `guess`, `choice`, `code`, `round_key`, `content`, `payload`, …) | `tests/security/test_policy_docs.py::test_no_log_call_passes_a_value_the_policy_throws_away`, an AST scan of every `log.` / `logger.` call under `backend/app/` | Each rules task runs it in its lane (03 §7.3) and it runs in every full suite. Never add a key to `_MASKED_ON_PURPOSE`. |
| The documented key lists are the code's | `test_policy_docs.py::test_the_documented_lists_are_the_codes` | Nothing: Wave 2 changes neither SECURITY.md nor `core/logging.py` (00 §2.3) |
| Exceptions are type and frames, never the message | `tests/security/test_log_policy.py` (`test_an_exception_is_its_type_and_frames_outside_local` and the rest) | `test_a_view_that_fails_for_one_member_skips_only_their_event` keeps asserting `SECRET` is nowhere in the log |
| A 422 never echoes what was sent | `tests/security/test_error_responses.py::test_a_422_names_the_field_and_never_echoes_the_value`, `::test_a_validator_quoting_part_of_what_was_sent_is_not_shown` | Schema refusals are asserted by `code` and field names only (§5.3). The secrecy tests of §5.1 pass with the guard: they scan every refused body for the sentinels, and a 422 body now carries less |
| Only `local` and `test` may log at DEBUG, use the outbox or echo SQL | `tests/security/test_config_refusals.py` | Lane tests run under the suite's own `test` (`tests/conftest.py` removes `APP_ENV`); never export `APP_ENV` in a lane shell |
| A whole flow leaves no trace at DEBUG | `tests/security/test_flows_leave_no_trace.py` | §5.1's log row is the same check for the Petals and Rough Sketch words |

---

## 6. Performance tests

### 6.1 The 100-run list (U-5)

- **Target:** `GET /v1/duos/{id}/activity-runs?limit=100` with 100 completed `drop_four` runs (the 42-move draw, 4,200 answer rows) in one Duo: **≤ 500 ms server time on this machine**.
  - This is a target, not a measured baseline ([03 §6](03-backend-guide.md#6-performance-and-scalability), U-5).
  - If the max is over 500 ms, W2-12 records it as a finding for the product owner with the numbers. Whether it blocks is the product owner's call.
- **Method** (W2-12, main checkout, when no other pytest session uses `campus_crush_test`):
  1. Write a throwaway test `backend/tests/activities/test_zz_list_latency_local.py`. **Never commit it; delete it after the run.**
     - `pair = await matched_pair(auth)`.
     - Insert 100 `ActivityRun(match_id=…, kind=ActivityKind.DROP_FOUR, started_by_id=alice, status=ActivityRunStatus.COMPLETED, completed_at=…, content={"order": [str(alice), str(bob)]}, outcome={"winner": None, "line": None})`.
     - For each run, insert 42 `ActivityAnswer` rows: moves `[0, 2, 1, 3, 4, 6, 5] * 6`, keys `m1`…`m42`, alternating Alice / Bob, each `payload=service._encrypt(auth.app.state.field_cipher, run.id, {"at": col, "madeAt": <iso>})`, with a unique `client_command_id` per row. Commit.
     - With `client_of(auth, pair.a)`, time five `GET runs_url(pair.duo_id) + "?limit=100"` with `time.perf_counter()`. Assert each returns 200 with 100 items. Print the five times, the p50 and the max.
  2. Run `.venv/Scripts/python.exe -m pytest tests/activities/test_zz_list_latency_local.py -q -s` from `backend/`.
  3. Delete the file. `git status --porcelain` shows no new entry.
- **Record:** the five times, p50 and max in the W2-12 task report and the ledger.

### 6.2 The listed payload (AD-5)

- **Target:** the listed view of a run with a 600-point drawing is **< 2 KB** (`< 2048` bytes of compact JSON).
- **Test:** `test_sketch_listed_view_of_a_full_drawing_is_under_2_kb` (W2-10), in every backend run after W2-10.
- The other payload budgets are met by construction, not tested ([03 §6](03-backend-guide.md#6-performance-and-scalability)): Tic-tac-toe ≤ 1.5 KB; Dots & Boxes and Drop Four ≤ 5 KB; Petals ≤ 2 KB; a Rough Sketch single run ≤ 20 KB.

### 6.3 Main-thread tasks at 4× CPU

- **Target:** no main-thread task over **50 ms** while the routine below runs (spec Goals; [02 §11](02-architecture.md#11-performance)).
  - Measured as `PerformanceObserver` `longtask` entries. A long task is by definition over 50 ms, so the target is **zero** entries in the measured window.
- **Routine** ([04 §11](04-frontend-guide.md#11-visual-qa-per-screen)), each with the observer started after the screen is open and idle:
  1. ten Dots & Boxes moves arriving live (Bob moves; Alice's throttled page watches);
  2. ten Petals guesses;
  3. a 600-point drawing sent, then its replay on the guesser's page.
- **Method** (W2-12, main checkout, after Gate 2b of the last lane). The model is the QA rig's production-build phase: `qa/browser/motion.spec.ts` with `qa/browser/playwright.prod.config.ts`.
  1. `npm run build` in `frontend/`.
  2. A local config `frontend/playwright.perf.local.config.ts`, **never committed**:
     - a copy of `frontend/playwright.config.ts` with `testMatch: /wave2-perf\.local\.spec\.ts/`;
     - the second web server's command `npx vite preview --port ${WEB_PORT} --strictPort` (a production build; `vite.config.ts` proxies `/v1` in preview too, through `DEV_API_TARGET`).
  3. A local spec `frontend/e2e/wave2-perf.local.spec.ts`, **never committed**:
     - Two students through `games.spec.ts`'s `matchedPair` pattern, viewport 390 × 844.
     - On Alice's page: `const cdp = await page.context().newCDPSession(page); await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });`
     - Then `new PerformanceObserver((list) => { for (const e of list.getEntries()) window.__long.push(Math.round(e.duration)); }).observe({ entryTypes: ["longtask"] })`, as `qa/browser/motion.spec.ts:100-110` does.
     - Bob's moves and guesses go through his own page, as the e2e specs do.
     - For any long task, capture a CPU profile the way `qa/browser/motion.spec.ts`'s second test does (CDP `Profiler`), so the report says where the time went.
     - Like the QA spec (§7.1), it sits in `e2e/`, so it's deleted before any full e2e run, lint, type check or commit.
  4. Run `E2E_WEB_PORT=5295 npx playwright test --config playwright.perf.local.config.ts` from `frontend/`. Use 5295 when 5174 is taken (06 §2.5); the API's CORS origin follows `E2E_WEB_PORT`.
  5. Delete both local files. `git status --porcelain` shows no new entry.
- **Record.** Per routine: the long-task list (ms), the count over 50 ms and the worst. Write it as JSON in `C:/Users/abhay/Desktop/AI/cc-w2-qa/perf/`, outside the repo. Put the numbers in the W2-12 task report and the ledger.
- **UNKNOWN (07 U-6).** The package ships no Wave 2 performance harness, and these local files are not yet proven to run. If the harness can't be made to run, stop and report; never skip the measurement.

---

## 7. Visual and motion QA

Per screen, what to look at and when to scrub: [04 §11](04-frontend-guide.md#11-visual-qa-per-screen). Sizes, contrast and targets: [04 §3.8](04-frontend-guide.md#38-targets-sizes-and-contrast). This section is how to run it, and what passes.

### 7.1 Setup (W2-12; Gate 1 for Wave 1's look)

- Edge only (00 §7).
- A local spec `frontend/e2e/wave2-qa.local.spec.ts`, **never committed**:
  - two students through `games.spec.ts`'s `matchedPair` pattern;
  - `test.use({ viewport: { width: 390, height: 844 } })`, and again at `{ width: 320, height: 568 }`;
  - screenshots to `C:/Users/abhay/Desktop/AI/cc-w2-qa/shots/<gate>/`.
- Run it with `npm run test:e2e -- wave2-qa.local.spec.ts` (with `E2E_WEB_PORT=5295` when 5174 is taken).
- Delete it before any full e2e run, any lint or type check, and any commit. `npm run test:e2e`, `eslint .` and possibly `tsc -b` would otherwise pick it up.
- Scrub: `await page.evaluate((t) => document.getAnimations().forEach((a) => { a.pause(); a.currentTime = t; }), t)`, then a screenshot per time.
  - An animation missing from `document.getAnimations()` (a framer tween that doesn't run on WAAPI; 07 U-1) is instead recorded with Playwright's `recordVideo` and stepped frame by frame. The report names which.
- 200% text: `document.documentElement.style.fontSize = "200%"`, then wait a frame so every `useNarrowerThanText` measure has run (its 1rem probe sees the change; [04 §3.9](04-frontend-guide.md#39-200-text-reduced-motion-and-the-android-shell)). This grows rem text and the measures, but **not** px or `cqw` text, which Android's text size does grow. So in Edge, also check each drawing's words (anything sized `calc(<px>*var(--unzoom,1))`) by setting `--unzoom` to `0.5` on its measured element, as Android's 200% would. The device check of §7.4 is the real thing.
- Reduced motion: `page.emulateMedia({ reducedMotion: "reduce" })`. In a browser the app's one switch (`lib/reducedMotion.ts`) follows the media query live, so framer's `useReducedMotion()` and the CSS `motion-reduce:` rules both see it. A screen already showing keeps what it read when it appeared: emulate first, then open the screen.

### 7.2 What every frame must pass

From 04 §11:
- nothing crosses live text;
- nothing stretches (rings and pens keep their width);
- no horizontal scroll (`document.documentElement.scrollWidth <= innerWidth`);
- no word splits;
- the picked target and the inked mark never show together after a response;
- with reduced motion, only end states.

Also, from 00 §3.8 and 04 §3.2 / §3.8:
- nothing under 12 px;
- targets at least the sizes below;
- AA contrast, by the palette rows.

### 7.3 Per screen

| Screen | Sizes to measure (390 / 320) | Scrub at (ms from the trigger) | Reduced motion shows |
|---|---|---|---|
| All covers | — | Lift 0, 100, 200, 280; `GAME_IN` 0, 110, 220; "Play with Kavya" vs Start + Invite (Ruling 35) | end states |
| Tic-tac-toe | cells 100 × 100 / 96 × 96; pills 48 px high | mark 0, 40, 80, 120, 160; line 160, 200, 240, 280, 320; finish 1000, 1080, 1160 (the hold is `FINISH_HOLD_MS`) | marks drawn; the finish at once |
| Dots & Boxes | line diamonds 54 / 51.8 px (≥ 51); the dashed pick at full opacity | line 0, 80, 160; initial 160, 240, 320; finish 1000, 1160; Tab onto a diamond (its focus stroke); `vs` photos hidden at 200% | lines and initials in place |
| Drop Four | columns 48.6 × 340 / 41.1 × 291 | ring and fill 0, 40, 80, 120, 160; line 160–320 in 40 ms steps; finish 1000, 1160; the ghost disc and ticks | discs in place |
| Petals | keys 36 × 44 / 28.4 × 44 (≥ 24, R-26); offer cards ≥ 72 high; no key letter overflows at 320 and 200% | offers 0, 60, 120, 300; ring or strike 0, 80, 160; petal 0, 50, 100, 150, 200, 300, 450 (it stays inside the 190 box and never crosses the blanks); the setter's dashed unfound letters | petals already on the ground |
| Rough Sketch | Skip / Watch it again 44 px; the pad 288 px at 320 | replay at each `replayPlan` boundary (`delay`, `delay + duration/2`, `delay + duration`); Skip mid-stroke (all drawn the next frame); Watch it again (blank, then redraws); a live stroke following the pointer; the stop lines; "Opening the drawing…" on the unseen-finish path | drawn at once, no Skip, no Watch it again |

### 7.4 Interaction checks in Edge (Gate 3)

- Play every game to a finish, and to an ended game, at 390 × 844, 320 × 568 and 200% text.
- Reload mid-game: everything drawn, nothing moves (AD-10).
- An unseen finish: finish on Bob's browser, open on Alice's. The finish shows once, then the cover (Ruling 31).
- **Offline:** `await context.setOffline(true)` on Alice's context during her move. Declare `browserErrors.allowNetworkFailures()` in the local spec.
  - Play here shows "You seem to be offline. Check your connection and try again." as plain centred text, and the pick stays.
  - `setOffline(false)`: the same action sends once and lands.
- **A reconnect mid-Rough Sketch:** offline then online on the guesser's context after the drawing arrived. The drawing stays (01 Gate 3; AD-6).
- Keyboard only: Tab into each board, then the arrows and Enter / Space as SC10; one tab stop per group.
- **Optional: on Android** (00 §7 "Android device check"; the emulator, or the product owner's phone). U-8 and U-9 are resolved by the emulator probe (07 §5), so this is a confirmation, not a gate blocker:
  - the Dots & Boxes board's focus stroke on TAB (`keyevent 61`), and none on a tap;
  - a Rough Sketch drawing: strokes follow a real finger, and the page doesn't scroll under it (the pad's `touch-pinch-zoom`);
  - each new screen at Android's 200% text (`font_scale 2.0`): no word split, no drawing's words outside their drawing (R-42);
  - "Remove animations" on (`animator_duration_scale 0`), then the app brought back to the front: a new screen shows only end states;
  - Back (`keyevent 4`) from each game: the same as the ×.

  No device available: record "not checked" for each.

### 7.5 Inside a lane: the harness page (C-1)

A lane starts no API, database or e2e run (01 §5), so it can't open the real app. Its screen task meets "looked at in Edge" (00 §8) on a **harness page**, the way Wave 1's builders checked their screens. The real-app check with two students happens at Gate 2b (after the lane merges) and at Gate 3.

- **Where.** Local, never committed: a folder under the lane's own scratchpad (`<harness>` below) holding `index.html`, `main.tsx` and `vite.config.ts`. Nothing under the worktree changes: `git status --porcelain` in the worktree lists no new entry. Wave 1's builders built theirs the same way (the ledger's task 18 and 19 reports).
- **What it renders.** The lane's real screen component (`TicTacToe`, `DotsAndBoxes`, `DropFour`, `Petals` or `RoughSketch`), imported from the worktree's `frontend/src`, with:
  - fixture runs for each state in the screen's states table (04 §5.3, §6.3, §7.3, §8.3, §9.3);
  - a fake `useRun` and a fake `useApp` (`clock`, `setStarter`), both driven from the console or a Playwright script through `window.harness` (e.g. `window.harness.set(run)`), so a move can be watched landing "live", and `answer` / `end` / `restart` / `refresh` resolve as the step under test needs;
  - the screen's other props (`duo`, `partner`, `me`, `presence`, `live`, `onClose`, `onTalk`, `unseen`) as fixed values, with partner "Kavya".
- **How it's served.** Vite, on the lane's reserved port with `strictPort`: W2-03 5290, W2-05 5291, W2-07 5292, W2-09 5293, W2-11 5294 (06 §2.5).
  - Bare imports resolve through a directory junction to the worktree's packages: from Git Bash, `cmd //c mklink /J "<harness>\node_modules" "<worktree>\frontend\node_modules"`.
  - The harness's `vite.config.ts` sets `root` to `<harness>`; the `@` alias to `<worktree>/frontend/src`, as `frontend/vite.config.ts` does; `@vitejs/plugin-react`; `css.postcss` to `<worktree>/frontend`, so the frontend's own Tailwind pipeline styles the page; `server.fs.allow` to `<harness>` and `<worktree>/frontend`; and a small `resolveId` plugin that sends the screen's `./useRun` and `@/state/useApp` imports to the fakes.
  - Start it from `<worktree>/frontend` with `npx vite --config "<harness>/vite.config.ts"`.
- **Afterwards.** Stop the server and check its port is free (`netstat -ano | grep ":<port> .*LISTENING"` prints nothing). Remove the junction as a link only, `cmd //c rmdir "<harness>\node_modules"`, never `rm -rf`, which would follow it into the worktree's packages; then check `<worktree>/frontend/node_modules` is intact.
- **What is checked.** The same as §7.2–§7.3 for that screen: 390 × 844, 320 × 568 and 200% root text; motion scrubbed at 04 §11's times; reduced motion emulated. Screenshots go to `C:/Users/abhay/Desktop/AI/cc-w2-qa/shots/<lane>/`.
- **What it can't show.** Presence, two devices, reconnects, the server's refusals, and anything the mock doesn't model. Those are Gate 2b's and Gate 3's.
- **UNKNOWN (07 U-6).** No harness like this exists yet for Wave 2. If one can't be made to work, stop and report; never skip the look.

---

## 8. CI requirements

`.github/workflows/ci.yml` runs on every push to `main` and every pull request. Wave 2 changes no CI file (00 §2.3). **Every step below must be green, through its local equivalent, before any merge**: a lane into `duo-wave2` (Gate 2a / 2b), and `duo-wave2` toward `main` (Gate 3; the product owner opens that PR).

| Job | Step (name in `ci.yml`) | CI command | Local equivalent (this machine) |
|---|---|---|---|
| `backend` | Install Python 3.11.9 and dependencies | `uv sync --frozen --python 3.11.9` | the existing `backend/.venv`; only if it's broken, `.venv/Scripts/uv.exe sync --frozen` (from `uv.lock`, never `pip install`) |
| | Wait for the object store | `curl` port 9000 | Docker Desktop up; `docker compose up -d` in `backend/`; `docker compose ps --services --filter status=running` lists `postgres`, `valkey`, `object-storage` |
| | Lint | `uv run ruff check .` | `.venv/Scripts/python.exe -m ruff check .` → "All checks passed!" |
| | Format | `uv run ruff format --check .` | `.venv/Scripts/python.exe -m ruff format --check .` → "… files already formatted" |
| | Type check | `uv run mypy app tests scripts migrations` | `.venv/Scripts/python.exe -m mypy app tests scripts migrations` → "Success: no issues found" |
| | Tests (unit + integration) | `uv run pytest -q` (`TEST_DATABASE_URL …/campus_crush_test`, `TEST_REDIS_URL …/15`) | `.venv/Scripts/python.exe -m pytest -q` (the same defaults) → 0 failed, no new skip |
| | OpenAPI contract is up to date | `uv run python scripts/export_openapi.py` then `git diff --exit-code -- openapi/openapi.json` | `.venv/Scripts/python.exe scripts/export_openapi.py && git diff --exit-code -- openapi/openapi.json` → exit 0 |
| `audit` | API packages (pip-audit) | `uv export --frozen --no-dev --no-emit-project --no-hashes -o …` then `uvx --from "pip-audit==2.10.1" pip-audit --disable-pip --no-deps -r …` | from `backend/`: `.venv/Scripts/uv.exe export --frozen --no-dev --no-emit-project --no-hashes -o "$TEMP/requirements.txt"` then `.venv/Scripts/uv.exe tool run --from "pip-audit==2.10.1" pip-audit --disable-pip --no-deps -r "$TEMP/requirements.txt"` → no known vulnerabilities |
| | Web app packages (npm audit, runtime only) | `npm audit --omit=dev --audit-level=high` | the same, in `frontend/` → 0 (the baseline's count) |
| `frontend` | Install | `npm ci` | `npm ci` (once per checkout or worktree) |
| | API types match the OpenAPI contract | `npm run api:types` then `git diff --exit-code -- src/services/api/schema.gen.ts` | the same → exit 0 |
| | lint | `npm run lint` | `npm run lint` (`eslint .`) → no output |
| | typecheck | `npm run typecheck` | `npx tsc -b` (never `tsc -p`, 00 §7) → no output |
| | test | `npm test` | `npx vitest run` → 0 failed |
| | build | `npm run build` | `npm run build` (`tsc -b && vite build`) → exit 0 |
| | Lazy chunks load in a browser | `npx playwright install chromium --with-deps` then `npm run check:bundle` | `npm run check:bundle` after the build (it serves `dist` on port 4178) → every chunk loads (the baseline printed 24/24). Main checkout only: two runs at once collide on 4178. |
| `e2e` | Install the API / web app and Microsoft Edge | `uv sync`, `npm ci`, `npx playwright install --with-deps msedge` | Edge is installed; `npm ci` done |
| | End-to-end tests | `npm run test:e2e` | `npm run test:e2e` from `frontend/` (API 8010, web 5174 or `E2E_WEB_PORT=5295`) → all passed; the flaky rule in §1.5 |
| | Keep traces of failures | upload `frontend/test-results/` | read `frontend/test-results/` (`npx playwright show-trace <zip>`) |

**Wave 2 adds no dependency** (00 §3.9). A red `audit` step therefore means a new advisory, not a Wave 2 change. Report it with its output; don't change `package.json`, `uv.lock` or the CI file (00 §2.3).

**B-1's window.** Between W2-01's backend commit and its app commit, two CI-equivalent checks are knowingly out of step:
- `test_each_activitys_room_is_the_apps` is red;
- `schema.gen.ts` lags `openapi.json`, so the "API types match" diff would fail.

Both are green at the app commit, and Gate 1 checks only after it.

---

## 9. Acceptance criteria

Each criterion is checked by a command or an observation. Evidence (the command and the tail of its output, or a screenshot path) goes in the task report. "The lane's checks" means: the game's own test file, then the slice `pytest tests/activities -q` on the lane's database, mypy, ruff check and ruff format, from 03 §7.3.

| Task | Criterion | Check | Pass means |
|---|---|---|---|
| **Pre-flight** | The baseline is in history | `git merge-base --is-ancestor f68d92d HEAD; echo $?` | `0` |
| | The baseline's games e2e is known green (R-41) | the product owner confirms, or `npm run test:e2e -- games.spec.ts` on the baseline | confirmed, or `2 passed` reported |
| **W2-01** | Tests written first, failing for the right reason | the §2.2 / §2.3 files run before the code | failures name unknown kinds, missing fields or missing modules / exports |
| | Backend commit: one known red | `.venv/Scripts/python.exe -m pytest tests/activities tests/rooms tests/realtime tests/db/test_migrations.py -q` | exactly `1 failed`: `tests/rooms/test_invitations.py::test_each_activitys_room_is_the_apps` |
| | Migration up, down, up on the test database (B-3) | 03 §7.3's three `alembic` commands with `DATABASE_URL=…/campus_crush_test` | each exits 0; `alembic` never touched `campus_crush` |
| | Content parity | `cmp frontend/src/data/duoActivities.json backend/app/modules/activities/content.json` | no output |
| | Stubs never start a run | `git grep -n "useRun" -- frontend/src/components/duo/activities/{TicTacToe,DotsAndBoxes,DropFour,Petals,RoughSketch}.tsx` | no output |
| | The five are closed | `grep -c "available: false" frontend/src/config/activities.ts`; `grep -c "available: true" …` | `5`; `15` |
| | The hold constant (G-4) | `git grep -n "FINISH_HOLD_MS" -- frontend/src/lib/motion.ts` | `export const FINISH_HOLD_MS = 1000;` and `LAST_BALL_HOLD_MS = FINISH_HOLD_MS` |
| | `GraphPaper` has `size` (G-1) | `git grep -n "size" -- frontend/src/components/duo/games/marks/papers.tsx` | `GraphPaper` takes `size = 64`, used for the rect's width and height only |
| | DTO names confirmed (07 U-7) | `git grep -nE "TttRunOut\|DotsRunOut\|DropFourRunOut\|PetalsRunOut\|SketchRunOut" -- frontend/src/services/api/schema.gen.ts` | all five present, or the actual names noted in the report |
| | Gate 1 | 06 §4.1 | every box ticked |
| **W2-02 / 04 / 06 / 08 / 10** | Tests first, failing with `NotImplementedError` | `"$PY" -m pytest tests/activities/test_<game>.py -q` before the code | the failures show `NotImplementedError` (or 500s from it) |
| | The lane's checks green | 03 §7.3 lane commands | `N passed`; mypy "Success"; ruff clean |
| | Only its two files | `git diff duo-wave2...HEAD --stat` in the lane (01 §5's three-dot form) | only `backend/app/modules/activities/rules/<game>.py` and `backend/tests/activities/test_<game>.py` |
| | Secrecy code checks (W2-08, W2-10) | §5.1's two `git grep`s | no output |
| | Petals / Rough Sketch secrecy and the listed size | `test_petals_words_reach_only_whom_they_should`; `test_sketch_word_reaches_only_whom_it_should`, `test_sketch_listed_view_of_a_full_drawing_is_under_2_kb` | passed |
| | Committed | `git log -1 --format=%s` | `feat(activities): <Game>` |
| **W2-03 / 05 / 07 / 09 / 11** | Tests first | `npx vitest run src/components/duo/activities/<Game>.test.tsx src/lib/games/<game>.test.ts` before the code | failures for missing exports or elements |
| | SC tests written and passing | the same, then `npx vitest run` (full), `npx tsc -b`, `npm run lint` | the SC names of §2.1 present (or N/A as §2 says); 0 failed; tsc and lint silent |
| | No stretched pens; no cricket constant; no date literals | `git grep -n 'preserveAspectRatio="none"' -- frontend/src/components/duo`; `git grep -n "LAST_BALL_HOLD_MS" -- <the screen file>`; `git grep -nE "\b(Jan\|Feb\|Mar\|Apr\|May\|Jun\|Jul\|Aug\|Sep\|Oct\|Nov\|Dec)\b" -- <the two test files>` | each prints nothing |
| | Looked at on the lane's harness page (C-1) | §7.5 | screenshots in `C:/Users/abhay/Desktop/AI/cc-w2-qa/shots/<lane>/` at 390 × 844, 320 × 568 and 200% text, with reduced motion too; every §7.2 rule holds; the server stopped and the junction removed |
| | `available: true` last, one line | `git diff duo-wave2...HEAD -- frontend/src/config/activities.ts` | one hunk: `-    available: false,` / `+    available: true,` inside its own entry |
| | Only its files | `git diff duo-wave2...HEAD --stat` | only the files in 01 §8's rows for the lane's two tasks, plus `config/activities.ts` |
| | Committed | `git log -1 --format=%s` | `feat(duo): <Game> screen` |
| **W2-12** | Each merge clean | `git merge --no-ff duo-w2-<lane>` | no conflict; Gate 2b green |
| | No lane touched a foundation file | `git diff --stat <GATE1>..duo-wave2 -- <paths>`: W2-01's files minus the fifteen lanes take over (five rule stubs, five stub screens, five `lib/games/<game>.ts` placeholders; 06 W2-12) | only `frontend/src/config/activities.ts`, five one-line flips |
| | Full suites and CI equivalents | §8, every row | all green |
| | All five open | `grep -c "available: false" frontend/src/config/activities.ts` | `0` (and `available: true` count `20`) |
| | The Tic-tac-toe e2e and the full e2e | `npm run test:e2e` | 0 failed (flaky rule applied and reported) |
| | List latency recorded | §6.1 | p50 and max reported; over 500 ms is a reported finding |
| | Main-thread tasks | §6.3 | zero long tasks in each routine, or each one reported with its profile |
| | Visual and motion QA | §7 | screenshots per screen, size and text scale; every §7.2 rule holds |
| | Whole-wave review | one reviewer per lane and one for W2-01 | every Critical and Important finding fixed in the owning files, and rechecked |
| | Clean up | `git worktree list`; `docker compose exec -T postgres psql -U campus_crush -lqt` | no `cc-w2-*` worktree; no `campus_crush_test_<lane>` database |
| | Nothing pushed | `git status -sb` | `duo-wave2` has no upstream, or isn't ahead of one the product owner set |

---

## 10. UNKNOWNs this plan depends on

| Unknown | Where it bites | Handling | 07 |
|---|---|---|---|
| framer-motion's tweens and the test's `animate` spy | SC5, SC6 counts; frame scrubbing | filter by `strokeDashoffset`; scrub with `recordVideo` where `getAnimations()` misses one | U-1 |
| The generated DTO type names | W2-01 mapping | check after `npm run api:types` (§9) | U-7 |
| `:focus-visible` on an SVG polygon in the Capacitor WebView | Dots & Boxes keyboard focus on a phone | resolved: it draws on TAB in Android System WebView 157 (the emulator probe). The optional device check of §7.4 confirms it on the real board | U-8 |
| `getCoalescedEvents` in the WebView | Rough Sketch smoothness (optional) | resolved: it exists in WebView 157 (the emulator probe) | U-9 |
| The 100-run list latency | §6.1 | measured in W2-12; ≤ 500 ms target | U-5 |
| The shared S3 test bucket | parallel full suites | lanes run only `tests/activities` | U-2 |
| The baseline's e2e result (resolved: the Duo, games, rooms and realtime specs pass; the sign-up and onboarding specs fail only on this machine's Edge camera) | the baseline | Gate 1 re-runs the full e2e; CI is the authority for the camera specs (§1.5) | U-4, R-41 |
| A Wave 2 performance and visual-QA harness | §6.3, §7.1, §7.5 | local, never-committed files; stop and report if they can't run | U-6 |
