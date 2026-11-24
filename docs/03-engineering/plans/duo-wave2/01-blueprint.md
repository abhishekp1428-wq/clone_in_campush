# 01 — Blueprint

What Wave 2 is, feature by feature: what each game does for the two people playing it, what they see, what must be true, and which parts already exist, change or are new. Then the stages, gates, dependencies, the order inside each lane, and who owns which file.

The contracts behind every requirement are in [02-architecture.md](02-architecture.md). Risks and open questions are in [07-risks-and-open-questions.md](07-risks-and-open-questions.md). Task IDs match `06-execution-checklist.md`.

Baseline: `duo-wave1-hardening` at `f68d92d`, or `main` once it's merged ([02 §1](02-architecture.md#1-baseline-and-scope)).

---

## 1. Objectives

1. **Five new games, end to end on the real stack.** Tic-tac-toe, Dots & Boxes, Drop Four, Petals and Rough Sketch. Each must be:
   - startable from its cover;
   - playable to a finish that leaves a gold stub and a moment;
   - counted in the Games row as "Played N times" with its last result (Rough Sketch: played only, Ruling 26);
   - endable early with End game.
2. **The server decides everything** (`00-ground-rules.md` §4.1): moves, turns, legality, the words offered and drawn, hits, winning lines, results and moments. The app draws what the server says.
3. **Live or turn by turn**, as the spec's games table says. The three board games play either way. Petals and Rough Sketch play in turns. Live play needs no new protocol: moves go over HTTP, and the other phone hears `activity:answered` ([02 §4.2](02-architecture.md#42-a-move-or-an-answer)).
4. **Wave 1 machinery reused, not copied.** Every game runs through `rules/` → dispatch → DTO → `toRun` → `useRun` → screen (`00-ground-rules.md` §3.2).
5. **Wave 1 unchanged** except the parts this blueprint marks MODIFIED. Each is named with its AD or task.
6. **Every screen meets the Wave 1 bar** (`00-ground-rules.md` §4.3): errors in every phase, reload restores, motion only for what arrives live, one command per double tap, stale picks dropped, one polite live region, roving keyboard focus, 44 px targets, 200% text, reduced motion, AA contrast.

## 2. Non-goals

- Waves 3–5: Carrom, Pen Fight, After dark, Truth or Dare, Egg Race, Swim Team, the landing page and docs.
- Win/loss records, streaks, rankings, notifications about turns (spec Non-goals; `00-ground-rules.md` §2.4).
- A general game engine. `rules/turns.py` serves the three board games only (spec Non-goals).
- Streaming a drawing while it's drawn (Ruling 24: draw, then send).
- A turn clock or a server timer. Turns wait; only the 14-day idle end applies (AD-15).
- Free-typed Petals words (spec: the setter picks one of three offers).
- Drawing by keyboard or switch. The drawer's pad is pointer-only; the guesser's side is fully accessible (the old plan's controller ruling; [07 R-27](07-risks-and-open-questions.md#23-app-design-and-accessibility)).
- New endpoints, realtime frames, tables or columns ([02 §5.1](02-architecture.md#51-endpoints), [§7](02-architecture.md#7-database)).
- New npm or Python dependencies (`00-ground-rules.md` §3.9).
- Any change to the Games screen layout, `GameRow`, `GameCover`, `GameShell`'s header grid, the Duo home, or the motion primitives (`00-ground-rules.md` §2.3).

## 3. How to read the status marks

| Mark | Meaning |
|---|---|
| **EXISTING** | Wave 1 machinery used as it is at the baseline. Don't change it. |
| **EXISTING (hardening)** | Was planned as W2-01 work, but the hardening branch already did it ([02 §1](02-architecture.md#1-baseline-and-scope)). Build on it; don't redo it. |
| **MODIFIED** | A Wave 1 piece that changes, with the AD, PD or task that changes it. Only the named change is allowed. |
| **NEW** | Created in Wave 2. |

---

## 4. Features

### 4.1 Foundation (W2-01)

**Purpose.** Make every shared touch point ready at once, so that the five lanes after it touch only their own files. This covers the kinds and migration, content, every DTO and answer type, the turn engine, the dispatch, the listed-mode plumbing, the app's types, mapping, catalogue entries, marks, merge rule, finish, and the shared turn-screen parts. W2-01 also regenerates the OpenAPI document and `schema.gen.ts`. No lane regenerates them.

**What a student sees after W2-01.** Nothing new on the Games screen: the five entries are `available: false`, and `gameCatalogue` lists only available games (`lib/games/catalogue.ts:37`). A direct link to `/duo/:id/play/tic_tac_toe` shows the cover. Start opens a stub screen with the plain centred line "This game isn't open yet." The stub never starts a run ([02 §3.2](02-architecture.md#32-frontend)). Wave 1's games look and behave exactly as before.

**Parts.**

| Part | Mark | Notes |
|---|---|---|
| Run list survives one failing view (`service.views(listed=True)`) | EXISTING (hardening) | AD-2. The new kinds are protected for free. |
| CHECK-versus-enum test; every-kind storage test | EXISTING (hardening) | AD-4. They fail until 0036 is right, then cover the five. |
| A kind with no room refused cleanly | EXISTING (hardening) | B3. A safety net; the five still go in `ACTIVITY_ROOM`. |
| `refreshActivity`, `useRun().refresh()`, `already_answered` re-reads the run | EXISTING (hardening) | AD-9. |
| Real paper contrast pairs; rani off muted paper; `bg-paper` drift guard | EXISTING (hardening) | AD-13. |
| Unknown-kind fixtures on `not_a_real_game`; GamesIndex "7" scoped | EXISTING (hardening) | AD-8, part. |
| Locale-proof date assertions | EXISTING (hardening) | AD-11. New tests follow the rule. |
| Five `ActivityKind` / `MomentKind` members | MODIFIED | `app/db/enums.py`. |
| Migration `0036` | NEW | AD-4; [02 §7](02-architecture.md#7-database). |
| `ACTIVITY_ROOM` entries | MODIFIED | Five → `games`. |
| Public content sections `petals`, `roughSketch` | MODIFIED | Both JSON copies, byte-identical. |
| `private_content.json` and its loader | NEW | 60 Petals words with hints, 80 sketch words. |
| Answer and run DTOs | MODIFIED (unions) / NEW (classes) | [02 §5](02-architecture.md#5-api-contracts). |
| `rules/turns.py` | NEW | [02 §2.3](02-architecture.md#23-structural-decisions). |
| `rules/{ttt,dots,drop_four,petals,sketch}.py` stubs | NEW | Each `raise NotImplementedError` until its lane. |
| Dispatch in `classic`, `sealed`, `views`, `outcome`; `_new_content` branches | MODIFIED | One branch per kind, before any `round_keys` lookup. |
| `_earlier_of_kind` (ended runs included) | NEW | AD-1, PD-5. The shared `earlier` query is unchanged. |
| `listed` carried to `_answers`, `rules.view`, `view_for`, the publisher | MODIFIED | AD-5, PD-3. |
| `summary._last_result`: a winner without a score | MODIFIED | `summary.py:61-76`. |
| `tests/activities/conftest.py` builders | MODIFIED | `move`, `word_pick`, `letter`, `sketch`, `word_guess`. |
| `types/duo.ts`, `HttpActivityService.runOf` | MODIFIED | Five kinds, runs and answers. |
| `config/activities.ts`, `config/games.ts`, `tilt.ts`, `icons.ts`, marks | MODIFIED / NEW | Entries with `available: false`; five marks ported from the prototype. |
| `partnerMoved` | MODIFIED | AD-14, PD-6. |
| `momentText` / `starterFor` cases; `lib/games/<game>.ts` placeholders | MODIFIED / NEW | Placeholder moment "You played <Title> together." / "Played together". |
| `withServerRun` stroke rule | MODIFIED | AD-6; [02 §8.2](02-architecture.md#82-the-merge-rule-withserverrun). |
| `useRun().refresh()` clears its own earlier failure | MODIFIED | PD-4. One rule; nothing else in `useRun` changes. |
| `answered.ts` cases; `FINISHING` | MODIFIED | Ruling 31 for the five. |
| `LOADERS` entries; stub screens | MODIFIED / NEW | |
| `Finish`, `scoredFinish`; `GameFinish` `finish` prop; four call sites | MODIFIED | AD-7; [02 §6](02-architecture.md#6-the-finish). Wave 1 words identical. |
| `turnLine`, `initialsOf`, `useTurnMove`, `useSteppedAway`, `gridStep`, `useRovingFocus` | NEW | [02 §8.5](02-architecture.md#85-shared-turn-screen-parts). |
| `GraphPaper` `size` prop (`marks/papers.tsx`) | MODIFIED | G-1. Default 64, so Wave 1's marks render unchanged; W2-03 and W2-05 draw on it at `size={300}`. |
| `FINISH_HOLD_MS = 1000` (`lib/motion.ts`); `LAST_BALL_HOLD_MS = FINISH_HOLD_MS` | MODIFIED | G-4. Book Cricket's hold is unchanged; Wave 2 screens use `FINISH_HOLD_MS`. |
| `palette.test.ts`: three named rows (ink initials on a rani disc, paper initials on an ink disc, rani on the Duo board) | MODIFIED | AD-13, G-3. |
| `catalogue.test.ts` availability; `duoRecommendations.test.ts` "everything played" | MODIFIED | AD-8, remainder. |

**Functional requirements.**
- **FR-F1** The database accepts and stores a run, a moment and an invitation of each new kind. Every kind CHECK equals its enum (EXISTING test, green after 0036). `alembic upgrade head`, `downgrade -1`, `upgrade head` all succeed.
- **FR-F2** An invitation to a new kind in room `games` is 201; in room `music` it is 422 `invitation_invalid` `{activity: wrong_room}`. `test_each_activitys_room_is_the_apps` is green once the app's entries exist.
- **FR-F3** `CONTENT` exposes the seven values below; `PRIVATE` holds 60 + 80 well-formed, unique words; `load_private` refuses a malformed file with `ValueError`; the shared package has no `words` key and no app file names `private_content`.
  - `petals_wrong == 7`, `petals_offers == 3`;
  - `sketch_guesses == 3`, `sketch_max_points == 600`, `sketch_max_bytes == 24576`, `sketch_max_coordinate == 1000`, `sketch_draw_seconds == 60`.
- **FR-F4** `turns.clean_move` refuses in the order of [02 §2.3](02-architecture.md#23-structural-decisions). A retried move is compared, not replayed:
  - the same `at` returns the stored `madeAt`;
  - a different `at` returns that `at`, so the service refuses the reused id.
- **FR-F5** `_last_result`:
  - `{"winner": alice, "line": […]}` → Alice's `last == {winner: "me", summary: None, score: None, at}`;
  - `{"guessed": True, "tries": 2}` → `played == 1`, `last.winner is None`;
  - Wave 1 outcomes give byte-identical results.
- **FR-F6** The listed view leaves strokes out and never decrypts the drawing. `view_for(listed=True)` returns `None` for a failing view, and the publisher skips that member. The other member still gets their event. Test with a monkeypatched failing view, as `tests/activities/test_run_list.py` does.
- **FR-F7** The app maps one DTO of each kind exactly ([02 §5.3](02-architecture.md#53-runs-responses)).
- **FR-F8** `withServerRun` passes the five merge cases of [02 §8.2](02-architecture.md#82-the-merge-rule-withserverrun).
- **FR-F9** `GameFinish` with `finish={null}` shows "This game was ended. It won't count." with no stub. With a `Finish` it shows its heading, the stub title, and the line `stubLine + "\u00a0· " + formatShortDate(at)` with the day's spaces non-breaking. The test computes the day with `formatShortDate`, never a literal (AD-11).
  - The SPS, NPAT, Book Cricket and sealed-game finish tests pass unchanged: `SealedRoundsGame.test.tsx` and `DuoActivity.test.tsx` "(Ruling 31)".
  - `scoredFinish("dots_and_boxes", "me", {mine: 9, theirs: 7}, "Kavya")` → `{heading: "You take it.", stubTitle: "You won", stubLine: "Dots & Boxes · 9\u00a0to\u00a07"}`.
  - `scoredFinish("tic_tac_toe", "them", null, "Kavya")` → `{heading: "Kavya takes it.", stubTitle: "Kavya won", stubLine: "Tic-tac-toe"}`.
  - `scoredFinish("drop_four", "draw", null, "Kavya")` → `{"Nobody takes it.", "A draw", "Drop Four"}`.
- **FR-F10** An unseen finished `tic_tac_toe` run opens on its screen, not the cover (Ruling 31).
- **FR-F11** `partnerMoved` follows AD-14 for every combination ([02 §8.4](02-architecture.md#84-whose-move-it-is-outside-the-game)).
- **FR-F12** The shared turn parts pass the old plan's Task 1 vectors (in `05-testing-and-qa.md`), minus `radioStep` (dropped, M8) and the `sending` field (dropped, M7).
- **FR-F13** The catalogue and recommendation tests hold whichever games are open. Opening one game later changes no shared test.
- **FR-F14** OpenAPI and `schema.gen.ts` are regenerated, and CI's diff checks pass.

### 4.2 Tic-tac-toe

**Purpose.** The free-period classic: a minute long, playable live across a table or one move at a time across a night.

**What the two of them see.**
- The cover's rules, with `{name}` as the other person:
  - "Three in a line wins: across, down or corner to corner."
  - "**X** goes first: whoever starts your first game, then you swap every game."
  - "Play it live with {name}, or one move at a time."
- The screen is laid out like the prototype's Dots & Boxes screen (`2026-11-20-duo-last-page-prototype.html` 1103–1118):
  - a "You X · Kavya O" line in the two pens;
  - the board on graph paper, tilted −0.6°, with the hand-drawn grid and the X and O strokes of `mk-ttt` (567–572);
  - the turn line under the board;
  - the header's aside: "You're X" or "You're O".
- On your move, tapping a cell shows your mark there, dashed. Tapping it again, or the "Play here" pill, sends it. Tapping another cell moves the pick (Ruling 27).
- Your mark inks in (`INK_MS`, 160 ms). Their mark inks in when it arrives while you watch. After a reload everything is drawn, still.
- The turn line comes from `turnLine`. Examples:
  - "Your move." with "Kavya played 4m ago. They'll see your move next time they're here.";
  - "Kavya's move." with "Kavya is choosing…";
  - "Your move is in." with "Kavya plays theirs whenever they're next here.";
  - "Kavya stepped away." with "The game is saved."
- A win inks the line through the three cells in the winner's pen, after the last mark. Then the finish:
  - headings "You take it." / "Kavya takes it." / "Nobody takes it.";
  - stub titles "You won" / "Kavya won" / "A draw";
  - the stub line "Tic-tac-toe · <day>".
- The screen reader hears each move in the live region ("Kavya took the middle.", "You took the top left corner."), then the finish heading. Cells are named "Row 2, column 2, empty", "Row 1, column 1, your X", "Row 1, column 3, Kavya's O".

**Functional requirements.**
- **FR-T1** X is the starter of the Duo's first game. After that, X is whoever was O in the Duo's previous Tic-tac-toe run, ended runs included, whoever starts it (Ruling 25, AD-1).
- **FR-T2** Moves `m1`–`m9` alternate from X. A move is a free cell 0–8. Refusals ([02 §5.5](02-architecture.md#55-errors)):
  - `{"at": "out_of_range"}` for `at > 8`;
  - `{"at": "taken"}`;
  - `not_your_part` out of turn;
  - `{"roundKey": "unknown"}` for a stale key;
  - `already_answered`, `client_command_id_reused`, `run_closed`.
- **FR-T3** The game ends at the first line in `LINES` order (rows, columns, diagonals) owned by one member, or at nine moves with no line (a draw). A line on the ninth move is a **win**: X0 O1 X2 O4 X5 O3 X7 O6 X8 → X wins with `[2, 5, 8]`.
- **FR-T4** The outcome is `{"winner": id | None, "line": […] | None}`. One moment. The Games row shows "Last time: you won" / "Last time: Kavya won" / "Last time: a draw".
- **FR-T5** An ended run shows `turn: null` and `winner: null` to both. A move after the end is 409 `run_closed`, and the screen lands on "This game was ended. It won't count." with no pick, no pill and no menu.
- **FR-T6** The screen passes SC1–SC15 (`05-testing-and-qa.md`).
- **FR-T7** An ended Tic-tac-toe still swaps X for the next game (AD-1).

**Parts.**

| Part | Mark |
|---|---|
| `rules/ttt.py` (`LINES`, `replay`, `new_content`, `clean`, `finished`, `mover`, `outcome`, `view`) | NEW (W2-02) |
| `turns.py`, the dispatch, the DTO | from W2-01 |
| `TicTacToe.tsx` (replaces the stub), `boards/TicTacToeBoard.tsx` | NEW (W2-03) |
| `lib/games/ttt.ts`: `TTT_PLACES`, `cellName`, `tttMoveLine`, `tttMoment` | NEW (W2-03 fills the W2-01 placeholder) |
| `tic_tac_toe.available: true` | MODIFIED (W2-03, one line) |
| `GraphPaper` at `size={300}`; `FINISH_HOLD_MS` | from W2-01 (G-1, G-4) |
| `useRun`, `GameShell`, `GameFinish`, `Problem`, `RunOpening`, `useLeave`, `useTalk`, `InkPath`, `PEN_MINE`, `PILL` | EXISTING |

### 4.3 Dots & Boxes

**Purpose.** A slow, sly desk game: close a box and go again. It is the most "turn by turn across a night" of the board games.

**What the two of them see.**
- The cover's rules:
  - "Take turns drawing a line between two dots."
  - "Close a box and it's yours, your initial inside. Then **go again**."
  - "When all sixteen boxes are closed, more boxes wins."
- The screen is the prototype's (1103–1118, CSS 341–354):
  - a "vs" block with both photos and box counts;
  - the board `bd-dots` (661–679): graph paper, 5×5 dots, drawn lines in the two pens, each closed box holding its owner's initial (`initialsOf`; yours in `primary-ink`, theirs in ink);
  - the turn line.
- Tapping a line shows it dashed in rani. A second tap, or "Draw this line", sends it. Each line has a padded diamond target reaching the neighbouring box centres (at least 51 px at 320 px wide), and no two targets overlap.
- Closing a box inks the line, then fades in the initial. The turn line says "Go again." / "You closed a box." The other's extra turn reads "Kavya goes again." / "Kavya closed a box."
- The finish:
  - "You take it." with the stub line "Dots & Boxes · 9 to 7 · <day>";
  - an 8–8 game: "Nobody takes it." / "A draw" / "Dots & Boxes · 8 to 8" ([07 OQ-1](07-risks-and-open-questions.md#oq-1--a-dots--boxes-game-that-ends-88)).
- Lines are named "Line between dot 6 and dot 7", with ", yours" or ", Kavya's" once drawn. The arrow keys move along and across the lines (`dotsStep`).

**Functional requirements.**
- **FR-D1** The starter moves first. Line ids:
  - across `h(r, c) = 4r + c` (r 0–4, c 0–3);
  - down `v(r, c) = 20 + 5r + c` (r 0–3, c 0–4);
  - boxes `4r + c`.
- **FR-D2** A line that completes one or two boxes gives them to the mover, who moves again. Any other line passes the turn. A line closing two boxes counts both.
- **FR-D3** The game ends when all 16 boxes are owned. Then nobody moves. Playing every line in order 0–39 ends 8–8 with `closed[-1] == [15]`.
- **FR-D4** The outcome is `{"winner": id | None, "score": {id: n}}`. The Games row shows "Last time: you won, 9 to 7" (Wave 1's path).
- **FR-D5** Refusals: `{"at": "taken"}`; `at: 40` is `validation_failed`; the rest as FR-T2.
- **FR-D6** The screen passes SC1–SC15. The picked line is dashed rani at full opacity, carried by shape and `aria-pressed` ([07 R-25](07-risks-and-open-questions.md#23-app-design-and-accessibility)).

**Parts.**

| Part | Mark |
|---|---|
| `rules/dots.py` (`box_lines`, `boxes_of`, `replay`, …) | NEW (W2-04) |
| `DotsAndBoxes.tsx`, `boards/DotsBoard.tsx` | NEW (W2-05) |
| `lib/games/dots.ts`: `lineDots`, `lineName`, `lineTarget`, `dotsStep`, `dotsMoveLine`, `dotsTurnLine`, `dotsMoment` | NEW (W2-05) |
| Graph paper for the 300-unit board: `GraphPaper` at `size={300}` | from W2-01 (G-1), shared with Tic-tac-toe. W2-05 doesn't touch `papers.tsx`. |
| Score through `scoredFinish` and the existing `_last_result` score path | EXISTING / from W2-01 |

### 4.4 Drop Four

**Purpose.** Four in a line, the quick competitive one.

**What the two of them see.**
- The cover's rules:
  - "Drop a disc into a column. It falls to the lowest free spot."
  - "Four of yours in a line wins: across, down or slanting."
  - "Fill the board with no line and it's a draw."
- The board follows `mk-four` (585–592): blush paper and ink-ring holes. Discs are filled in the two pens and carry their owner's initial: ink letters on rani, paper letters on ink (Ruling 29).
- Tapping a column shows a ghost disc in your pen above it. A second tap, or "Drop it", sends it.
- A new disc's ring inks and its fill arrives on `INK`. A win inks the line through the disc centres in the winner's pen.
- The finish: "You take it." / "Kavya takes it." / "Nobody takes it.", with the stub line "Drop Four · <day>".
- Columns are named "Column 4, 3 free" or "Column 1, full". The live region says "Kavya dropped into column 4."

**Functional requirements.**
- **FR-4-1** The board is 7 columns × 6 rows. The starter moves first, then moves alternate. A move is a column with room. Refusals: `{"at": "out_of_range"}` for `at > 6`; `{"at": "full"}`.
- **FR-4-2** The game ends on four or more in a line through the last disc (checked across, down, ↗, ↘ in that order; the whole run, ordered by column then row), or at 42 discs (a draw). The line is checked first, so a line made by the 42nd disc is a **win**.
- **FR-4-3** The outcome is `{"winner": id | None, "line": [[col, row], …] | None}`. The Games row shows the winner with no score.
- **FR-4-4** The screen passes SC1–SC15 and "puts an initial on every disc".

**Parts.** `rules/drop_four.py` NEW (W2-06). `DropFour.tsx` and `boards/DropFourBoard.tsx` NEW (W2-07). `lib/games/dropFour.ts` (`columnName`, `dropMoveLine`, `dropFourMoment`) NEW (W2-07). `initialsOf` from W2-01.

### 4.5 Petals

**Purpose.** A word game with a daisy: one of you picks a word for the other, who guesses a letter at a time before the petals fall.

**What the two of them see.**
- The cover's rules:
  - "You pick a word for {name}, one of three on offer."
  - "{name} guesses a letter at a time. Each wrong letter pulls a **petal**."
  - "{name} has to find every letter before all **seven** petals fall."
- **The setter (the starter)** sees three offer cards as a radio group. Each shows the word large, with "campus slang · 5 letters" under it. "Give Kavya this word" confirms. Then the setter watches the blanks fill and the daisy, with the guesser's rings in ink, and lines such as "Kavya tried A. It's in your word."
- **The guesser** sees, as in the prototype screen (1120–1138, CSS 356–368):
  - the hint line, "Kavya picked a word for you · campus slang, 5 letters";
  - the daisy (`dz`, 687–700): seven petals at 51.4°, fallen ones on the ground in rani;
  - the blanks;
  - a 9-column letter grid. Letters send on a **single tap** (Ruling 27). Hits are ringed in your pen; misses are struck and greyed.
  - "Two petals gone, five left";
  - a miss seen live drops one petal (`SPRING.soft` transform, `INK` opacity). With reduced motion it's simply on the ground.
- **The finish:**
  - Found, guesser's view: "You found it." / "You won" / "Petals · 3 left · <day>".
  - Found, setter's view: "Kavya found it." / "Kavya won".
  - Petals gone, guesser's view: "The petals ran out." / "Kavya won" / "Petals".
  - Petals gone, setter's view: "Your word held." / "You won".
  - The word is spelled out, with found letters ringed in the finder's pen.
- **Before the word:** the guesser waits with "Kavya is picking your word…" (live) or "Kavya hasn't picked your word yet." (away).

**Functional requirements.**
- **FR-P1** The server offers three distinct words from the private list. It prefers words in no earlier run's offers, ended runs included (AD-1). They are drawn once at start and stored with their hints (PD-1). An ended Petals word isn't offered again while unseen words remain.
- **FR-P2** Keys and refusals:
  - The setter answers `word` (`word_pick`, choice 0–2). The guesser answers `g1`…`g26` (`letter`, A–Z).
  - Refusals: 425 `not_ready` for a guess before the word; `not_your_part` for the wrong role; `{"letter": "repeated"}`; `{"roundKey": "unknown"}`; and the common ones.
- **FR-P3** A letter reveals every place it appears. The game ends at 7 wrong letters (the setter wins) or when every distinct letter is found (the guesser wins). There is no draw and no score (Ruling 26).
- **FR-P4** Secrecy (AD-3):
  - the offers reach only the setter, only before the pick, only while the run is open;
  - the picked word reaches the guesser only once the run is completed (finished **or** ended);
  - the unpicked offers never reach the guesser.
  The tests cover responses, events, the run fetched after an event, outbox rows and logs ([02 §10.3](02-architecture.md#103-secrecy)).
- **FR-P5** The outcome is `{"winner": id, "found": bool, "wrong": int}`. The Games row shows the winner with no score.
- **FR-P6** The screen passes SC1–SC14. SC15 is N/A: letters send on tap. The offers reuse `moveRadio` (`gameHooks.ts:60-82`). The letters use `gridStep(9, 26)`. Keys are sized in px, their letters undoing Android's text zoom (`useTextScale`, `--unzoom`; 04 §3.9), so they fit at 320 px and at 200% text in Edge and on Android. Hit rings sit on `--paper`, never on muted paper (AD-13).

**Parts.** `rules/petals.py` NEW (W2-08). `Petals.tsx` and `boards/Daisy.tsx` NEW (W2-09). `lib/games/petals.ts` (`petalsLeftLine`, `hintLine`, `keyName`, `petalsGuessLine`, `petalsFinish`, `petalsMoment`) NEW (W2-09). `moveRadio` EXISTING.

### 4.6 Rough Sketch

**Purpose.** A shared drawing game: one draws a campus thing in sixty seconds, the other watches it come together and guesses. Nobody wins. It's the game the two of you play *together*.

**What the two of them see.**
- The cover's rules:
  - "You get a word and **sixty seconds** to draw it."
  - "{name} watches it come together, then has **three guesses**."
  - "Plurals count. The spelling has to be right."
- **The drawer (the starter)** sees the word and one square blush sheet. Strokes are 6 units wide with round caps, in your pen.
  - The first touch starts the 60 s, an explicit act (Ruling 19). The header's aside counts down ("42s").
  - At 600 points the pad stops with "That's all the ink."
  - At 60 s it stops with "Time's up. Send it when you're ready." Nothing sends by itself (AD-15).
  - "Clear" empties the sheet and resets the clock. "Send it" sends the drawing once.
  - A drawing not sent isn't kept: leaving the screen loses it ([07 OQ-4](07-risks-and-open-questions.md#oq-4--a-drawing-that-wasnt-sent)).
- **The guesser** waits with "Kavya is drawing…" (live) or "Kavya hasn't drawn yet. You guess once they send it." (away). Once the drawing arrives it replays at its own pace, with "Skip". After the first guess it is shown drawn, with "Watch it again" (Ruling 30). Then:
  - a 16 px "Your guess" field and a "Guess" pill;
  - "2 guesses left";
  - lines such as "Not it. Two guesses left.";
  - the drawer sees "Kavya guessed chai. Not it."
- **The finish:**
  - Guessed: "You got it." / "Kavya got it.", stub "Got it", "Rough Sketch · Samosa in 2 guesses · <day>".
  - Not guessed: "The word was samosa." / "Not this time" / "Rough Sketch · Samosa".
  - The drawing is shown with the word.
  - The Games row shows "Played N times" and **no** last-result line (Ruling 26).
- **Rematch:** whoever starts the next game draws, so the roles swap when the other person starts it (Ruling 25).

**Functional requirements.**
- **FR-S1** The server draws the word from the private list. It prefers words in no earlier run, ended included (AD-1). When none remain, it draws from any word.
- **FR-S2** The drawer sends one `sketch` answer: every stroke with `[x, y, t]` points. Limits (field `strokes`), checked in order: `too_many_points` (over 600 total), `out_of_bounds` (outside 0–1000), `time` (negative, decreasing, or over 60,000 ms), `too_large` (over 24 KB). Nothing is stored on a refusal. Schema refusals are `validation_failed`.
- **FR-S3** The guesser answers `g1`–`g3` (`word_guess`, 1–40 characters after trimming). A guess before the drawing is 425 `not_ready`. A guess matches after folding (NFKD, accents dropped, casefolded, a–z only), with plurals `s` / `es` / `y`→`ies` accepted. A right guess or the third miss ends it.
- **FR-S4** Strokes appear only in the single run's own responses. The run list, the Duo snapshot and every realtime payload carry `strokes: null, hasDrawing: true` (Ruling 32, AD-5). A listed view of a 600-point drawing is under 2 KB.
- **FR-S5** The app never loses a loaded drawing (AD-6). A copy that arrives without strokes is fetched once with `refresh()`, showing "Opening the drawing…" meanwhile, and `Problem` with Try again if it fails. A reconnect mid-game keeps the drawing.
- **FR-S6** The word reaches the guesser only once the run is completed, finished or ended (AD-3). The outcome is `{"guessed": bool, "tries": int}`, with no `winner` key.
- **FR-S7** The screen passes SC1–SC14. SC10 applies to the guess field and "Watch it again". The pad is pointer-only. SC15 is N/A. Every sheet has `viewBox="0 0 1000 1000"` and no `preserveAspectRatio="none"`.

**Parts.**

| Part | Mark |
|---|---|
| `rules/sketch.py` (`SketchLimits`, `check_strokes`, `fold`, `matches`, …) | NEW (W2-10) |
| `RoughSketch.tsx`, `boards/SketchPad.tsx` (`SketchPad`, `SketchView`) | NEW (W2-11) |
| `lib/games/sketch.ts` (`REPLAY_GAP_MS`, `replayPlan`, `strokePath`, `sentenceWord`, `sketchGuessLine`, `sketchFinish`, `sketchMoment`) | NEW (W2-11) |
| `listed` plumbing, the stroke merge rule, the `refresh` error rule | from W2-01 (AD-5, AD-6, PD-4) |
| `useRun().refresh()` | EXISTING (hardening) |

---

## 5. Stages and gates

Branching (AD-16, C-2, C-6):
- Create `duo-wave2` from `main` if `main` contains `f68d92d` and this version of the package (`docs/03-engineering/plans/duo-wave2/`), otherwise from `duo-wave1-hardening` (README, "Before you start"). Either way `docs/03-engineering/plans/duo-wave2/` is tracked, so every worktree has it from git.
- W2-01 commits directly on `duo-wave2`, in the main checkout. There is no W2-01 branch and no merge (C-2).
- After Gate 1, each lane runs in its own git worktree outside the repo folder (`C:/Users/abhay/Desktop/AI/cc-w2-<lane>`), on branch `duo-w2-<lane>` cut from `duo-wave2`.
- `06-execution-checklist.md` §2 has the exact commands, and §4 the full gate checklists.
- Nothing is pushed or merged to `main` without the product owner (`00-ground-rules.md` §5).

### Stage 1 — Foundation (W2-01, alone)

One builder, main checkout, two commits on `duo-wave2`:
1. backend: `feat(duo): wave 2 kinds, content, DTOs and turn engine` (with `openapi.json`);
2. app: `feat(duo): wave 2 types, catalogue, marks and shared turn parts` (with `schema.gen.ts`).

Between the two commits exactly one test is red, `test_each_activitys_room_is_the_apps`, and the `api:types` diff would fail. That is the documented exception (B-1, C-4; `00-ground-rules.md` §5). Gate 1 is checked after the app commit.

**Gate 1** (every item, with output in the task report; the full list is `06-execution-checklist.md` §4.1):
- [ ] Backend:
  - the slice `pytest tests/activities tests/rooms tests/realtime tests/db/test_migrations.py -q`, then the **full** suite `pytest -q`, green on the main checkout's own test database (C-5);
  - `mypy app tests scripts migrations`, `ruff check .`, `ruff format --check .` clean;
  - `alembic upgrade head`, `alembic downgrade -1`, `alembic upgrade head` succeed against `campus_crush_test`, with `DATABASE_URL` set to it explicitly, never the development database `backend/.env` names (B-3; the commands are in `03-backend-guide.md` §7.3).
- [ ] `scripts/export_openapi.py` and `npm run api:types` re-run. `git diff --exit-code` on `backend/openapi/openapi.json` and `frontend/src/services/api/schema.gen.ts` is clean after committing.
- [ ] Frontend: `npx vitest run` (full), `npx tsc -b` and `npm run lint` clean. The Wave 1 finish tests pass unchanged.
- [ ] The full e2e, `npm run test:e2e`, green (C-5).
- [ ] Wave 1's five games and the Games screen look and behave unchanged in the real app in Edge at 390×844.
- [ ] The five stub kinds are `available: false`, and none of their stub screens calls `useRun`.
- [ ] Reviewed. W2-01's two commits are on `duo-wave2` (C-2).

### Stage 2 — Five lanes in parallel

| Game | Rules | Screen | Worktree / branch | Test DB / Redis | Harness port (C-1) |
|---|---|---|---|---|---|
| Tic-tac-toe | W2-02 | W2-03 | `cc-w2-ttt` / `duo-w2-ttt` | `campus_crush_test_ttt` / 6 | 5290 |
| Dots & Boxes | W2-04 | W2-05 | `cc-w2-dots` / `duo-w2-dots` | `campus_crush_test_dots` / 7 | 5291 |
| Drop Four | W2-06 | W2-07 | `cc-w2-four` / `duo-w2-four` | `campus_crush_test_four` / 8 | 5292 |
| Petals | W2-08 | W2-09 | `cc-w2-petals` / `duo-w2-petals` | `campus_crush_test_petals` / 9 | 5293 |
| Rough Sketch | W2-10 | W2-11 | `cc-w2-sketch` / `duo-w2-sketch` | `campus_crush_test_sketch` / 10 | 5294 |

Lane rules:
- Lanes run backend tools through the main checkout's interpreter (`backend/.venv/Scripts/python.exe -m …`), never `uv run`, because a worktree has no `.venv`. Each lane uses its own database and Redis index (`00-ground-rules.md` §7).
- Lanes run only their slice (`pytest tests/activities -q`, the full `npx vitest run`), never the full backend suite or e2e: the S3 test bucket is shared (C-5, `07-risks-and-open-questions.md` U-2).
- Lanes start no API and no e2e run. The one server a lane starts is Vite, serving its **harness page** on the lane's port: a small scratch page under the lane's own scratchpad that renders the lane's screen with fixture runs and a mocked `useRun`, with no API or database. That is where a lane looks at its screen in Edge (C-1; `05-testing-and-qa.md` §7.5).
- A lane that needs a change to a file it doesn't own (§8) stops and reports.

**Gate 2a** (per lane, in its worktree, before its merge; full list `06-execution-checklist.md` §4.2):
- [ ] Rules task: the lane's `pytest tests/activities -q`, `mypy`, `ruff check`, `ruff format --check` green on its own database. Committed.
- [ ] Screen task: full `npx vitest run`, `npx tsc -b`, `npm run lint` green. SC1–SC15 written and passing, or marked N/A where `05-testing-and-qa.md` says so. `available: true` flipped last. Committed.
- [ ] The screen looked at on the harness page in Edge at 390×844, 320×568 and 200% root text, with motion scrubbed and reduced motion checked (C-1).
- [ ] `git diff duo-wave2...duo-w2-<lane> --stat` touches only the lane's files (§8).

### Stage 3 — Merge and verification (W2-12)

The coordinator merges each lane into `duo-wave2` with `git merge --no-ff duo-w2-<lane>`, in any order. Recommended: Tic-tac-toe first, since the e2e spec needs it. No conflicts are expected by construction: the five `available` flips are single-line hunks.

**Gate 2b** (per lane, in the main checkout, after its merge and before the next; full list `06-execution-checklist.md` §4.3):
- [ ] `pytest tests/activities -q`, then the **full** backend suite `pytest -q` (C-5), never while another pytest session runs on that database.
- [ ] `npx tsc -b` and the full `npx vitest run`; `npm run build` and `npm run check:bundle`.
- [ ] The merged game looked at in the real app in Edge with two students: its cover, a game to the finish, End game (C-1).

**Gate 3** (the wave is done only when all hold):
- [ ] The full backend suite is green (15–30 min, run in the background, never interrupted). `mypy`, `ruff check` and `ruff format --check` are clean.
- [ ] `npm run lint && npx tsc -b && npx vitest run && npm run build` are green. `npm run check:bundle` passes (it loads every lazy chunk, five new ones included; `ci.yml:182-185`). The OpenAPI and `api:types` diffs are clean (`ci.yml:115-118, :169-172`).
- [ ] e2e:
  - the new "two students play Tic-tac-toe to the end" spec, with `browserErrors.allowStatus(409)` if it exercises a retry (AD-12);
  - `games.spec.ts`, `activities.spec.ts`, `rooms.spec.ts` and `realtime.spec.ts`, all green (the sign-up and onboarding specs' camera failure on this machine is known and left to CI: `05-testing-and-qa.md` §1.5).
- [ ] Motion scrubbed frame by frame at 390×844 and 320×568, and the reduced-motion run checked. A 4× CPU-throttled trace shows no frame over 50 ms (`05-testing-and-qa.md`).
- [ ] Every new game played in Edge at phone size and at 200% root text, including a reconnect mid-Rough Sketch (the drawing stays).
- [ ] A whole-wave code review (one reviewer per lane plus one for W2-01). Every Critical and Important finding is fixed in the owning lane's files.
- [ ] The ledger is updated. The worktrees and lane databases are removed.

## 6. Dependency graph

```mermaid
graph LR
  B["Baseline f68d92d<br/>(duo-wave1-hardening or main)"] --> F["W2-01 Foundation"]
  F --> G1{{"Gate 1: W2-01's commits on duo-wave2"}}
  G1 --> T2["W2-02 TTT rules"] --> T3["W2-03 TTT screen"]
  G1 --> D4["W2-04 D&B rules"] --> D5["W2-05 D&B screen"]
  G1 --> F6["W2-06 Drop Four rules"] --> F7["W2-07 Drop Four screen"]
  G1 --> P8["W2-08 Petals rules"] --> P9["W2-09 Petals screen"]
  G1 --> S10["W2-10 Sketch rules"] --> S11["W2-11 Sketch screen"]
  T3 --> V["W2-12 Merge + verification"]
  D5 --> V
  F7 --> V
  P9 --> V
  S11 --> V
```

As text:
- W2-01 depends on the baseline only.
- Every W2-0N with N even (02, 04, 06, 08, 10) depends on Gate 1.
- Each screen task depends on its own lane's rules task: W2-03 on W2-02, W2-05 on W2-04, W2-07 on W2-06, W2-09 on W2-08, W2-11 on W2-10.
- W2-12 depends on all ten lane tasks.
- No lane depends on another lane.

## 7. Order inside each lane

**Rules task** (W2-02, -04, -06, -08, -10):
1. Write the pure tests first: replay, ids and limits, with the old plan's vectors (`05-testing-and-qa.md`). See them fail with `NotImplementedError`.
2. Write the API tests: turn order, refusals in the order of [02 §5.5](02-architecture.md#55-errors), retry and reuse, the two-device race, the finish, the ended run, the summary, the moment, plus each lane's AD tests:
   - W2-02: an ended run still swaps X (AD-1);
   - W2-08: an ended word isn't offered again; the secrecy scan (AD-3);
   - W2-10: the listed size test (AD-5); the secrecy scan.
3. Implement the pure functions, then `new_content`, `clean`, `mover`, `finished`, `outcome`, `view`.
4. Run the lane's slice, mypy and ruff. Commit `feat(activities): <Game>`.

**Screen task** (W2-03, -05, -07, -09, -11):
1. `lib/games/<game>.ts` words, with tests first.
2. The board (`boards/…`), with every mark mounted undrawn (AD-10).
3. The screen, through the SC tests. `useRun` is mocked as `StonePaperScissors.test.tsx:16-25` does, with `refresh` added.
4. Look at the screen on the lane's harness page in Edge (C-1; `05-testing-and-qa.md` §7.5).
5. Flip `available: true` in `config/activities.ts`. This is the lane's only line in that file.
6. Run the full vitest, tsc and lint. Commit `feat(duo): <Game> screen`.

## 8. File ownership

A task may change only the files in its row. Shared files belong to W2-01. Paths are under `backend/` or `frontend/src/` unless written in full.

| Task | Owns (creates or modifies) | Tests it owns |
|---|---|---|
| **W2-01** | `app/db/enums.py`; `migrations/versions/20261121_0036_duo_games_wave2.py`; `app/modules/rooms/invitations.py`; `app/modules/activities/{content.json, content.py, private_content.json, schemas.py, service.py, summary.py}`; `app/modules/activities/rules/{__init__.py, classic.py, sealed.py, views.py, outcome.py, turns.py}`; the stubs `rules/{ttt,dots,drop_four,petals,sketch}.py`; `app/modules/realtime/publisher.py`; `backend/openapi/openapi.json`; `types/duo.ts`; `services/activities/HttpActivityService.ts`; `services/api/schema.gen.ts`; `data/duoActivities.{json,ts}`; `config/{activities,games}.ts`; `lib/games/{moves,results,turns}.ts`; placeholders `lib/games/{ttt,dots,dropFour,petals,sketch}.ts`; `state/duo/activities.ts`; `components/duo/activities/{useRun.ts, gameParts.tsx, answered.ts, finishSeen.ts, useTurnMove.ts, StonePaperScissors.tsx, NameGame.tsx, BookCricket.tsx, SealedRoundsGame.tsx}`; stub screens `components/duo/activities/{TicTacToe,DotsAndBoxes,DropFour,Petals,RoughSketch}.tsx`; `components/duo/games/{tilt.ts, boards/rovingFocus.ts, marks/index.ts, marks/papers.tsx, marks/{TicTacToe,DotsAndBoxes,DropFour,Petals,RoughSketch}.tsx}` (`papers.tsx`: G-1); `lib/motion.ts` (G-4); `components/duo/icons.ts`; `pages/duo/DuoActivity.tsx` | `tests/activities/{conftest.py, test_kinds.py, test_content.py, test_turns.py, test_games_summary.py, test_run_list.py}`; `tests/realtime/test_activity_events.py` (the listed event); `services/activities/HttpActivityService.test.ts`; `lib/games/{turns,results,catalogue}.test.ts`; `lib/duoRecommendations.test.ts`; `lib/duo.test.ts`; `lib/palette.test.ts`; `state/duo/activities.test.ts`; `pages/duo/DuoActivity.test.tsx`; `components/duo/activities/{useRun,useTurnMove,GameFinish}.test.tsx`; `components/duo/games/boards/rovingFocus.test.tsx` |
| **W2-02** | `app/modules/activities/rules/ttt.py` | `tests/activities/test_ttt.py` |
| **W2-03** | `components/duo/activities/TicTacToe.tsx`; `components/duo/games/boards/TicTacToeBoard.tsx`; `lib/games/ttt.ts`; the `available` line of `tic_tac_toe` in `config/activities.ts` | `TicTacToe.test.tsx`; `lib/games/ttt.test.ts` |
| **W2-04** | `rules/dots.py` | `tests/activities/test_dots.py` |
| **W2-05** | `DotsAndBoxes.tsx`; `boards/DotsBoard.tsx`; `lib/games/dots.ts`; `dots_and_boxes.available` | `DotsAndBoxes.test.tsx`; `dots.test.ts` |
| **W2-06** | `rules/drop_four.py` | `tests/activities/test_drop_four.py` |
| **W2-07** | `DropFour.tsx`; `boards/DropFourBoard.tsx`; `lib/games/dropFour.ts`; `drop_four.available` | `DropFour.test.tsx`; `dropFour.test.ts` |
| **W2-08** | `rules/petals.py` | `tests/activities/test_petals.py` |
| **W2-09** | `Petals.tsx`; `boards/Daisy.tsx`; `lib/games/petals.ts`; `petals.available` | `Petals.test.tsx`; `petals.test.ts` |
| **W2-10** | `rules/sketch.py` | `tests/activities/test_sketch.py` |
| **W2-11** | `RoughSketch.tsx`; `boards/SketchPad.tsx`; `lib/games/sketch.ts`; `rough_sketch.available` | `RoughSketch.test.tsx`; `SketchPad.test.tsx`; `sketch.test.ts` |
| **W2-12** | `frontend/e2e/games.spec.ts`; fixes only in the owning lane's files (or W2-01's, for a shared file) | the e2e specs |

Fifteen of W2-01's files pass to the lanes at Gate 1: the five `rules/<game>.py` stubs, the five stub screens and the five `lib/games/<game>.ts` placeholders. Each belongs to its lane's row above from then on, and W2-01's row stops covering it (`06-execution-checklist.md` W2-12 step 2 calls these "the fifteen"). `state/duo/activities.ts` calls into `lib/games/<game>.ts`, so no lane edits that file. `config/activities.ts` stays W2-01's except each lane's own `available` line. No other file is owned by two tasks.
