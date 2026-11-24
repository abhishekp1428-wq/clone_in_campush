# 00 — Ground rules

Read this in full before anything else. Every other document assumes it.

## 1. What you're building, in one paragraph

Campus Crush is a social and dating app for one college (MITS Gwalior), Android-first (Capacitor) with a web build. Two matched students form a **Duo**. Wave 1 redesigned the Duo as "The Last Page": the last page of a notebook two benchmates share. It shipped a new Duo home, a Games screen of drawn covers, five games (Who's More Likely, Never Have I Ever, Stone Paper Scissors, Name Place Animal Thing, Book Cricket), and the shared machinery under them.

Wave 2 adds five more games on that machinery: **Tic-tac-toe, Dots & Boxes, Drop Four, Petals and Rough Sketch**. They are turn games. The server decides every move, turn and result, and the app draws them in the Last Page language. Nothing about Wave 1's behaviour changes, except the pieces `01-blueprint.md` §4.1 marks MODIFIED, each through the shared tables and files of §2.2.

## 2. Boundaries

### 2.1 You may create

- New backend rule modules under `backend/app/modules/activities/rules/`, one per game, plus the shared turn engine named in `02-architecture.md`.
- New migrations under `backend/migrations/versions/`, following the next revision number (`03-backend-guide.md` §2).
- New frontend game screens under `frontend/src/components/duo/activities/`, boards under `frontend/src/components/duo/games/boards/`, marks under `frontend/src/components/duo/games/marks/`, and pure game logic under `frontend/src/lib/games/`.
- New tests next to the code they test, following each folder's convention, and new e2e specs under `frontend/e2e/`.

### 2.2 You may extend, never replace

These are shared. Wave 2 adds entries and branches to them. It does not restructure, rename or reformat them.

| Shared piece | How Wave 2 extends it |
|---|---|
| `backend/app/db/enums.py` `ActivityKind` / `MomentKind` | Add the five kinds to **both** enums (`02-architecture.md` §7) |
| The activity CHECK constraints | Rewrite them in a NEW migration; never edit an applied one |
| `backend/app/modules/activities/rules/__init__.py` (docstring), `classic.py`, `sealed.py`, `views.py`, `outcome.py` | One dispatch entry per new kind (`03-backend-guide.md` §2.7) |
| `backend/app/modules/activities/schemas.py` | New answer and run DTOs added to the existing unions |
| `backend/app/modules/activities/content.json` + `frontend/src/data/duoActivities.json` | New keys, keeping the two files byte-identical |
| Private content (`03-backend-guide.md` §2.4; summary at §5.4) | Petals and Rough Sketch word lists |
| `frontend/src/types/duo.ts` | New run types added to the `DuoActivityRun` union |
| `frontend/src/services/activities/HttpActivityService.ts` | New `runOf` cases (`toRun` calls `runOf`) |
| `frontend/src/config/activities.ts`, `frontend/src/config/games.ts` | New catalogue entries |
| `frontend/src/pages/duo/DuoActivity.tsx` `LOADERS` | One entry per screen (`SCREENS` is derived from it) |
| `frontend/src/state/duo/activities.ts` | One moment case and one starter case per kind, and the AD-6 stroke rule in `withServerRun` |
| The per-kind tables in `finishSeen.ts` (`FINISHING`), `answered.ts` and `lib/games/moves.ts` (`partnerMoved`) | One entry per kind, as `04-frontend-guide.md` §2.4 lists. `lib/games/catalogue.ts` and `lib/duo.ts` need nothing per kind: they read `partnerMoved`. |
| `frontend/src/lib/motion.ts` | W2-01 adds `FINISH_HOLD_MS = 1000` and makes `LAST_BALL_HOLD_MS = FINISH_HOLD_MS` (G-4, `07-risks-and-open-questions.md` §7). No other new timing. |
| `frontend/src/components/duo/games/marks/papers.tsx` | W2-01 gives `GraphPaper` an optional `size` prop, default 64, so every Wave 1 mark renders unchanged (G-1) |
| `frontend/src/components/duo/activities/gameParts.tsx` | `GameFinish`'s `finish` prop only (AD-7, `02-architecture.md` §6). The turn-move hook is a new file, `useTurnMove.ts`; `gameHooks.ts` is reused as it is. |

### 2.3 Must not change

Unless a task in `06-execution-checklist.md` names the change explicitly, leave these alone:

- **Wave 1's game screens and their behaviour:** `SealedRoundsGame`, `LikelyGame`, `NeverGame`, `StonePaperScissors`, `NameGame` and its parts, `BookCricket`. Wave 2 may only switch their call to `GameFinish` if the architecture changes its props, with the words on screen staying identical.
- **The Duo home, the Games screen layout, covers, `GameShell`'s header grid, the motion primitives** (`InkPath`, `PageFlip`, `Unfold`, `LiftFrom`) and the design tokens in `frontend/src/index.css`.
- **Applied migrations.** Never edit one. A change always means a new migration.
- **Everything outside the Duo:** auth, onboarding, verification, discovery, chat, campus feed, payments, notifications, the landing page and the realtime protocol's existing frames. The exception is the new frames or fields `02-architecture.md` specifies.
- **CI configuration** (`.github/workflows/ci.yml`), lint configs, `tsconfig*`, `package.json` dependencies, and `backend/pyproject.toml` / `uv.lock`. If you believe a change here is needed, stop and ask (§6).
- **The generated files.** `backend/openapi/openapi.json` and `frontend/src/services/api/schema.gen.ts` change only by running their generators (`scripts/export_openapi.py`, `npm run api:types`), never by hand.

### 2.4 Out of scope

Don't build any of these, or any part of them:
- Waves 3–5: Carrom, Pen Fight, the After dark shelf, Truth or Dare, Egg Race, Swim Team, the landing page.
- Win/loss records.
- Streaks.
- Notifications about games.

## 3. Engineering standards

These are the product owner's ten rules, made concrete for this codebase. Breaking one is a defect even when the tests pass.

1. **No unnecessary rewrites.** Change only what a task names, and fix only what you touch. Leave a file's existing formatting alone; the formatters own it.
2. **No architectural shortcuts.** Every game goes through the same path as Wave 1's games:
   - backend: `rules/` module → `views` dispatch → DTO → OpenAPI → `schema.gen.ts`;
   - frontend: `toRun` → `types/duo.ts` → screen via `useRun`.

   No game calls `fetch` directly, keeps its own copy of server state, or bypasses `useRun`.
3. **No duplicated logic.** Before writing a helper, search for it. Wave 1 already has:
   - `useRun`, the guards in `gameHooks.ts`, `RunOpening`, `Problem`, `GameFinish`/`FinishActions`, `inkRing.ts`;
   - the named timings in `lib/motion.ts`, `formatShortDate`;
   - `finishSeen`, `answered`, `isEndedRun`.

   A second copy of any of these is a review finding.
4. **No breaking changes.**
   - Every existing test stays green.
   - Wave 1's games behave exactly as before.
   - The API stays backward compatible: new fields are additive, and no field is renamed or removed.
5. **No hardcoded production logic.**
   - Game parameters (board sizes, petal counts, timers, word lists) live in content (`content.json` / private content) or in named constants next to their rule. Never as magic numbers spread through screens.
   - Words are never typed into components.
6. **No fake implementations.**
   - No `TODO` stubs left behind.
   - No screen that pretends to work while the backend is unfinished.
   - No test that asserts nothing.
   - A kind is marked `available: true` only when its rules, screen and tests are all done.
7. **No silent failures.**
   - Every failed call shows plain centred text through `Problem`, in every phase where it can happen.
   - Backend errors use the existing error codes.
   - Nothing is swallowed with an empty `catch`.
   - Log once where Wave 1 logs; for example, the unknown-kind skip logs once.
   - Every backend log call follows the log and error policy in `docs/04-operations/SECURITY.md` ("Logging and error reporting"): ids, counts, states and stable codes only, under keys the policy keeps (`03-backend-guide.md` §5.6). `tests/security/test_policy_docs.py::test_no_log_call_passes_a_value_the_policy_throws_away` fails on a log keyword such as `answer=`, `text=`, `guess=`, `code=` or `round_key=`.
8. **No degraded UI/UX.** The Last Page visual language, the two pens, the 44 px targets, nothing under 12 px, AA contrast, reduced-motion paths, and behaviour at 200% text (Android's text size included, measured as drawn, never with a rem container query) all hold for every new screen (`04-frontend-guide.md` §3.9).
9. **No unnecessary dependencies.** Wave 2 needs no new npm or Python package. Drawing, boards and replay are SVG plus the existing framer-motion and WAAPI. Adding a dependency needs the product owner's approval (§6).
10. **No unverified completion.** A task is done only when its tests are written first and pass, the full suite and CI-equivalent checks are green, and its UI has been looked at in a real browser at phone size (`05-testing-and-qa.md`). Report test counts and command output, not "should work".

## 4. Decisions already made (binding)

Each was decided during Wave 1 or while planning Wave 2. Don't reopen them. If one seems to block you, flag it (§6); don't work around it.

The architect's decisions AD-1 … AD-16 (`02-architecture.md` §2.1) and the architect's rulings of 2026-11-23, G-1 … G-5, B-1 … B-5 and C-1 … C-6 (`07-risks-and-open-questions.md` §7), bind the same way.

### 4.1 Product decisions (from the product owner)

- **No running record.** A game shows "Played N times" and its last result only, never a win/loss record.
- **The server is the only source of truth.** It decides moves, turns, randomness, results and moments. The app never falls back to local data and never derives a result itself.
- **Never nag.** Reasons are plain and true. No streaks, no scores that carry across games, no rankings.
- **Two pens.** The viewer's marks are rani (`--primary`); the other person's are ink (`--ink`) on paper. Marigold means shared or kept, and mor means live. Shape always backs colour.
- **Copy.** Use the partner's real name everywhere. Never put a kicker above a heading. State messages are plain centred text, never a card.

### 4.2 Wave 2 game decisions (Rulings 24–30, 27, 32)

| # | Decision |
|---|---|
| 24 | **Rough Sketch is draw, then send.** One answer holds every stroke with its timestamps. The guesser watches a replay. Nothing streams while drawing. |
| 25 | **Who goes first.** Petals: the starter sets the word. Rough Sketch: the starter draws. Dots & Boxes and Drop Four: the starter moves first. Tic-tac-toe: X is whoever starts the Duo's first game; after that X alternates every game, whoever starts it. |
| 26 | **Results.** In Petals, the guesser wins by finding every letter, and the setter wins if all seven petals fall; there is no draw and no score. Rough Sketch has no winner: its outcome is `{guessed, tries}`, and its Games row shows "Played N times" with no last-result line. |
| 27 | **Boards pick, then confirm.** Tapping a cell, line or column marks it in your pen, and a pill confirms. Tapping the picked target a second time also confirms, and so does Enter/Space on it. Petals letters send on a single tap. |
| 28 | **The finish for games without a score or winner.** It extends the shared `GameFinish`; it is never a second finish component. `02-architecture.md` §6 gives the exact shape at the baseline (`f68d92d`). |
| 29 | **Drop Four discs** ink in (their ring draws with Ink) and carry their owner's initial. |
| 30 | **Rough Sketch replay** plays until the guesser's first guess. After that, the drawing is shown already drawn, with "Watch it again". |
| 32 | **Rough Sketch strokes never ride in the Duo snapshot's run list.** There, `strokes` is null and `has_drawing` is true. Strokes come only in a run's own responses, and the screen fetches the single run when strokes are missing. A strokes-less copy never replaces a loaded drawing at an equal or newer version. |

### 4.3 Rulings from Wave 1 that bind every game

| # | Decision |
|---|---|
| 14 | Every game screen offers End game via `GameShell` `menu={{ onEnd: end }}` (from `useRun().end()`), only while the run is active. |
| 15 | A game already under way skips its cover. The cover is only for a fresh start. |
| 16 | After End game, go back the way you came (Games or the Duo home), the same as the close button. |
| 17 | Never show an untrue denominator. If a game's length varies, show "Round n" or "Move n", not "n of N". |
| 18, 21 | A countdown or stamp is marigold, the shared colour. It lands in its own band that clips its content, and never paints over labels at any size. |
| 19, 20 | A timed phase starts only on an explicit tap, never on mount. Its deadline corrects for phone/server clock skew, the way Name Place Animal Thing's `nameClock.ts` does. |
| 22, 34 | One shared finish (`GameFinish`): Rematch, Talk about it (opens the chat with the game's starter, if any) and Back to games, with "Kept in your Duo." under a result stub. An ended game shows "This game was ended. It won't count." with no stub and no menu. |
| 31 | Opening a game whose latest run finished while you weren't looking shows that finish once, then the cover. A new kind joins this by being added to `finishSeen.ts`'s table (`04-frontend-guide.md` §2). |
| 33 | No conversation-starter opener ("Okay,", "Be honest", …) appears more than twice across all starters, whether in content or in code. |
| 35 | On a cover, an online partner who isn't in this room still gets "Play with <Name>". Only a partner in another room switches it to Start + Invite. |
| — | **Every game screen must:** show errors in every phase; offer no End game menu on a completed run; land a reopened completed run on its finish; restore the viewer's own state on reload; play motion only for things seen live, never on reload; send one command per double tap; never carry a stale pick into the next turn after a lost response or a move from another device; keep one persistent polite live region; and give keyboard users roving tabindex with arrow keys. |

## 5. How the work is organised

- **Branches.** Work happens on a branch named `duo-wave2` (AD-16).
  - It is cut from `main` if `main` contains `f68d92d` **and** this version of the package at `docs/03-engineering/plans/duo-wave2/`. Otherwise it is cut from `duo-wave1-hardening`, which carries both (C-6). `06-execution-checklist.md` §2.2 has the commands.
  - Before the first commit, `git merge-base --is-ancestor f68d92d HEAD` must exit 0 and `docs/03-engineering/plans/duo-wave2/` must be tracked. If either fails, stop (README, "Before you start").
  - W2-01's two commits are made directly on `duo-wave2`, in the main checkout. There is no W2-01 branch and nothing is merged (C-2).
  - The parallel lanes branch from `duo-wave2` once W2-01's commits are on it and Gate 1 has passed.
  - Never commit to `main`.
- **Parallel lanes.** After W2-01, the five games are independent lanes, each in its own git worktree outside the repo folder. `06-execution-checklist.md` §2 has the exact commands.
  - Each lane owns only its own files and is merged back by whoever coordinates.
  - Two builders never share one checkout.
  - A lane that needs to touch a shared file stops and reports instead.
- **Commits.** One commit per task step that leaves the tree green, with conventional messages (`feat(duo): …`, `fix(activities): …`, `test(e2e): …`).
  - **The one documented exception (B-1, C-4).** W2-01 is two commits, backend then app. Between them exactly one test is red, `tests/rooms/test_invitations.py::test_each_activitys_room_is_the_apps`, because it compares the room map with the app's `config/activities.ts`, which the app commit fills. In the same window CI's `api:types` diff would also fail, because `schema.gen.ts` (app commit) lags `openapi.json` (backend commit). Nothing is pushed mid-task, so CI never sees that state. Gate 1 is checked after the app commit and must be fully green.
- **Pushing.** Never push, merge, or open a PR without the product owner's say-so.
- **Never run two pytest sessions against the same database.** They share `campus_crush_test` and corrupt each other. Each lane uses its own database and Redis index (§7).

## 6. When something is unclear

1. **Look it up first:** this package, then the spec, then the prototype, then Wave 1's code for the same situation.
2. **The answer is found but differs in wording or location only:** follow it, and note it in your report.
3. **No answer is found, and the choice changes what a person sees or how data is stored:**
   - Don't invent one.
   - Add it to your report as an **Open question** with the options and your recommendation.
   - Take the safest reversible default listed in `07-risks-and-open-questions.md` if one is given; otherwise stop that task and move to the next independent one.
4. **The spec and this package contradict each other:** the spec wins. Stop and flag it.
5. **A decision in §4 seems wrong:** flag it with your reasoning. Don't change it.

## 7. Local environment (this machine)

These traps cost real hours during Wave 1.

| Topic | Rule |
|---|---|
| Docker | Docker Desktop isn't running at login. Start `C:\Program Files\Docker\Docker\Docker Desktop.exe`, wait for `docker info`, then run `docker compose up -d` in `backend/`. |
| Python | `uv` is not on PATH; it lives at `backend/.venv/Scripts/uv.exe`. Run tools through the venv: `backend/.venv/Scripts/python.exe -m pytest / mypy / ruff`. Install only from `uv.lock`, never with a bare `pip install`. A `python` fed a heredoc on stdin hangs the shell, so put scripts in files. |
| Test isolation | `pytest` uses database `campus_crush_test` and Redis db 15. Playwright e2e uses `campus_crush_e2e`, Redis db 14, API port 8010 and web port 5174. The QA rig uses Redis db 13. A lane gets its own database (`docker compose exec -T postgres createdb -U campus_crush campus_crush_test_<lane>`) plus `TEST_DATABASE_URL=postgresql+asyncpg://campus_crush:campus_crush_local_only@localhost:5432/campus_crush_test_<lane>` and `TEST_REDIS_URL=redis://localhost:6379/<6–10>`. |
| Durations | The full backend suite takes 15–30 minutes, and longer on a cold Docker volume; never interrupt it. `pytest -q` output stays empty until the end. Full e2e takes ~17 minutes. |
| Typecheck | Use `npx tsc -b` (the `typecheck` script). Never `tsc -p tsconfig.json`: it checks nothing. |
| Browser | Use Edge only (`channel: "msedge"`). Chrome isn't installed, so the Playwright MCP doesn't work. Drive Edge with small scripts that require `frontend/node_modules/@playwright/test`. |
| Flaky e2e | Under load, `onboarding`, `photos` and `realtime` specs can time out. Rerun alone with `--timeout=150000` before calling it a bug. |
| Edge's camera | The specs that take a new student through sign-up and onboarding fail on this machine: Edge's synthetic camera track ends mid-flow, then the page gets `NotFoundError`. It fails the same way on the old code `1658067`, so it is this machine's camera service, not a regression, and not Wave 2's concern. Record those specs with their error, check every Duo, games, rooms and realtime spec passed, and leave them to CI (`05-testing-and-qa.md` §1.5). |
| e2e and `src` | Nothing touches `frontend/src` while an e2e run is going: Playwright serves the app from Vite's dev server, so a saved file reloads the page under a running spec. Edit after the run ends. |
| Capacitor | `npx cap sync` works on this machine's Node 24: `capacitor.config.ts` no longer uses `import.meta`, which the CLI's loader choked on ("exports is not defined in ES module scope"). The old `capacitor.config.json` workaround is no longer needed. |
| Android device check (optional, Gate 3) | The method of `.superpowers/sdd/2026-11-20-duo-last-page/android-check-report.md` (git-ignored; may be missing on a fresh clone). In a temporary worktree only: a debug APK with `applicationIdSuffix ".qa"` beside the owner's installed app, `server.url` `http://localhost:5174` reached through `adb reverse tcp:5174` (and `tcp:9000` for photos), against the e2e API stack (8010, `campus_crush_e2e`, Redis 14); AVD `Medium_Phone_API_36.1`. Real taps with `adb shell input tap` (the element's box × DPR), page state through Playwright over CDP (`webview_devtools_remote_<pid>`), recordings with `adb emu screenrecord`. 200% text is `adb shell settings put system font_scale 2.0` (the app keeps its screen and re-measures, §3.9 of 04); "Remove animations" is `animator_duration_scale 0`. Afterwards restore every setting, uninstall the QA build, remove the `adb reverse` rules and the worktree, and stop only the servers you started. |
| Docker clock | After the PC sleeps, Docker's VM clock drifts and uploads fail with `RequestTimeTooSkewed`. Check `docker ps` and re-run `docker compose up -d`. |
| Dev servers | The product owner often keeps their own `npm run dev` running on 5173/5174. Never stop a server you didn't start. Each lane has its own port for its harness page (§8): W2-03 5290, W2-05 5291, W2-07 5292, W2-09 5293, W2-11 5294 (C-1). A lane starts no API and no e2e run. |

## 8. Definition of done (every task)

- [ ] Tests written first, seen failing for the right reason, then passing.
- [ ] Frontend: `npx vitest run` (full), `npx tsc -b`, `npm run lint` all clean.
- [ ] Backend (when touched): the lane's `pytest` slice on its own database, plus `mypy app tests scripts migrations`, `ruff check .`, `ruff format --check .` — all clean.
- [ ] If DTOs changed: `scripts/export_openapi.py` and `npm run api:types` re-run, with the regenerated files committed.
- [ ] The screen looked at in Edge at 390×844, 320×568 and 200% root text: nothing overlaps, nothing splits mid-word, no horizontal scroll.
  - **Inside a lane** this is done on the lane's **harness page** (C-1): a small scratch page under the lane's own scratchpad that renders the lane's screen with fixture runs and a mocked `useRun`, served by Vite on the lane's reserved port (§7), with no API, database or e2e. `05-testing-and-qa.md` §7.5 says how.
  - **The real app, with two students,** is checked at Gate 2b (after each lane merge) and at Gate 3 (`06-execution-checklist.md` §4).
- [ ] Motion scrubbed frame by frame, and the reduced-motion path checked (on the harness page in a lane; in the real app at Gates 2b and 3).
- [ ] The acceptance criteria in `06-execution-checklist.md` for the task are each checked off, with evidence in the task report.
- [ ] Committed, working tree clean, nothing pushed.
