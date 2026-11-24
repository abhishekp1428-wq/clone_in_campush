# 07 — Risks and open questions

Read before you start, and again whenever something is unclear. It has:
- §2, every known risk, with its mitigation and owning task;
- §3, the questions this package leaves to the product owner, each with a recommended default;
- §4, an item outside Wave 2 recorded for the product owner;
- §5, what is still unknown;
- §6, where this package refines an architect's decision;
- §7, the architect's rulings of 2026-11-23 (G-n, B-n, C-n), which every document applies.

Decisions are cited as AD-n (the architect's, [02 §2.1](02-architecture.md#21-the-architects-decisions)), PD-n ([02 §2.2](02-architecture.md#22-package-decisions)), FD-n ([04 §12](04-frontend-guide.md#12-decisions-this-guide-makes-gaps-and-unknowns)) and G-n / B-n / C-n (§7). "B3" without a hyphen is a hardening commit ([02 §1](02-architecture.md#1-baseline-and-scope)), not ruling B-3. Line references are at the baseline `f68d92d`.

---

## 1. How to use this document

- **A risk** is something that can go wrong even when you follow the package. Its mitigation is part of the owning task's definition of done. If you see a mitigation fail, stop and report it (`00-ground-rules.md` §6).
- **An open question** is a choice the spec, the ADs and the old plan's confirmed decisions leave open. Each has a recommended default.
  - **Safe and reversible = yes:** build the default, name the question in your task report, and carry on.
  - **No:** stop that task and move to the next independent one.
  - Never invent an answer to a question that isn't listed here. Add it to your report instead (`00-ground-rules.md` §6.3).
- Likelihood (L) and impact (I) are H (high), M (medium) or L (low).

---

## 2. Risk register

### 2.1 What Wave 2 could break in Wave 1, and in the shared machinery

| ID | Risk | L / I | Mitigation | Owner |
|---|---|---|---|---|
| R-01 | **A dispatch line missing or misplaced** for a new kind fails in different ways: `KeyError` at `round_keys` (`rules/common.py:139`), at `views.py:327` or at `sealed.status_of` (`:89`); `sealed.complete` silently `False` (the game never ends); `_new_content` silently `{}` (`service.py:273`). A failing view 500s every single-run call. | M / H | Every entry in [02 §9](02-architecture.md#9-integration-with-wave-1) goes in during W2-01, each before the kind's `round_keys` lookup. The five stubs `raise NotImplementedError`, so nothing fails silently. The run list already survives one bad view (AD-2, EXISTING). Each lane's API tests run start → every move → finish → summary → moment. | W2-01; each rules task |
| R-02 | **0036's CHECK lists drift.** A Wave 1 value missing from `_BEFORE`, or `song_loved` / `movie_night` dropped from the moment list, fails the CHECK's creation on existing rows, or refuses inserts later. `alembic check` doesn't compare CHECK contents (`migrations/env.py:69-70`), and `migrations/versions` isn't linted or typed. | M / H | `_BEFORE` = 0035's `_AFTER` verbatim ([02 §7](02-architecture.md#7-database)). The EXISTING `test_each_kind_check_in_the_database_allows_exactly_its_enum` and `test_a_run_of_every_kind_can_be_stored` (AD-4) catch drift. Up, down, up in Gate 1. | W2-01 |
| R-03 | **A kind in `ActivityKind` but not in `MomentKind`** raises `ValueError` at completion (`service.py:335-339`). | L / H | Both enums in the same commit. The CHECK test covers both enums. Each lane's finish test asserts exactly one moment. | W2-01 |
| R-04 | **`_last_result` changes Wave 1's results**, or Rough Sketch reads as a draw. | M / M | Key on `"winner" in outcome`, never truthiness. An outcome with a score keeps today's path byte-identical (`tests/activities/test_games_summary.py:44-72` unchanged). Rough Sketch's outcome has no `winner` key (Ruling 26). | W2-01, W2-10 |
| R-05 | **A kind missing from `ACTIVITY_ROOM`.** This is a clean refusal now (B3, EXISTING), but the game couldn't be invited to or show presence. | L / M | W2-01 adds all five. `tests/rooms/test_invitations.py:27` `test_each_activitys_room_is_the_apps` compares with the app's config. | W2-01 |
| R-06 | **A new kind added to `SINGLE_ROUND`, `SEALED_ROUND_KINDS`, `CHOICE_KINDS` or the `rounds_reveal` tuple** (`service.py:435-446`) would make it go READY or emit per-round `revealed` events. | L / H | Forbidden by [02 §2.3](02-architecture.md#23-structural-decisions). A W2-01 test asserts the five are in none of those collections. | W2-01 |
| R-07 | **Content parity.** A new section with a `"starter"` key is caught by `test_no_opener_repeats_across_the_whole_package` (`test_content.py:229-248`). A one-sided edit breaks parity. | L / L | The two public sections hold numbers only, copied byte-for-byte to both files. | W2-01 |
| R-08 | **A malformed `private_content.json` stops the API from importing.** `PRIVATE` loads at import, and `campus/games.py:47` imports `content` too, so the Campus feed wouldn't boot either. | L / H | `load_private` raises `ValueError` naming the file and the entry. `test_private_words_are_well_formed` runs in CI before any deploy. The file ships with `app/` (`backend/Dockerfile:21`). | W2-01 |
| R-09 | **`GameFinish` loses `runId` or `onTalk`**, breaking Ruling 31's seen-marking and Ruling 34's Talk about it for every game (frontend S4/S5). | M / H | AD-7 keeps both. Four call sites, including `SealedRoundsGame.tsx:126-138` ([02 §6](02-architecture.md#6-the-finish)). `SealedRoundsGame.test.tsx`, `DuoActivity.test.tsx` "(Ruling 31)" and the SPS / NPAT / Book Cricket finish tests pass unchanged. | W2-01 |
| R-10 | **Wave 1 test pins break** when the new kinds open: `catalogue.test.ts:16`, `duoRecommendations.test.ts:94-101`. `duoRecommendations.test.ts:71-79` stays green only while the new kinds come after `book_cricket`. The unknown-kind fixtures and GamesIndex "7" are already fixed (AD-8, EXISTING). | H / M | W2-01 rewrites both tests to hold whichever games are open (AD-8). `GAME_GROUPS`' play order keeps the five after `book_cricket`. | W2-01 |
| R-11 | **A stub kind is reachable before its lane merges.** `DuoActivity` ignores `available` (`pages/duo/DuoActivity.tsx:73-79`), and a started run would hit a `NotImplementedError` stub (500). | L / M | Stub screens never call `useRun`. `available: false`. `duo-wave2` never reaches `main` before Gate 3 (AD-16). | W2-01 |
| R-12 | **The "Just play" group grows from 3 to 8**, changing the Tonight's pick rotation and the home rail order (`frontend/src/pages/duo/DuoHome.tsx:134-143`). | H / L | Intended: new unplayed games become suggestions. The tests are made independent of the count (R-10). | W2-01 |
| R-13 | **PD-3 changes realtime failure behaviour for Wave 1 kinds.** A view that fails during an event now skips that member (logged) instead of raising and retrying the outbox message. | L / L | Retrying a deterministic view failure never helped. The member catches up on the next load. Tested with a monkeypatched failing view. | W2-01 |

### 2.2 Rules, validation and secrecy

| ID | Risk | L / I | Mitigation | Owner |
|---|---|---|---|---|
| R-14 | **A retry is replayed instead of compared**, so a reused command id with another cell, letter or drawing passes as a 200 (the old plan's I5). | M / H | Each `clean` returns what *this* body would store for a stored key ([02 §5.5](02-architecture.md#55-errors)). `test_turns.py` `test_a_retried_move_is_compared_not_replayed`; `test_ttt_reused_command_id_for_another_cell_is_refused` and its equivalent in every rules task. | W2-01; each rules task |
| R-15 | **A retry on a completed run raises** instead of comparing. The retry check runs before `run_closed` (`service.py:393-413`). | M / M | The stored-key branch comes before the turn and role checks in every `clean`. Each rules task tests a retry of the final move after the game ended. | each rules task |
| R-16 | **The other member's stale key reaches `clean`.** `already_answered` is per (member, key). | M / M | `clean_move` refuses `not_your_part` or `roundKey: unknown`. `test_ttt_refusals` sends Bob `m3` with one move made. | W2-01, W2-02 |
| R-17 | **The shared schema bound `at` 0–39 lets an off-board move through.** | M / H | `problem(at)` bounds each board: Tic-tac-toe `at > 8`, Drop Four `at > 6` → `{"at": "out_of_range"}`. | W2-02, W2-06 |
| R-18 | **Tests expect the wrong code for schema refusals.** `at: 40`, `letter: "a"`, a two-number point, `strokes: []` and 601 points in a stroke are 422 `validation_failed`, not `answer_invalid` (backend M8). | M / L | The code table in [02 §5.5](02-architecture.md#55-errors). | each rules task |
| R-19 | **The Petals or Rough Sketch word leaks to the guesser** through a response, the list, a socket event (`activity:started` carries the guesser's view), the run fetched after an event, an outbox row, the summary or a log line. | M / H | AD-3. The view rules in [02 §10.3](02-architecture.md#103-secrecy). Tests mirror `tests/activities/test_sealed.py:59-159` and `test_activities.py:502-522`: every channel, the casefolded words, captured DEBUG logs. | W2-08, W2-10 |
| R-20 | **Words sit in plaintext `run.content`**, commented "Never an answer" (`models/activities.py:70-71`). | — / L | AD-3 accepts it: the offers and the sketch word are server-chosen app content, not user data. Nothing serializes `content`. The setter's picked word is stored as an encrypted answer. Database readers are the only exposure. | W2-08, W2-10 |
| R-21 | **End game becomes "show me the answer"**, and the shown word comes back next game, because the shared `earlier` excludes ended runs (backend M1). | H / M | AD-1 and PD-5: `_earlier_of_kind` includes ended runs. Tests: an ended Petals word isn't offered again while unseen words remain; an ended Tic-tac-toe still swaps X. | W2-01, W2-02, W2-08, W2-10 |
| R-22 | **A Petals word removed from the private list breaks every view of its runs** (`KeyError` in the hint lookup; backend M2). | L / M | PD-1: offers are stored with their hints. Views never read the private list. | W2-08 |
| R-23 | **Rough Sketch timestamps come from the phone.** The server can check only that `t` is monotonic and ≤ 60,000 ms. | — / L | AD-15 accepts it: a late or slow drawing is still a drawing. | W2-10 |
| R-24 | **A huge `SketchAnswer` is parsed before the rules refuse it.** The schema allows 600 × 600 points; only the 1 MiB body cap (`core/config.py:110`) and `ANSWER_LIMIT` bound it. | L / L | Accepted. The rules refuse anything over 600 total points before storing (`test_sketch_refuses_a_drawing_over_the_limits`). | W2-10 |

### 2.3 App, design and accessibility

| ID | Risk | L / I | Mitigation | Owner |
|---|---|---|---|---|
| R-25 | **Pen contrast on paper.** The prototype's picked Dots & Boxes line is rani at 0.6 opacity, below 3:1 on paper. Rani on muted paper is 2.82:1 (pinned never-use, AD-13). | H / M | The spec's "WCAG 2.2 AA throughout" outranks the prototype: the picked line is dashed rani at **full** opacity (3.30:1), carried also by its dashes and `aria-pressed`. No board draws rani on muted paper; Petals' hit rings sit on `--paper`. New colour pairs go in `palette.test.ts` in W2-01, and a lane needing another stops and reports. | W2-01, W2-05, W2-09 |
| R-26 | **Petals keys** are about 28 px wide at 320 px (≥ 24 px, < 44 px), and their letters overflow at 200% text (frontend M19). | H / M | Key letters sized in px and undone against Android's text zoom (`useTextScale`, `calc(15px*var(--unzoom,1))`), as `Book.tsx:46-57` does ([04 §3.9](04-frontend-guide.md#39-200-text-reduced-motion-and-the-android-shell)). Plain px is not enough: Android's 200% doubles px text too (R-42). Checked at 320×568 and 200% in Gate 3. | W2-09 |
| R-27 | **The drawer's pad is pointer-only**, so a keyboard or screen-reader student can't draw. | — / M | The old plan's controller ruling. Freehand drawing depends on the path of the pointer, which WCAG 2.1.1 exempts. The guesser's side (replay, Skip, Watch it again, the guess field) is fully keyboard- and screen-reader-accessible (SC10 applies there). Send it and Clear are real buttons. | W2-11 |
| R-28 | **SVG `role="button"` line targets** (Dots & Boxes) render focus inconsistently, and Space scrolls the page. | M / M | Draw an explicit focus stroke. `preventDefault` on Space. | W2-05 |
| R-29 | **Ink never plays, or plays on reload.** `InkPath` animates only on a false→true flip of `drawn` while mounted (`InkPath.tsx:41-59`). Also UNKNOWN (U-1): whether framer-motion 14 routes its opacity tweens through a test-defined `Element.prototype.animate`, which would inflate SC5/SC6 counts. | H / M | AD-10: every possible mark mounted from the start, undrawn. In tests, filter `animate` spy calls by `strokeDashoffset` keyframes, as `components/motion/motion.test.tsx:50-61` does. | each screen task |
| R-30 | **Rough Sketch frame cost.** The "42s" aside re-renders the screen each second; a replay could schedule up to 600 stroke animations at once; a stroke rendered through React state stutters; `useRun.answer` stringifies about 19 KB for its command key (acceptable). | M / M | Write the live stroke's `d` to the DOM. Isolate the seconds counter in its own component, or memoise the pad. Chain the replay strokes. The Gate 3 trace includes a 600-point drawing and its replay. | W2-11, W2-12 |
| R-31 | **Every move re-renders the Duo subtree.** `useRun` reads `duo.runs`, and `DuoLayout`'s `activityKey` marks seen on each status flip (`DuoLayout.tsx:86-91`). Each move brings a POST response plus an event GET on both devices. | M / M | Memoise cells, lines and holes. Fixed `viewBox`, no per-cell ResizeObserver. No framer `layout` / `drag`. The Gate 3 trace covers ten Dots & Boxes moves arriving live. | each screen task, W2-12 |
| R-32 | **`initialsOf` gets "You"** (`me.name` falls back to "You", `duoContext.ts:36-38`) or full names ("Alice Rao"). | M / L | The W2-01 tests include a "You" input and full names. The two initials are never equal. | W2-01 |
| R-33 | **The quiet `refresh()` never clears its own failure.** After "Try again" loads the drawing, the stale error would stay above the Guess pill (`useRun.ts:188-197`). | H / M | PD-4: `refresh` clears an error its own earlier failure set, on its next success. It never clears a failed answer's error. The EXISTING tests at `useRun.test.tsx:355-385` stay green, plus a new test. | W2-01 |
| R-34 | **A loaded drawing is lost.** `withServerRun` drops equal versions (`state/duo/activities.ts:149-151`), so a strokes-bearing copy at the list's version would be discarded, and "Opening the drawing…" would never end (frontend M3). | H / H | AD-6: the carry-over and equal-version rules ([02 §8.2](02-architecture.md#82-the-merge-rule-withserverrun)) and their five tests. A reconnect mid-Rough Sketch is checked in Gate 3. | W2-01, W2-11 |
| R-35 | **The new screens cover only part of the prototype.** Rough Sketch has no prototype screen. Tic-tac-toe and Drop Four have marks only. | M / M | `04-frontend-guide.md` gives their layout in the same language (D&B's layout, `mk-*` marks, states 1187–1223, finish 1166–1185). Gate 3's design review. | W2-03, W2-07, W2-11 |
| R-36 | **Prototype and spec details differ.** The prototype's D&B turn line "Kavya played last night at 11:58" (1114) differs from `turnLine`'s `formatTimeAgo` words. Its rail labels Tic-tac-toe "Turn by turn" (880), where the spec says live or turns. Its Games row shows a live score "You 3 · Kavya 2" (992), which `GameRow` doesn't have. | — / L | The old plan's `turnLine` words stand. `plays: "both"` per the spec. `GameRow` is unchanged (`00-ground-rules.md` §2.3), so there is no live score in the row. | W2-01 |
| R-42 | **200% text on Android.** Android's text size is the WebView's text zoom: at 200% it doubles every HTML font (px, `vw` and `cqw` too) but never changes the rem a container query reads, so a rem container query never fires and a layout meant to stack splits words mid-word. The emulator check at `1658067` found this on the NPAT sheet, the masthead and Hang out. Edge's root-200% check can't show it. A display line that holds a long name (the finish heading, "Pick a word for Kavya.") can still be wider than the column at twice its size. | H / M | `useNarrowerThanText` / `useMeasured` / `useTextScale` ([04 §3.9](04-frontend-guide.md#39-200-text-reduced-motion-and-the-android-shell)), never a rem container query; Wave 1 now does the same. Unit tests at `layOut(width, 32)`. A single word too long at 200% breaks only as a last resort (`WRAP_WORDS`); if a screen shows one split, fit it as `MastName` does rather than adding a breakpoint. The optional Android check at Gate 3 (05 §7.4). | each screen task, W2-12 |

### 2.4 Tests, CI and environment

| ID | Risk | L / I | Mitigation | Owner |
|---|---|---|---|---|
| R-37 | **Locale-formatted dates in new tests.** `formatShortDate` uses the default locale (`lib/date.ts:50-53`): "21 Nov" in en-IN, "Nov 21" in en-US. | M / M | AD-11 (EXISTING rule): compute with `formatShortDate`, or assert the date-free part. e2e regexes accept either order. | every task |
| R-38 | **The e2e fixture fails a spec on any console error**, including an expected 409 from a retry or a two-browser race (`e2e/support/test.ts:44-71`). | M / M | AD-12: `browserErrors.allowStatus(409)` in the spec that exercises it. | W2-12 |
| R-39 | **CI checks the old plan skipped**: `npm run check:bundle` (every lazy chunk; `ci.yml:182-185`), the OpenAPI diff (`ci.yml:115-118`) and the `api:types` diff (`:169-172`). | M / M | Part of Gates 1 and 3 (`01-blueprint.md` §5). | W2-01, W2-12 |
| R-40 | **Two pytest sessions on one database** corrupt each other. Redis indexes can collide. | M / H | Each lane has its own database and Redis index 6–10. The main checkout never runs pytest on `campus_crush_test` while a full suite runs. Indexes 11–15 are left alone: 15 pytest, 14 e2e, 13 QA rig, 12 a Wave 1 sweep (12 and 13 known from the ledger only). | coordinator |
| R-41 | **The baseline moves under Wave 2.** It already moved once: the package was written against `1658067` (e2e 32/32, five of them passing only when rerun alone under load), and is now updated to `f68d92d`, which adds the log policy and the Android fixes and is not yet on `main`. At `f68d92d` the Duo, games, rooms and realtime e2e specs pass; the sign-up and onboarding specs fail on this machine only, because Edge's synthetic camera track ends mid-flow (`NotFoundError`), and they fail the same way on `1658067`. | M / M | Before W2-01: `git merge-base --is-ancestor f68d92d HEAD` exits 0. Gate 1's full e2e re-confirms the baseline; the camera specs are recorded and left to CI (05 §1.5). If `duo-wave1-hardening` changes again before it merges, stop and ask whether to rebase `duo-wave2`. | W2-01 (pre-check) |

---

## 3. Open questions for the product owner

These are choices the spec, the ADs and the old plan's confirmed decisions don't make. Each default is safe and reversible, so an implementer may proceed on it. The default must be named in the task report.

### OQ-1 — A Dots & Boxes game that ends 8–8

The spec says "more boxes wins" (spec `:276-278`) and is silent on a tie.

| Option | Effect |
|---|---|
| **A. A draw** (recommended) | `{"winner": None, "score": {…8, 8}}`; "Nobody takes it." / "A draw" / "Dots & Boxes · 8 to 8"; "Last time: a draw". The old plan's test values already assume it. |
| B. The last box's taker wins | Needs a tie-break in `dots.outcome` and a different stub. |
| C. The second mover wins (to offset going first) | Same, with a rule students would have to learn. |

**Safe and reversible: yes.** Only future games change. Stored outcomes stay as recorded. Owner: W2-04, W2-05.

### OQ-2 — "Your turn" on the Games row and the Duo home

AD-14 says "Your turn" is never used. Wave 1's shared words for a game where the other person has moved are "Your turn" (Games row label, `lib/games/catalogue.ts:82`) and "Your turn in <Title>" (Duo home, `lib/duo.ts:415`). They apply to every kind, and changing them would change Wave 1.

| Option | Effect |
|---|---|
| **A. Screens never say "Your turn"; the shared row and home keep Wave 1's words for every kind** (recommended) | Game screens say "Your move." / "Kavya's move." (`turnLine`). A Tic-tac-toe row reads "Your turn" exactly as Stone Paper Scissors' does. The home reads "Your turn in Tic-tac-toe". No Wave 1 change. |
| B. Change the shared words to "Your move" / "Your move in <Title>" for every kind | Changes Wave 1's Games row and home copy and tests: a Wave 1 behaviour change the ground rules forbid without a named task. |
| C. Use "Your move" for the five only | Two words for one state across the same list. |

**Safe and reversible: yes** (copy only). [02 §8.4](02-architecture.md#84-whose-move-it-is-outside-the-game) is written for A. Owner: W2-01.

### OQ-3 — Announcing Rough Sketch's drawing clock to screen readers

The spec and plan show "42s" in the header's aside and say nothing about announcing it.

| Option | Effect |
|---|---|
| **A. Announce twice** (recommended) | The screen's polite live region says "10 seconds left." once, and "Time's up. Send it when you're ready." when the pad stops. The ticking aside isn't announced. The words are Wave 1's, digit form included: Name Place Animal Thing says "10 seconds left." (`nameClock.test.tsx:193`; G-2). |
| B. Announce nothing | A screen-reader drawer learns of the limit only when the pad stops. |
| C. Announce every ten seconds | Six interruptions while drawing. |

**Safe and reversible: yes.** Owner: W2-11.

### OQ-4 — A drawing that wasn't sent

Ruling 24 says draw, then send, with nothing streamed. What happens to a drawing the drawer leaves before sending is unspecified.

| Option | Effect |
|---|---|
| **A. Not kept** (recommended) | Closing the game or reloading starts a fresh sheet, and the 60 s starts again on the next first touch. The run stays open with the drawer to move; the 14-day idle end applies (AD-15). |
| B. Kept on this device until sent | A draft in browser storage through `services/storage.ts`. It is local only, and lost on another device. |

**Safe and reversible: yes.** Option B can be added later without a server change. Owner: W2-11.

### OQ-5 — The Duo home's item during your own Dots & Boxes extra turn

AD-14's prose says the item appears when "the other person has moved since the viewer last acted". Its exact rule (`turn === "me"` AND (acted OR `startedBy === "them"`)) also lists a game where you closed a box and must go again.

| Option | Effect |
|---|---|
| **A. Follow the exact rule** (recommended) | Leave mid-extra-turn and the home says "Your turn in Dots & Boxes". It is true: the move is yours. |
| B. Follow the prose | Needs "who moved last" in `partnerMoved` for Dots & Boxes only. The home would show "Dots & Boxes · in progress" instead. |

**Safe and reversible: yes** (one case in `lib/games/moves.ts`). Owner: W2-01.

---

## 4. Out of scope: recorded for the product owner

### OOS-1 — The request middleware logs exception messages

**Status: resolved at `f68d92d`, outside Wave 2, with option (b).** Kept as the record.

**What it was:** at `1658067` a 500 was logged by `app/core/middleware.py` (`log.exception("unhandled_exception", path=…)`) with the exception's message and traceback, and `app/core/errors.py` logged database errors the same way. Any code that raised with user text in the message (an answer, a word, a name) put that text in the logs.

**What exists now:** the log and error policy (`docs/04-operations/SECURITY.md`, "Logging and error reporting"). Every exception is logged as `error_type` plus frames and exception types, never its message, source line or locals, everywhere except `APP_ENV=local` (`core/logging.py` `render_exceptions`; `core/middleware.py:83` logs the route, never the path's ids; a database fault is logged by its SQLSTATE, `core/errors.py:353`). `tests/security/` holds it.

**What Wave 2 still does:** it keeps the rule that rules and view code never raise with a word, an answer or any user text in the message ([02 §10.3](02-architecture.md#103-secrecy)), because a message still reaches a local log and a test's failure output. PD-1 removes the one planned lookup that could have. Wave 2 changes neither the middleware nor the policy, and follows it in every log call ([03 §5.6](03-backend-guide.md#56-what-is-never-logged)).

---

## 5. Unknowns

| ID | Unknown | How it is handled |
|---|---|---|
| U-1 | Whether framer-motion 14 routes opacity tweens through a test-defined `Element.prototype.animate`. Still open. | R-29: filter the spies by `strokeDashoffset` keyframes. If counts still differ, report the observed calls; don't weaken SC5/SC6. In visual QA, scrub a tween missing from `document.getAnimations()` with `recordVideo` ([05 §7.1](05-testing-and-qa.md#71-setup-w2-12-gate-1-for-wave-1s-look)). |
| U-2 | Whether lanes collide on the shared S3 test bucket `campus-crush-media-test` (`tests/conftest.py:45`) | Probably not: activity tests upload no media. Lanes run only their slice, and the full suites run in the main checkout at the gates (C-5). A lane whose tests touch media runs them when no other lane is. |
| U-3 | Redis indexes 12 and 13 are in use per the ledger, not the code | Lanes use 6–10 and leave 11–15 alone (R-40). |
| U-4 | The baseline's e2e result | RESOLVED. At `1658067`: 32/32. At `f68d92d`: the Duo, games, rooms and realtime specs pass; the sign-up and onboarding specs fail on this machine's Edge camera only, as they do on `1658067` (R-41). Gate 1 re-runs the full e2e anyway; CI is the authority for the camera specs. |
| U-5 | The 100-run list latency. No baseline has been measured; the ≤ 500 ms server-time figure is a target ([03 §6](03-backend-guide.md#6-performance-and-scalability)). | W2-12 measures it ([05 §6.1](05-testing-and-qa.md#61-the-100-run-list-u-5)): 100 completed Drop Four runs, five timed `GET …/activity-runs?limit=100`, the p50 and the max recorded. A max over 500 ms is reported to the product owner as a finding, with the numbers. |
| U-6 | No Wave 2 performance or visual-QA harness exists yet. The package's approach (local, never-committed files modelled on `qa/browser/motion.spec.ts`, and each lane's harness page, C-1) is untried. | Build the local files as [05 §6.3](05-testing-and-qa.md#63-main-thread-tasks-at-4-cpu), [§7.1](05-testing-and-qa.md#71-setup-w2-12-gate-1-for-wave-1s-look) and [§7.5](05-testing-and-qa.md#75-inside-a-lane-the-harness-page-c-1) say. If one can't be made to run, stop and report; never skip the measurement or the look. |
| U-7 | The generated DTO type names in `schema.gen.ts`. They should follow the Pydantic classes (`TttRunOut`, `DotsRunOut`, `DropFourRunOut`, `PetalsRunOut`, `SketchRunOut`), but only W2-01's regeneration can confirm it. | W2-01 (06 step 18): run `npm run api:types`, `git grep` the five names, and use and record the names actually generated ([04 §2.1](04-frontend-guide.md#21-types-and-mapping)). |
| U-8 | Whether `:focus-visible` on an SVG `<polygon>` (the Dots & Boxes line targets) draws in the Capacitor WebView of the installed app. | RESOLVED by the emulator probe (Android 16, Android System WebView 157.0.8103.38; `.superpowers/sdd/2026-11-20-duo-last-page/android-check-report.md` §5): on a `<polygon role="button" tabindex="0">` reached with TAB, `:focus-visible` matched and the stroke drew; a tap focused it without `:focus-visible`, so no ring. 04 §6.2's stroke stands; no `onFocus` / `onBlur` fallback ([04 §12](04-frontend-guide.md#12-decisions-this-guide-makes-gaps-and-unknowns)). |
| U-9 | Whether `PointerEvent.getCoalescedEvents` exists in that WebView. Optional: the pad works without it. | RESOLVED by the same probe: it exists (a touch `pointermove` returned 2 coalesced events), and so does `getPredictedEvents`. The pad calls it when present ([04 §9.2](04-frontend-guide.md#92-the-pad-and-the-view-boardssketchpadtsx)). The probe also showed a touch drag on a scrollable page gives one `pointermove` before the browser takes it, so the pad's `touch-pinch-zoom` (no panning) is required. |

---

## 6. Where this package refines an AD

Each note says what an AD says, the fact it meets, and what this package does. None changes an AD's intent. Flag any you disagree with; don't work around it (`00-ground-rules.md` §6.5).

1. **AD-5 and the existing `listed` flag.** `listed=True` already means "leave a failing run out", so `view_for(listed=True)` can't index `[0]` on a run it left out. PD-3 has it return `None`, and the publisher skips that member ([02 §5.6](02-architecture.md#56-listed-mode-and-strokes)).
2. **AD-6 and the baseline's "nothing new needed in `useRun`".** The quiet `refresh()` never clears its own failure, which would leave a stale error after a successful Try again. PD-4 adds that one rule (R-33).
3. **AD-7's builder signature** lists `at`: `scoredFinish(kind, winner, score, at, partnerName)`. The day belongs to `GameFinish`'s kept `at` prop, formatted a render later by `FinishStub`. So the builder takes no `at` ([02 §6](02-architecture.md#6-the-finish)). If another document in this package shows `at` in `scoredFinish`, follow [02 §6](02-architecture.md#6-the-finish).
4. **AD-14's two statements.**
   - "Your turn is never used" is applied to game screens. The shared Wave 1 words stay (OQ-2).
   - The prose and the exact rule differ on a Dots & Boxes extra turn. The exact rule is used (OQ-5).
   - "moves.length" is defined for Petals and Rough Sketch by PD-6.
5. **Ruling 32's "Duo snapshot's run list"** (`00-ground-rules.md` §4.2) means the run list `GET /v1/duos/{id}/activity-runs` (`service.list_runs`). `DuoSnapshot` carries no runs (`duos/schemas.py:36-51`). The ruling is applied to the run list and to every realtime payload (AD-5).
6. **AD-16's "lanes branch after W2-01 is merged into `duo-wave2`".** W2-01 is committed directly on `duo-wave2`; nothing is merged (C-2). Lanes branch from `duo-wave2` once W2-01's two commits are on it and Gate 1 has passed.
7. **AD-16's base.** `main` at or after `a29b030` was the base when AD-16 was written. The baseline is now `f68d92d` on `duo-wave1-hardening`, which also carries this version of the package (C-6). README "Before you start" gives the start point.

---

## 7. The architect's rulings of 2026-11-23

The architect settled the gaps and conflicts found while this package was written. Every document applies them; this is the list they cite. Each is binding like an AD (`00-ground-rules.md` §4).

### 7.1 The frontend guide's gaps (G)

| ID | Ruling | Applied in |
|---|---|---|
| G-1 | W2-01 owns `frontend/src/components/duo/games/marks/papers.tsx` and gives `GraphPaper` a `size` prop, default 64 (today's size), so Wave 1's marks render unchanged. Tic-tac-toe (W2-03) and Dots & Boxes (W2-05) both draw on it at `size={300}`. | 01 §4.2, §4.3, §8; 02 §3.2, §9; 04 §2.12; 06 W2-01 |
| G-2 | Rough Sketch's timer warning matches Wave 1 word for word: "10 seconds left." (the digit form Name Place Animal Thing uses). | OQ-3; 04 §9.3, §9.4, §9.6; 05 §2.13; 06 W2-11 |
| G-3 | W2-01 adds three palette rows: ink initials on a rani disc, paper initials on an ink disc, and rani drawn on the Duo board (the Petals offer ring and fallen petals), measured at 4.91:1. | 02 §9; 04 §2.13; 05 §2.3 |
| G-4 | W2-01 owns `frontend/src/lib/motion.ts` and adds `FINISH_HOLD_MS = 1000` ("the pause before a finish seen live"). `LAST_BALL_HOLD_MS` becomes `= FINISH_HOLD_MS`: one source of truth, and Book Cricket's behaviour is unchanged. Wave 2 screens use `FINISH_HOLD_MS`, never the cricket-named constant. | 01 §4.1, §8; 02 §3.2, §9; 04 §1.3, §3.4, §4.2, FD-1; 06 W2-01 |
| G-5 | 04's FD-8 (the `useRovingFocus` return shape and its edge behaviour) is the definition. 02 §8.5 links to it instead of restating it. | 02 §8.5; 04 §2.9 |

### 7.2 The backend guide's notes (B)

| ID | Ruling | Applied in |
|---|---|---|
| B-1 | W2-01 is two commits, backend first, then the app. Between them exactly one test is expected red: `tests/rooms/test_invitations.py::test_each_activitys_room_is_the_apps`, which needs the app's `config/activities.ts` entries (the Wave 1 Ruling 5 pattern). Gate 1 is checked only after both commits and must be fully green. This is the one documented exception to "every commit leaves the tree green" (`00-ground-rules.md` §5). `openapi.json` goes in the backend commit and `schema.gen.ts` in the app commit. | 00 §5; 01 §5; 03 §2.15; 05 §2.2, §8, §9; 06 W2-01, §4.1 |
| B-2 | `tests/activities/test_run_list.py`'s `_broken` helper must accept keyword arguments, because `rules.view` takes `listed`. Required in W2-01. | 03 §2.11; 05 §2.2; 06 W2-01 |
| B-3 | The migration up/down/up check runs against `campus_crush_test` with an explicit `DATABASE_URL` override, never the development database the `alembic` CLI reads from `backend/.env`. | 01 §5 Gate 1; 03 §7.3; 05 §9; 06 W2-01, §4.1 |
| B-4 | [02 §5.5](02-architecture.md#55-errors)'s error table includes `{"text": "invalid"}` (a control character, raised by `clean_text`). `load_private`'s errors name the list and the index, never the word. The five `_new_content` branches sit above the shared earlier-runs query. 03 is the reference for all three. | 02 §2.3, §3.1, §5.5, §9; 03 §2.4, §2.7, §4.5 |
| B-5 | `00-ground-rules.md` §2.2's pointer for private content goes to 03 §2.4 (summary at §5.4). | 00 §2.2 |

U-5 (§5) also comes from these notes.

### 7.3 The checklist writer's conflicts (C)

| ID | Ruling | Applied in |
|---|---|---|
| C-1 | **Lane browser checks.** Inside a lane, "looked at in Edge" (`00-ground-rules.md` §8) is met by a **harness page**: a small scratch page under the lane's own scratchpad that renders the lane's screen with fixture runs and a mocked `useRun`, served by Vite on the lane's reserved port (W2-03 5290, W2-05 5291, W2-07 5292, W2-09 5293, W2-11 5294), with no API, database or e2e. This is how Wave 1's builders checked screens. The real-app check with two students runs at Gate 2b (after each lane merge) and at Gate 3. | 00 §7, §8; 01 §5; 04 §11; 05 §7.5; 06 §2.5, §4.2 |
| C-2 | W2-01 is commits made directly on branch `duo-wave2`, with no merge. Gate 1 says "W2-01's commits are on `duo-wave2`", not "merged into". | 00 §5; 01 §5, §6; 02 AD-16; 06 §4.1 |
| C-3 | `rg` isn't installed on this machine. Every command in the package uses `git grep`. | 04 §2.11; every command |
| C-4 | Between W2-01's two commits, CI's `api:types` diff would also be red, because `schema.gen.ts` lags `openapi.json`. Nothing is pushed mid-task, so CI never sees that state. Documented alongside B-1; nothing to change. | 00 §5; 03 §2.15; 05 §8; 06 §4.1 |
| C-5 | Full suites run at every gate: the full backend after each lane merge (Gate 2b), and the full e2e at Gate 1. Lanes run only their slice, because the S3 test bucket is shared (U-2). | 01 §5; 03 §7.3, §7.5; 05 §3; 06 §4 |
| C-6 | **Where the package lives.** In git, at `docs/03-engineering/plans/duo-wave2/`. Its first version reached `main` through PR #18 at `docs/duo-wave2/`; this version is on `duo-wave1-hardening` with the baseline `f68d92d`. `duo-wave2` is branched from a `main` that contains `f68d92d` and `docs/03-engineering/plans/duo-wave2/` or, before that merge, from `duo-wave1-hardening`, so every worktree and lane has the package from git. Nobody reads the package from the main checkout's working folder. | README; 00 §5; 01 §5; 06 §2.1, §2.2 |

U-6 (§5) also comes from these conflicts.
