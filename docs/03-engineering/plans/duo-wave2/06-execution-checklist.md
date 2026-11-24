# 06 — Execution checklist

Your working list, from setup to hand-back: twelve tasks (W2-01 … W2-12), each with what to build, the files, the dependencies, the exact verification and the boxes to tick, plus the gates between stages.

This checklist sequences the package; it adds no requirement of its own. What to build is in [01-blueprint.md](01-blueprint.md), [02-architecture.md](02-architecture.md), [03-backend-guide.md](03-backend-guide.md) and [04-frontend-guide.md](04-frontend-guide.md). The tests, by name and value, and the acceptance criteria are in [05-testing-and-qa.md](05-testing-and-qa.md). File ownership is [01 §8](01-blueprint.md#8-file-ownership), with the architect's rulings G-1 and G-4 applied: W2-01 also owns `frontend/src/components/duo/games/marks/papers.tsx` and `frontend/src/lib/motion.ts`. Every ruling cited here (G-n, B-n, C-n) is listed in [07 §7](07-risks-and-open-questions.md#7-the-architects-rulings-of-2026-11-23).

Commands are for Git Bash unless marked. Paths with a space are quoted. `<repo>` is `C:/Users/abhay/Desktop/AI/Campus Crush`.

---

## 1. How to use this checklist

### 1.1 Order

1. §2 Setup: pre-flight, the branch, services.
2. W2-01 in the main checkout, two commits, then **Gate 1**.
3. §2.4: the coordinator creates the five lane worktrees and databases.
4. Five lanes in parallel. Each runs its rules task, then its screen task: W2-02 → W2-03, W2-04 → W2-05, W2-06 → W2-07, W2-08 → W2-09, W2-10 → W2-11. Each lane ends with **Gate 2a**, in its worktree.
5. W2-12, the coordinator in the main checkout:
   - merge each lane, each merge followed by **Gate 2b**;
   - then the wave's verification and **Gate 3**.
6. §5: the hand-back.

No lane depends on another lane. A screen task never starts before its own rules task is committed (01 §6).

### 1.2 Ticking a box

- Tick a box only with evidence: the command you ran and the tail of its output (the counts line, or "no output, exit 0"), or a screenshot path.
- "Prints nothing" means no output and, for `git grep`, exit code 1.
- A box that says "UNKNOWN" is ticked by recording what you found.

### 1.3 When a check fails

- **Never proceed past a red check.** Fix first, then rerun the **whole** check, not just the failing test.
- Fix only in files your task owns (01 §8). A fix that needs a file you don't own: stop and report it (00 §5). Never edit it "just this once".
- Never weaken, skip or delete a test to make it pass. Never mark a test `skip`, `xfail` or `only`. A value that looks wrong is reported (00 §6), not changed.
- Never interrupt a running test suite to save time. The full backend suite takes 15–30 minutes and prints nothing until the end (00 §7).
- The code and the package disagree:
  - a name or line moved but the meaning is the same: follow the code and note it;
  - the behaviour differs: stop and report (README, "When the code and this package disagree").
- A flaky e2e spec (`onboarding`, `photos`, `realtime`): rerun it alone with `--timeout=150000` before calling it a bug, and report both runs (00 §7).
- An open question with a safe default ([07 §3](07-risks-and-open-questions.md#3-open-questions-for-the-product-owner)): build the default and name it in the report. Anything else: stop that task and go to the next independent one (00 §6).

### 1.4 The task report

One report per task, in this shape:

```
Task: W2-0N <name>             Branch / worktree: …            Commits: <sha> <subject>
Tests written first: <files>   First run failed with: <the failing line>
Verification:                  <each command> → <tail of its output>
Counts:                        backend <passed>/<skipped>   vitest <files>/<tests>
Acceptance (05 §9):            <each criterion> → <evidence>
Open-question defaults taken:  <OQ-n, default>
Code vs package:               <moved names or lines, followed>
Open questions / blockers:     <with options and a recommendation>
```

---

## 2. Setup

### 2.1 Pre-flight (before W2-01)

```bash
"/c/Program Files/Docker/Docker/Docker Desktop.exe" &     # Docker Desktop isn't running at login
docker info > /dev/null && echo docker-up                 # repeat until it prints docker-up
cd "<repo>/backend" && docker compose up -d && docker compose ps --services --filter status=running
```

- [ ] The last command lists `postgres`, `valkey` and `object-storage`. After the PC sleeps, run `docker compose up -d` again (the clock drifts; 00 §7).
- [ ] `git -C "<repo>" status --porcelain` lists nothing but the untracked `.impeccable/`. The package is tracked in git (C-6), so `docs/03-engineering/plans/duo-wave2/` never shows as untracked. Anything else: stop and ask.
- [ ] R-41: the product owner confirms the baseline's e2e passed, **or** you run `npm run test:e2e -- games.spec.ts` on the baseline from `frontend/` and report its result. On a fail: stop and report; don't start W2-01. (The sign-up and onboarding specs fail on this machine's Edge camera at the baseline too; that is known, 05 §1.5.)
- [ ] Baseline screenshots for Gate 1:
  - with the local QA spec of [05 §7.1](05-testing-and-qa.md#71-setup-w2-12-gate-1-for-wave-1s-look), at 390 × 844, capture the Games screen, a Stone Paper Scissors finish and a Stone Paper Scissors ended game;
  - save them to `C:/Users/abhay/Desktop/AI/cc-w2-qa/shots/baseline/`;
  - delete the local spec afterwards.

### 2.2 The branch (AD-16, C-6)

The baseline `f68d92d` and this version of the package are on `duo-wave1-hardening` (C-6). Start from `main` once that branch is merged into it; until then, from `duo-wave1-hardening`. (`main` already has the package's first version at `docs/duo-wave2/`, from PR #18; that copy doesn't count.)

```bash
cd "<repo>"
git merge-base --is-ancestor f68d92d main && git cat-file -e main:docs/03-engineering/plans/duo-wave2/README.md && echo use-main
git switch -c duo-wave2 main                         # if it printed use-main
git switch -c duo-wave2 duo-wave1-hardening          # otherwise
git merge-base --is-ancestor f68d92d HEAD; echo $?   # must print 0
git ls-files docs/03-engineering/plans/duo-wave2/README.md   # must print the path: the package is tracked
git log --oneline -1
```

- [ ] On `duo-wave2`; the ancestor check printed `0` and `git ls-files` printed `docs/03-engineering/plans/duo-wave2/README.md`. Record the start commit as `<BASE>` (`git rev-parse HEAD`).
- [ ] Never commit to `main`; never push (00 §5).

Because `docs/03-engineering/plans/duo-wave2/` is tracked on `duo-wave2`, every lane worktree has the package from git (C-6). Each builder reads it in their own checkout.

### 2.3 Services and databases

| Who | Database | Redis | Notes |
|---|---|---|---|
| Main checkout (W2-01, W2-12, merges) | `campus_crush_test` (the default) | 15 (the default) | one pytest session at a time |
| Lane Tic-tac-toe | `campus_crush_test_ttt` | 6 | |
| Lane Dots & Boxes | `campus_crush_test_dots` | 7 | |
| Lane Drop Four | `campus_crush_test_four` | 8 | |
| Lane Petals | `campus_crush_test_petals` | 9 | |
| Lane Rough Sketch | `campus_crush_test_sketch` | 10 | |
| e2e (Playwright) | `campus_crush_e2e` | 14 | Playwright starts it |
| Left alone | — | 11, 12, 13 (QA rig) | never use them |

The coordinator creates the lane databases once, after Gate 1:

```bash
cd "<repo>/backend"
for lane in ttt dots four petals sketch; do docker compose exec -T postgres createdb -U campus_crush "campus_crush_test_$lane"; done
docker compose exec -T postgres psql -U campus_crush -lqt | cut -d'|' -f1 | grep campus_crush_test_
```

- [ ] The last command lists all five lane databases. "already exists" from `createdb` is fine: the session fixture rebuilds the schema from migrations.

### 2.4 Lane worktrees (after Gate 1)

```bash
cd "<repo>"
git switch duo-wave2
git worktree add "C:/Users/abhay/Desktop/AI/cc-w2-ttt"    -b duo-w2-ttt    duo-wave2
git worktree add "C:/Users/abhay/Desktop/AI/cc-w2-dots"   -b duo-w2-dots   duo-wave2
git worktree add "C:/Users/abhay/Desktop/AI/cc-w2-four"   -b duo-w2-four   duo-wave2
git worktree add "C:/Users/abhay/Desktop/AI/cc-w2-petals" -b duo-w2-petals duo-wave2
git worktree add "C:/Users/abhay/Desktop/AI/cc-w2-sketch" -b duo-w2-sketch duo-wave2
for lane in ttt dots four petals sketch; do (cd "C:/Users/abhay/Desktop/AI/cc-w2-$lane/frontend" && npm ci); done
git worktree list
```

- [ ] `git worktree list` shows the five `cc-w2-*` worktrees, each on its `duo-w2-*` branch at the Gate 1 commit.
- [ ] Each lane's `frontend/node_modules` exists (`npm ci` exited 0).
- [ ] One builder per worktree. Two builders never share one.

**A lane's backend environment** (Git Bash, from the lane's `backend/`; 03 §7.3). Never `uv run`: a worktree has no `.venv`.

```bash
export TEST_DATABASE_URL=postgresql+asyncpg://campus_crush:campus_crush_local_only@localhost:5432/campus_crush_test_<lane>
export TEST_REDIS_URL=redis://localhost:6379/<6–10>
PY="C:/Users/abhay/Desktop/AI/Campus Crush/backend/.venv/Scripts/python.exe"
```

### 2.5 Ports

| Use | Port | Rule |
|---|---|---|
| The product owner's own `npm run dev` | 5173, 5174 | never stop a server you didn't start (00 §7) |
| e2e API (Playwright) | 8010 | main checkout only; must be free |
| e2e web (Playwright) | 5174, or `E2E_WEB_PORT=5295` when 5174 is taken | main checkout only |
| `check:bundle` (`vite preview`) | 4178 | main checkout only: two runs at once collide |
| Lane harness pages (C-1) | 5290 ttt (W2-03), 5291 dots (W2-05), 5292 four (W2-07), 5293 petals (W2-09), 5294 sketch (W2-11) | each lane's screen task serves its harness page there with Vite (05 §7.5), and nothing else. Lanes start no API and no e2e run (01 §5). Stop the server after each check |
| QA rig | 8020, 8021, 5175 | not used by Wave 2 |

Check a port before an e2e or bundle run: `netstat -ano | grep -E ":(8010|5174|5295|4178) .*LISTENING"`. A line for 8010 or 4178 means wait or ask. A line for 5174 means use `E2E_WEB_PORT=5295`.

### 2.6 Merging a lane back (W2-12)

```bash
cd "<repo>"
git switch duo-wave2
git status --porcelain                         # nothing but the pre-existing untracked entries
git diff --stat duo-wave2...duo-w2-ttt         # only the lane's files (01 §8) and config/activities.ts
git merge --no-ff duo-w2-ttt -m "merge: Wave 2 lane, Tic-tac-toe (rules and screen)"
```

- Merge in any order; Tic-tac-toe first is recommended (the e2e spec needs it).
- Run **Gate 2b** (§4.3) after each merge, before the next.
- No conflicts are expected: the five `available` flips are single-line hunks. A conflict means a lane touched a file it doesn't own. Abort with `git merge --abort` and send it back to the lane.

### 2.7 Teardown (the end of W2-12)

```bash
cd "<repo>"
for lane in ttt dots four petals sketch; do git worktree remove "C:/Users/abhay/Desktop/AI/cc-w2-$lane"; done
cd backend
for lane in ttt dots four petals sketch; do docker compose exec -T postgres dropdb -U campus_crush "campus_crush_test_$lane"; done
```

- If `git worktree remove` refuses, run `git -C "C:/Users/abhay/Desktop/AI/cc-w2-<lane>" status --porcelain`. Anything listed is work that wasn't merged: stop and report it. Never use `--force` on it.
- The lane branches stay. Deleting them is the product owner's call.

---

## 3. Tasks

### W2-01 — Foundation

**Objective.** Make every shared touch point ready at once, so the five lanes touch only their own files. It covers:
- backend: the kinds and migration, content, DTOs, the turn engine, dispatch, the earlier-runs query, the listed plumbing and the summary;
- app: types, mapping, catalogue, marks, the merge rule, PD-4, the finish, the shared turn parts and the stub screens.

It ends as two commits ([01 §4.1](01-blueprint.md#41-foundation-w2-01), [§5 Stage 1](01-blueprint.md#stage-1--foundation-w2-01-alone)).

**Dependencies.** §2.1 and §2.2 done. Runs alone, in the main checkout, on `duo-wave2`.

**Files** (01 §8's W2-01 row, plus G-1 and G-4). Paths under `backend/` or `frontend/src/`.
- **Backend, modify:**
  - `app/db/enums.py`, `app/modules/rooms/invitations.py`;
  - `app/modules/activities/{content.json, content.py, schemas.py, service.py, summary.py}`;
  - `app/modules/activities/rules/{__init__.py, classic.py, sealed.py, views.py, outcome.py}`;
  - `app/modules/realtime/publisher.py`;
  - `backend/openapi/openapi.json` (generated);
  - tests `tests/activities/{conftest.py, test_kinds.py, test_content.py, test_games_summary.py, test_run_list.py}`, `tests/realtime/test_activity_events.py`.
- **Backend, create:**
  - `migrations/versions/20261121_0036_duo_games_wave2.py`;
  - `app/modules/activities/private_content.json`;
  - `app/modules/activities/rules/{turns.py, ttt.py, dots.py, drop_four.py, petals.py, sketch.py}` (the last five as stubs);
  - `tests/activities/test_turns.py`.
- **App, modify:**
  - `types/duo.ts`, `services/activities/HttpActivityService.ts`, `services/api/schema.gen.ts` (generated);
  - `data/duoActivities.{json,ts}`, `config/{activities,games}.ts`, `lib/games/{moves,results}.ts`, `state/duo/activities.ts`;
  - `components/duo/activities/{useRun.ts, gameParts.tsx, answered.ts, finishSeen.ts, StonePaperScissors.tsx, NameGame.tsx, BookCricket.tsx, SealedRoundsGame.tsx}`;
  - `components/duo/games/{tilt.ts, marks/index.ts, marks/papers.tsx}` (papers is G-1), `components/duo/icons.ts`, `lib/motion.ts` (G-4), `pages/duo/DuoActivity.tsx`;
  - tests `services/activities/HttpActivityService.test.ts`, `lib/games/{results,catalogue}.test.ts`, `lib/duoRecommendations.test.ts`, `lib/duo.test.ts`, `lib/palette.test.ts`, `state/duo/activities.test.ts`, `pages/duo/DuoActivity.test.tsx`, `components/duo/activities/useRun.test.tsx`.
- **App, create:**
  - `lib/games/turns.ts`, `lib/games/{ttt,dots,dropFour,petals,sketch}.ts` (placeholders);
  - `components/duo/activities/useTurnMove.ts`, `components/duo/activities/{TicTacToe,DotsAndBoxes,DropFour,Petals,RoughSketch}.tsx` (stubs);
  - `components/duo/games/boards/rovingFocus.ts`, `components/duo/games/marks/{TicTacToe,DotsAndBoxes,DropFour,Petals,RoughSketch}.tsx`;
  - tests `lib/games/turns.test.ts`, `components/duo/activities/{useTurnMove,GameFinish}.test.tsx`, `components/duo/games/boards/rovingFocus.test.tsx`.

**Implementation requirements.**

*Commit 1, backend* (order of [03 §2.15](03-backend-guide.md#215-order-commit-and-done)):
1. Write the tests of [05 §2.2](05-testing-and-qa.md#22-w2-01-foundation-backend-commit) first ([03 §2.14](03-backend-guide.md#214-w2-01s-backend-tests), [§3.7](03-backend-guide.md#37-tests-testsactivitiestest_turnspy-pure-w2-01)). Run them; record the failure (unknown kinds, missing fields, missing modules).
2. The five members in **both** `ActivityKind` and `MomentKind`, in 03 §2.1's order ([03 §2.1](03-backend-guide.md#21-enum-values)).
3. Migration 0036, `down_revision = "c4d8f21a9e65"`, with exactly 02 §7's lists ([03 §2.2](03-backend-guide.md#22-migration-0036), [02 §7](02-architecture.md#7-database)).
4. Public content: edit `frontend/src/data/duoActivities.json`, then `cp` it over `backend/app/modules/activities/content.json`; add the seven `Content` fields ([03 §2.3](03-backend-guide.md#23-public-content)).
5. `private_content.json` (60 Petals words with hints, 80 sketch words) and `load_private`. Its messages name the list and index, never the word ([03 §2.4](03-backend-guide.md#24-private-content)).
6. The request and response models, exactly 02's ([03 §2.5](03-backend-guide.md#25-schemas), [02 §5.2–5.3](02-architecture.md#52-answers-requests)).
7. The five stubs: six functions each, `raise NotImplementedError` ([03 §2.6](03-backend-guide.md#26-the-five-rule-stubs)).
8. `rules/turns.py` in full ([03 §3](03-backend-guide.md#3-the-shared-turn-engine-rulesturnspy)).
9. The dispatch, each branch before any `round_keys` / `SINGLE_ROUND` lookup; `_new_content`'s five branches above the shared `earlier` query ([03 §2.7](03-backend-guide.md#27-dispatch), B-4).
10. `ACTIVITY_ROOM`: the five → `DuoRoom.GAMES` ([03 §2.8](03-backend-guide.md#28-rooms-invitations-and-presence)).
11. `summary._last_result`: a winner without a score, keyed on `"winner" in outcome` ([03 §2.9](03-backend-guide.md#29-the-games-summary)).
12. `_earlier_of_kind`, ended runs included; the shared query unchanged ([03 §2.10](03-backend-guide.md#210-earlier-runs-ad-1-pd-5), AD-1, PD-5).
13. The `listed` plumbing (`_answers(unread=…)`, `views`, `rules.view`, `view_for → RunOut | None`, the publisher skips on `None`), and `_broken` forwarding keyword arguments ([03 §2.11](03-backend-guide.md#211-listed-mode-view_for-and-the-publisher-ad-5-pd-3), PD-3, B-2).
14. The five conftest builders ([03 §2.12](03-backend-guide.md#212-test-builders)).
15. Regenerate `openapi.json` ([03 §2.13](03-backend-guide.md#213-openapi-regeneration)).
16. Commit `feat(duo): wave 2 kinds, content, DTOs and turn engine`. It includes `backend/openapi/openapi.json` and **both** content JSON files: the parity test needs them identical at this commit. `data/duoActivities.ts`'s constants go in commit 2.

*Commit 2, app* ([04 §2](04-frontend-guide.md#2-the-foundations-frontend-steps-w2-01)):

17. Write the tests of [05 §2.3](05-testing-and-qa.md#23-w2-01-foundation-app-commit) first. Run them; record the failure.
18. `npm run api:types`, then confirm the five generated DTO names (07 U-7).
19. Types and `runOf` mapping; the unknown-kind skip stays ([04 §2.1](04-frontend-guide.md#21-types-and-mapping)).
20. The six content constants ([04 §2.2](04-frontend-guide.md#22-content-constants)).
21. Five catalogue entries with `available: false`, the play order, tilts, icons and five marks ([04 §2.3](04-frontend-guide.md#23-catalogue-marks-tilts-and-icons)).
22. `answered` cases and the five in `FINISHING` ([04 §2.4](04-frontend-guide.md#24-the-per-kind-tables-a-new-kind-joins)).
23. `partnerMoved` per AD-14 and PD-6 ([04 §2.5](04-frontend-guide.md#25-whose-move-it-is-outside-the-game-ad-14-pd-6)).
24. The AD-6 stroke rule in `withServerRun`, `rough_sketch` only ([04 §2.6](04-frontend-guide.md#26-the-merge-rule-ad-6)).
25. PD-4 in `useRun.refresh`, nothing else in `useRun` ([04 §2.7](04-frontend-guide.md#27-userunrefresh-clears-its-own-failure-pd-4)).
26. `Finish`, `scoredFinish` (no `at` argument), `GameFinish`'s `finish` prop and the four call sites, the words identical ([04 §2.8](04-frontend-guide.md#28-the-finish-ad-7), [02 §6](02-architecture.md#6-the-finish)).
27. `turnLine`, `initialsOf`, `useTurnMove`, `useSteppedAway`, `gridStep`, `useRovingFocus`. No `sending` field, no `radioStep` ([04 §2.9](04-frontend-guide.md#29-the-shared-turn-screen-parts)).
28. The `momentText` / `starterFor` cases (`starterFor` → `null`) and the five placeholders ([04 §2.10](04-frontend-guide.md#210-moments-and-starters-ruling-33)).
29. The five stub screens (`GameShell` and "This game isn't open yet.", **no `useRun`**) and the five `LOADERS` entries ([04 §2.11](04-frontend-guide.md#211-stub-screens-and-loaders)).
30. G-1: `GraphPaper` gains `size = 64`, used for its rect's width and height only, so every Wave 1 mark renders unchanged ([04 §2.12](04-frontend-guide.md#212-graph-paper-for-the-boards-g-1)).
31. G-4: in `lib/motion.ts`, add `export const FINISH_HOLD_MS = 1000;` with its comment ("the pause before a finish seen live"). Make `LAST_BALL_HOLD_MS = FINISH_HOLD_MS`. Book Cricket keeps importing `LAST_BALL_HOLD_MS`.
32. The three palette rows (G-3, [04 §2.13](04-frontend-guide.md#213-palette-pairs-ad-13)).
33. The two AD-8 test rewrites ([04 §2.14](04-frontend-guide.md#214-w2-01-test-pins-ad-8-the-rest)).
34. Commit `feat(duo): wave 2 types, catalogue, marks and shared turn parts`, including `frontend/src/services/api/schema.gen.ts`.

**Expected outcome.**
- Nothing new on the Games screen; the five are `available: false`.
- A direct link to `/duo/:id/play/tic_tac_toe` shows the cover. Start opens the stub "This game isn't open yet.", which starts no run.
- Wave 1 looks and behaves exactly as before ([01 §4.1](01-blueprint.md#41-foundation-w2-01)).
- Every W2-01 test of 05 §2.2–§2.3 passes.

**Verification.** From `<repo>/backend` unless noted.

After commit 1:

```bash
.venv/Scripts/python.exe -m pytest tests/activities tests/rooms tests/realtime tests/db/test_migrations.py -q
.venv/Scripts/python.exe -m mypy app tests scripts migrations
.venv/Scripts/python.exe -m ruff check . && .venv/Scripts/python.exe -m ruff format --check .
cmp ../frontend/src/data/duoActivities.json app/modules/activities/content.json
export DATABASE_URL=postgresql+asyncpg://campus_crush:campus_crush_local_only@localhost:5432/campus_crush_test
.venv/Scripts/python.exe -m alembic upgrade head && .venv/Scripts/python.exe -m alembic downgrade -1 && .venv/Scripts/python.exe -m alembic upgrade head
unset DATABASE_URL
git grep -nE 'raise [A-Za-z_]+\(f["'"'"']' -- app/modules/activities/rules/
```

What passes means:
- pytest prints exactly `1 failed`: `FAILED tests/rooms/test_invitations.py::test_each_activitys_room_is_the_apps` (B-1). Everything else passes.
- mypy prints `Success: no issues found …`; ruff prints `All checks passed!` and `… files already formatted`.
- `cmp` prints nothing.
- The three `alembic` commands exit 0, against `campus_crush_test`, never `campus_crush` (B-3). Run them only when no pytest session is using that database.
- The last `git grep` prints nothing.

After commit 2 (from `<repo>/frontend`, then `backend`):

```bash
npx vitest run && npx tsc -b && npm run lint
git grep -n "useRun" -- src/components/duo/activities/TicTacToe.tsx src/components/duo/activities/DotsAndBoxes.tsx src/components/duo/activities/DropFour.tsx src/components/duo/activities/Petals.tsx src/components/duo/activities/RoughSketch.tsx
grep -c "available: false" src/config/activities.ts; grep -c "available: true" src/config/activities.ts
git grep -n "FINISH_HOLD_MS" -- src/lib/motion.ts
cd ../backend && .venv/Scripts/python.exe -m pytest tests/rooms/test_invitations.py tests/activities/test_content.py -q
```

What passes means:
- vitest has 0 failed;
- `tsc -b` and lint print nothing;
- the `useRun` grep prints nothing;
- the counts are `5` and `15`;
- `FINISH_HOLD_MS = 1000` and `LAST_BALL_HOLD_MS = FINISH_HOLD_MS` are both shown;
- pytest has 0 failed.

**Completion criteria.**
- [ ] Every W2-01 test written first and seen failing for the right reason (05 §1.7).
- [ ] Commit 1 is `feat(duo): wave 2 kinds, content, DTOs and turn engine`, with `openapi.json`. Its slice shows exactly the one B-1 red test.
- [ ] Migrations up, down, up passed on `campus_crush_test` (B-3).
- [ ] Commit 2 is `feat(duo): wave 2 types, catalogue, marks and shared turn parts`, with `schema.gen.ts`.
- [ ] The five generated DTO names recorded (`TttRunOut`, `DotsRunOut`, `DropFourRunOut`, `PetalsRunOut`, `SketchRunOut`, or the actual names).
- [ ] No stub screen calls `useRun`; the five are `available: false`.
- [ ] The SPS, NPAT, Book Cricket, `SealedRoundsGame` and Ruling 31 finish tests pass unchanged (05 §2.3).
- [ ] Gate 1 (§4.1) passed.

### W2-02 — Tic-tac-toe rules

**Objective.** Fill `rules/ttt.py`: X alternation across games (ended runs included), nine cells, the first line in `LINES` order, a ninth-move line is a win ([03 §4.1](03-backend-guide.md#41-tic-tac-toe-w2-02), [01 §4.2](01-blueprint.md#42-tic-tac-toe)).

**Dependencies.** Gate 1 passed. Worktree `C:/Users/abhay/Desktop/AI/cc-w2-ttt`, branch `duo-w2-ttt`, database `campus_crush_test_ttt`, Redis 6.

**Files.** Modify `backend/app/modules/activities/rules/ttt.py`. Create `backend/tests/activities/test_ttt.py`.

**Implementation requirements.**
1. Write the pure tests of [05 §2.4](05-testing-and-qa.md#24-w2-02-tic-tac-toe-rules), then the API tests. Run them; they fail with `NotImplementedError`.
2. Write `LINES`, `TttState` and `replay(order, cells)` (03 §4.1 "Public functions").
3. `new_content`: X is the previous Tic-tac-toe run's O (`earlier[-1]["order"][1]`, ended included), else the starter (03 §4.1 "Content", AD-1).
4. `clean` through `turns.clean_move`, with `problem(at)`: `at > 8` → `"out_of_range"`, then a taken cell → `"taken"` ([03 §3.3](03-backend-guide.md#33-refusals)).
5. `mover`: `order[len(moves) % 2]` until finished, then `None`. `finished`: a line, or nine moves. `outcome`: `{"winner": str(id) | None, "line": [c, c, c] | None}`.
6. `view` → `TttRunOut` per 03 §4.1's view table. `turn` is `None` once completed; `listed` is ignored.
7. Keep the stub's six signatures (03 §2.6). No exception message holds a value; no logging (03 §5.6).

**Expected outcome.** All 17 tests of 05 §2.4 pass. A Tic-tac-toe run plays through the API to a win, a draw or an end, with one moment and a "Last time" result.

**Verification** (from the lane's `backend/`, the §2.4 environment set for `ttt` / 6):

```bash
"$PY" -m pytest tests/activities/test_ttt.py -q
"$PY" -m pytest tests/activities -q
"$PY" -m mypy app tests scripts migrations
"$PY" -m ruff check . && "$PY" -m ruff format --check .
git diff duo-wave2...HEAD --stat
git grep -nE 'raise [A-Za-z_]+\(f["'"'"']' -- app/modules/activities/rules/
```

What passes means: 0 failed in both runs; mypy `Success`; ruff clean; the diff lists exactly the two files; the `git grep` prints nothing.

Lane diffs use the three-dot form (01 §5 Gate 2a): changes on the lane since it branched. It stays right after the coordinator merges other lanes into `duo-wave2`; the plain `git diff duo-wave2` would then also list their files.

**Completion criteria.**
- [ ] Tests first; the first run's `NotImplementedError` recorded.
- [ ] The 17 named tests exist and pass. `git grep -c "^async def test_\|^def test_" -- tests/activities/test_ttt.py` gives `17`.
- [ ] The lane's slice, mypy and ruff are green on `campus_crush_test_ttt` / Redis 6.
- [ ] The diff touches only `rules/ttt.py` and `tests/activities/test_ttt.py`.
- [ ] Committed `feat(activities): Tic-tac-toe`.

### W2-03 — Tic-tac-toe screen

**Objective.** Replace the stub with the Tic-tac-toe screen and board, then open the game ([04 §5](04-frontend-guide.md#5-w2-03--tic-tac-toe), [01 §4.2](01-blueprint.md#42-tic-tac-toe)).

**Dependencies.** W2-02 committed on `duo-w2-ttt`.

**Files.**
- Replace `frontend/src/components/duo/activities/TicTacToe.tsx` (the stub) and `frontend/src/lib/games/ttt.ts` (the placeholder).
- Create `frontend/src/components/duo/games/boards/TicTacToeBoard.tsx`, `frontend/src/components/duo/activities/TicTacToe.test.tsx` and `frontend/src/lib/games/ttt.test.ts`.
- Change **only** the `available` line of `tic_tac_toe` in `frontend/src/config/activities.ts`.

**Implementation requirements.**
1. `lib/games/ttt.ts` and its test first: `TTT_PLACES`, `cellName`, `tttMoveLine`, `markLine`, `tttMoment` ([04 §5.4](04-frontend-guide.md#54-words-libgamestttts)).
2. The board per [04 §5.2](04-frontend-guide.md#52-the-board-boardstictactoeboardtsx-fd-7):
   - `GraphPaper` at `size={300}` (G-1);
   - an X and an O `InkPath` mounted undrawn in each of the nine cells, plus one winning-line `InkPath` (AD-10, [04 §3.5](04-frontend-guide.md#35-inkpath-and-ad-10));
   - nine `memo` cell buttons ([04 §4.10](04-frontend-guide.md#410-performance-r-30-r-31-02-11)).
3. The screen per [04 §4](04-frontend-guide.md#4-the-game-screen-anatomy-all-five) and [§5.1, §5.3](04-frontend-guide.md#53-states):
   - `useRun`, `useTurnMove`, `useSteppedAway`, `turnLine`, the legend and the "Play here" pill;
   - one live region;
   - `GameFinish` with `scoredFinish("tic_tac_toe", run.winner, null, partner.name)`, or `finish={null}` when ended;
   - the header aside from `markLine`;
   - the hold for `FINISH_HOLD_MS` (never `LAST_BALL_HOLD_MS`, G-4).
4. Keyboard: `useRovingFocus(9, gridStep(3, 9), turn.picked ?? 0)` ([04 §5.5](04-frontend-guide.md#55-accessibility-responsive-performance)).
5. The tests of [05 §2.5](05-testing-and-qa.md#25-w2-03-tic-tac-toe-screen): SC1–SC15, "Ended as you moved", Hold, Aside.
6. Look at the screen on the lane's harness page on port 5290 ([05 §7.5](05-testing-and-qa.md#75-inside-a-lane-the-harness-page-c-1), C-1): every state of [04 §5.3](04-frontend-guide.md#53-states) at 390 × 844, 320 × 568 and 200% text, motion scrubbed at [04 §11](04-frontend-guide.md#11-visual-qa-per-screen)'s times, reduced motion too.
7. Flip `tic_tac_toe`'s `available` to `true`, **last**.

**Expected outcome.** The Tic-tac-toe screen passes SC1–SC15. The game is listed on the Games screen once merged.

**Verification** (from `C:/Users/abhay/Desktop/AI/cc-w2-ttt/frontend`):

```bash
npx vitest run src/components/duo/activities/TicTacToe.test.tsx src/lib/games/ttt.test.ts
npx vitest run && npx tsc -b && npm run lint
git grep -n 'preserveAspectRatio="none"' -- src/components/duo
git grep -n "LAST_BALL_HOLD_MS" -- src/components/duo/activities/TicTacToe.tsx src/components/duo/games/boards/TicTacToeBoard.tsx
git grep -nE "\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b" -- src/components/duo/activities/TicTacToe.test.tsx src/lib/games/ttt.test.ts
git diff duo-wave2...HEAD -- src/config/activities.ts
git diff duo-wave2...HEAD --stat
```

What passes means:
- the first run fails before the code and passes after;
- the full run has 0 failed; tsc and lint are silent;
- the three `git grep`s print nothing;
- the config diff is one hunk, `available: false` → `true`, inside `tic_tac_toe`;
- the stat lists only W2-02's two files, this task's five files and `config/activities.ts`.

**Completion criteria.**
- [ ] Tests first, failing for missing exports or elements.
- [ ] `git grep -nF` finds each SC1–SC15 name of 05 §2.1 in `TicTacToe.test.tsx`, plus `lands on the ended finish when the game was ended as you moved`.
- [ ] Full vitest, `tsc -b` and lint are green.
- [ ] Every mark mounted undrawn (AD-10): SC5 shows no ink call and SC6 shows exactly one.
- [ ] Looked at on the harness page (C-1): screenshots in `C:/Users/abhay/Desktop/AI/cc-w2-qa/shots/ttt/`; the server stopped and the junction removed (05 §9).
- [ ] `available: true` flipped last, one line.
- [ ] Committed `feat(duo): Tic-tac-toe screen`.
- [ ] Gate 2a (§4.2) passed for the lane.

### W2-04 — Dots & Boxes rules

**Objective.** Fill `rules/dots.py`: forty lines, sixteen boxes, the extra turn, a line closing two boxes counts both, and 8–8 is a draw (OQ-1 default A) ([03 §4.2](03-backend-guide.md#42-dots--boxes-w2-04), [01 §4.3](01-blueprint.md#43-dots--boxes)).

**Dependencies.** Gate 1. Worktree `cc-w2-dots`, branch `duo-w2-dots`, `campus_crush_test_dots`, Redis 7.

**Files.** Modify `backend/app/modules/activities/rules/dots.py`. Create `backend/tests/activities/test_dots.py`.

**Implementation requirements.**
1. Write the tests of [05 §2.6](05-testing-and-qa.md#26-w2-04-dots--boxes-rules), pure first. They fail with `NotImplementedError`.
2. Line ids `h(r, c) = 4r + c` and `v(r, c) = 20 + 5r + c`, box `4r + c`; `box_lines`, `boxes_of`, `DotsState`, `replay` (03 §4.2).
3. `new_content` → `{"order": [starter, other]}`; `earlier` unused.
4. `clean` through `turns.clean_move`, with `problem`: a drawn line → `"taken"`.
5. `mover` keeps the mover after a closed box and is `None` once all 16 boxes are owned. `outcome`: `{"winner": str(id) | None, "score": {str(a): n, str(b): m}}`, both members always present.
6. `view` → `DotsRunOut`, with `closed` per move, ascending (03 §4.2's view table).
7. Same signature, message and logging rules as W2-02.

**Expected outcome.** All 8 tests of 05 §2.6 pass. A full game through the API ends 8–8 with "Last time: a draw".

**Verification** (lane `dots` / 7): the W2-02 commands with `test_dots.py`.

What passes means: 0 failed; mypy and ruff clean; the diff shows only `rules/dots.py` and `tests/activities/test_dots.py`; the `git grep` prints nothing.

**Completion criteria.**
- [ ] Tests first; the `NotImplementedError` recorded.
- [ ] The 8 named tests pass (`git grep -c` gives `8`).
- [ ] The slice, mypy and ruff are green on `campus_crush_test_dots` / 7.
- [ ] The diff touches only the two files.
- [ ] OQ-1 default A named in the report.
- [ ] Committed `feat(activities): Dots & Boxes`.

### W2-05 — Dots & Boxes screen

**Objective.** The Dots & Boxes screen: the `vs` block, the board of padded diamond targets, the extra turn, box initials ([04 §6](04-frontend-guide.md#6-w2-05--dots--boxes)).

**Dependencies.** W2-04 committed on `duo-w2-dots`.

**Files.**
- Replace `frontend/src/components/duo/activities/DotsAndBoxes.tsx` and `frontend/src/lib/games/dots.ts`.
- Create `frontend/src/components/duo/games/boards/DotsBoard.tsx`, `DotsAndBoxes.test.tsx` and `lib/games/dots.test.ts`.
- Change only `dots_and_boxes`'s `available` line.

**Implementation requirements.**
1. `lib/games/dots.ts` and its test first ([04 §6.4](04-frontend-guide.md#64-words-libgamesdotsts)).
2. The board per [04 §6.2](04-frontend-guide.md#62-the-board-boardsdotsboardtsx-prototype-661679):
   - `GraphPaper` at `size={300}` (G-1);
   - 40 line `InkPath`s mounted undrawn (AD-10);
   - 16 `motion.text` initials from `initialsOf`;
   - the pick as a plain dashed `<path>` at full opacity (R-25);
   - 40 `<polygon role="button">` diamonds with the explicit focus stroke and `preventDefault` on Space (R-28).
3. The screen per [04 §4](04-frontend-guide.md#4-the-game-screen-anatomy-all-five) and [§6.1, §6.3](04-frontend-guide.md#63-states):
   - the `vs` block (photos hidden when it is narrower than 17rem of text as drawn, `useNarrowerThanText(17)`; 04 §3.9) and the "Draw this line" pill;
   - `dotsTurnLine`;
   - `scoredFinish("dots_and_boxes", run.winner, run.score, partner.name)`;
   - the hold for `FINISH_HOLD_MS`.
4. Keyboard: `useRovingFocus(40, dotsStep, turn.picked ?? 0)`.
5. The tests of [05 §2.7](05-testing-and-qa.md#27-w2-05-dots--boxes-screen), including "gives every line a padded target" and "draws the pick dashed at full opacity".
6. The harness-page look on port 5291, as W2-03 step 6, for [04 §6.3](04-frontend-guide.md#63-states)'s states, including the focus stroke on a diamond (Tab).
7. Flip `available`, last.

**Expected outcome.** SC1–SC15 pass. Every diamond is at least 51 px at 320 px wide, and no two overlap.

**Verification** (from `cc-w2-dots/frontend`): the W2-03 commands with `DotsAndBoxes.test.tsx`, `lib/games/dots.test.ts`, `DotsBoard.tsx` and `DotsAndBoxes.tsx`. Pass as W2-03.

**Completion criteria.**
- [ ] Tests first.
- [ ] Each SC1–SC15 name, the ended-as-you-moved test and the two named Dots tests are present and pass.
- [ ] Full vitest, `tsc -b` and lint are green; the three `git grep`s print nothing.
- [ ] Looked at on the harness page (C-1): screenshots in `cc-w2-qa/shots/dots/`; the server stopped and the junction removed.
- [ ] `available: true` last, one line; the diff only the lane's files.
- [ ] Committed `feat(duo): Dots & Boxes screen`.
- [ ] Gate 2a passed.

### W2-06 — Drop Four rules

**Objective.** Fill `rules/drop_four.py`: seven columns of six, four or more in a line through the last disc, and a 42nd-disc line is a win ([03 §4.3](03-backend-guide.md#43-drop-four-w2-06), [01 §4.4](01-blueprint.md#44-drop-four)).

**Dependencies.** Gate 1. Worktree `cc-w2-four`, branch `duo-w2-four`, `campus_crush_test_four`, Redis 8.

**Files.** Modify `backend/app/modules/activities/rules/drop_four.py`. Create `backend/tests/activities/test_drop_four.py`.

**Implementation requirements.**
1. Write the tests of [05 §2.8](05-testing-and-qa.md#28-w2-06-drop-four-rules), pure first. They fail with `NotImplementedError`.
2. `COLUMNS = 7`, `ROWS = 6`, `winning_line` (across, down, ↗, ↘ in that order; the whole run, sorted by column then row), `settle` (the line checked first), `FourState`, `replay` (03 §4.3).
3. `new_content` → `{"order": [starter, other]}`.
4. `problem`: `at > 6` → `"out_of_range"`, then a full column → `"full"`.
5. `mover`: alternate until finished. `outcome`: `{"winner": str(id) | None, "line": [[col, row], …] | None}`.
6. `view` → `DropFourRunOut`: columns bottom first; `line` as `DiscOut`s.
7. Same signature, message and logging rules.

**Expected outcome.** All 9 tests of 05 §2.8 pass.

**Verification** (lane `four` / 8): the W2-02 commands with `test_drop_four.py`. Pass as W2-02.

**Completion criteria.**
- [ ] Tests first; `NotImplementedError` recorded.
- [ ] The 9 named tests pass (`git grep -c` gives `9`).
- [ ] The slice, mypy and ruff are green on `campus_crush_test_four` / 8.
- [ ] The diff touches only the two files.
- [ ] Committed `feat(activities): Drop Four`.

### W2-07 — Drop Four screen

**Objective.** The Drop Four screen: the legend with initials, inked discs carrying their owner's initial, the ghost disc, "Drop it" ([04 §7](04-frontend-guide.md#7-w2-07--drop-four)).

**Dependencies.** W2-06 committed on `duo-w2-four`.

**Files.**
- Replace `frontend/src/components/duo/activities/DropFour.tsx` and `frontend/src/lib/games/dropFour.ts`.
- Create `frontend/src/components/duo/games/boards/DropFourBoard.tsx`, `DropFour.test.tsx` and `lib/games/dropFour.test.ts`.
- Change only `drop_four`'s `available` line.

**Implementation requirements.**
1. `lib/games/dropFour.ts` and its test first ([04 §7.4](04-frontend-guide.md#74-words-libgamesdropfourts)).
2. The board per [04 §7.2](04-frontend-guide.md#72-the-board-boardsdropfourboardtsx-fd-7):
   - `FOUR_BOARD` named in the board file;
   - 42 printed holes;
   - 42 ring `InkPath`s, fills and initials mounted from the start (AD-10);
   - initials ink on rani and paper on ink, measured by W2-01's palette rows (Ruling 29);
   - the ghost and its ticks;
   - seven column buttons.
3. The screen per [04 §4](04-frontend-guide.md#4-the-game-screen-anatomy-all-five) and [§7.1, §7.3](04-frontend-guide.md#73-states): the legend ("You" once when `initials.mine === "You"`), `scoredFinish("drop_four", run.winner, null, partner.name)`, the hold for `FINISH_HOLD_MS`.
4. Keyboard: `useRovingFocus(7, gridStep(7, 7), turn.picked ?? 3)`.
5. The tests of [05 §2.9](05-testing-and-qa.md#29-w2-07-drop-four-screen), including "puts an initial on every disc".
6. The harness-page look on port 5292, as W2-03 step 6, for [04 §7.3](04-frontend-guide.md#73-states)'s states.
7. Flip `available`, last.

A colour pair not in `palette.test.ts`: stop and report (02 §9).

**Expected outcome.** SC1–SC15 pass.

**Verification** (from `cc-w2-four/frontend`): the W2-03 commands for the Drop Four files. Pass as W2-03.

**Completion criteria.**
- [ ] Tests first.
- [ ] Each SC name, the ended test and "puts an initial on every disc" are present and pass.
- [ ] Full vitest, `tsc -b` and lint are green; the three `git grep`s print nothing.
- [ ] Looked at on the harness page (C-1): screenshots in `cc-w2-qa/shots/four/`; the server stopped and the junction removed.
- [ ] `available: true` last; the diff only the lane's files.
- [ ] Committed `feat(duo): Drop Four screen`.
- [ ] Gate 2a passed.

### W2-08 — Petals rules

**Objective.** Fill `rules/petals.py`: three offers stored with their hints, the setter's pick, letters, seven wrong letters, and the words kept secret on every channel ([03 §4.4](03-backend-guide.md#44-petals-w2-08), [01 §4.5](01-blueprint.md#45-petals), AD-3).

**Dependencies.** Gate 1. Worktree `cc-w2-petals`, branch `duo-w2-petals`, `campus_crush_test_petals`, Redis 9.

**Files.** Modify `backend/app/modules/activities/rules/petals.py`. Create `backend/tests/activities/test_petals.py`.

**Implementation requirements.**
1. Write the tests of [05 §2.10](05-testing-and-qa.md#210-w2-08-petals-rules), pure first, including the secrecy scan of [05 §5.1](05-testing-and-qa.md#51-secrecy-ad-3). They fail with `NotImplementedError`.
2. `WORD_KEY`, `guess_key`, `PetalsState`, `state_of`, `roles_of`, `picked_word`, `guesses_of` (03 §4.4).
3. `new_content`:
   - three offers drawn with `rand` without replacement from words in no earlier run's `offers` (ended included), else from the whole list;
   - each stored as `{"word", "hint"}` (PD-1, AD-1);
   - `PRIVATE` read as a module global, inside the function.
4. `clean` in 03 §4.4's order: the stored-key branch before the role checks; 425 `not_ready` for a letter before the pick; `{"letter": "repeated"}`.
5. `mover`: the setter, then the guesser, then `None`. `finished`: seven wrong letters, or every distinct letter found. `outcome`: `{"winner": str, "found": bool, "wrong": int}`.
6. `view` per 03 §4.4's view table:
   - offers only to the setter, while open, before the pick;
   - the word to the guesser only once completed;
   - the hint found by matching `content["offers"]`, never by indexing a dict with a word.
7. No message holds a word; no logging.

**Expected outcome.** All 12 tests of 05 §2.10 pass, including the secrecy scan.

**Verification** (lane `petals` / 9): the W2-02 commands with `test_petals.py`, plus `git grep -nE '\blog(ger)?\.(debug|info|warning|error|exception)' -- app/modules/activities/rules/`. Pass as W2-02; both `git grep`s print nothing.

**Completion criteria.**
- [ ] Tests first; `NotImplementedError` recorded.
- [ ] The 12 named tests pass (`git grep -c` gives `12`), including `test_petals_words_reach_only_whom_they_should`.
- [ ] The slice, mypy and ruff are green on `campus_crush_test_petals` / 9.
- [ ] The diff touches only the two files.
- [ ] Committed `feat(activities): Petals`.

### W2-09 — Petals screen

**Objective.** The Petals screen:
- the setter: the offer cards and watching;
- the guesser: the daisy, the blanks and 26 keys sending on one tap;
- the finish word strip.

([04 §8](04-frontend-guide.md#8-w2-09--petals))

**Dependencies.** W2-08 committed on `duo-w2-petals`.

**Files.**
- Replace `frontend/src/components/duo/activities/Petals.tsx` and `frontend/src/lib/games/petals.ts`.
- Create `frontend/src/components/duo/games/boards/Daisy.tsx`, `Petals.test.tsx` and `lib/games/petals.test.ts`.
- Change only `petals`'s `available` line.

**Implementation requirements.**
1. `lib/games/petals.ts` and its test first ([04 §8.4](04-frontend-guide.md#84-words-libgamespetalsts)).
2. The daisy per [04 §8.2](04-frontend-guide.md#82-the-parts):
   - seven `motion.g` petals, `FALL_ORDER`, the ground spots;
   - `SPRING.soft` with reduced-motion end states;
   - a fallen petal in rani (the guesser) or ink (the setter), FD-9.
3. The parts per 04 §8.2:
   - the keys: a ring and a strike `InkPath` mounted from the start on each of the 26 keys (AD-10), sized in px, the letters at `calc(15px*var(--unzoom,1))` under `useTextScale()` (04 §3.9), with hit rings on `--paper`, never muted (AD-13);
   - the blanks, including the setter's form;
   - the offer cards as a `radiogroup` with `moveRadio` and SPS's ring, `RING_REACH` defined in `Petals.tsx`.
4. The screen per [04 §8.1, §8.3](04-frontend-guide.md#83-states): the four phases, `petalsFinish`, the hold for `FINISH_HOLD_MS`.
5. Keyboard: `useRovingFocus(26, petalsStep, 0)`. Typing a letter focuses it and never sends (FD-4).
6. The tests of [05 §2.11](05-testing-and-qa.md#211-w2-09-petals-screen) (SC15 N/A).
7. The harness-page look on port 5293, as W2-03 step 6, for [04 §8.3](04-frontend-guide.md#83-states)'s states, both roles, including the keys at 320 px and 200% text.
8. Flip `available`, last.

**Expected outcome.** SC1–SC14 pass. Keys fit at 320 px and 200% text.

**Verification** (from `cc-w2-petals/frontend`): the W2-03 commands for the Petals files. Pass as W2-03.

**Completion criteria.**
- [ ] Tests first.
- [ ] Each SC1–SC14 name and the ended test are present and pass. SC15 is recorded as N/A.
- [ ] Full vitest, `tsc -b` and lint are green; the three `git grep`s print nothing.
- [ ] Looked at on the harness page (C-1): screenshots in `cc-w2-qa/shots/petals/`; the server stopped and the junction removed.
- [ ] `available: true` last; the diff only the lane's files.
- [ ] Committed `feat(duo): Petals screen`.
- [ ] Gate 2a passed.

### W2-10 — Rough Sketch rules

**Objective.** Fill `rules/sketch.py`: the word, the drawing (draw, then send) and its limits, three guesses with folded matching, strokes only in single-run responses, no `winner` ([03 §4.5](03-backend-guide.md#45-rough-sketch-w2-10), [01 §4.6](01-blueprint.md#46-rough-sketch), AD-3, AD-5, AD-15).

**Dependencies.** Gate 1. Worktree `cc-w2-sketch`, branch `duo-w2-sketch`, `campus_crush_test_sketch`, Redis 10.

**Files.** Modify `backend/app/modules/activities/rules/sketch.py`. Create `backend/tests/activities/test_sketch.py`.

**Implementation requirements.**
1. Write the tests of [05 §2.12](05-testing-and-qa.md#212-w2-10-rough-sketch-rules), pure first, including the listed-size test and the secrecy scan. They fail with `NotImplementedError`.
2. `SKETCH_KEY`, `SketchLimits.from_content`, `LIMITS`, `check_strokes` (in order: `too_many_points`, `out_of_bounds`, `time`, `too_large`), `fold`, `matches`, `roles_of`, `guesses_of` (03 §4.5).
3. `new_content`: a word from words in no earlier run, ended included, keyed `casefold().replace(" ", "")`, else any word. `PRIVATE` is read inside the function.
4. `clean` in 03 §4.5's order: the stored-key branch first; 425 `not_ready` for a guess before the drawing; `clean_text(minimum=1, maximum=40, field="text", lines=False)` (`too_short`, `invalid`).
5. `mover` and `finished` read only the **presence** of the `sketch` key. `outcome`: `{"guessed": bool, "tries": int}` with **no `winner` key**.
6. `view(..., *, listed)`:
   - the word to the drawer always, to the guesser once completed;
   - `strokes: None` when `listed`, with `has_drawing` from the key's presence; the placeholder payload is never read ([03 §2.11](03-backend-guide.md#211-listed-mode-view_for-and-the-publisher-ad-5-pd-3)).
7. No message holds a word; strokes never logged.

**Expected outcome.** All 19 tests of 05 §2.12 pass. The listed item of a full drawing is under 2 KB.

**Verification** (lane `sketch` / 10): the W2-02 commands with `test_sketch.py`, plus W2-08's logging `git grep`. Pass as W2-02.

**Completion criteria.**
- [ ] Tests first; `NotImplementedError` recorded.
- [ ] The 19 named tests pass (`git grep -c` gives `19`), including `test_sketch_listed_view_of_a_full_drawing_is_under_2_kb` and `test_sketch_word_reaches_only_whom_it_should`.
- [ ] The slice, mypy and ruff are green on `campus_crush_test_sketch` / 10.
- [ ] The diff touches only the two files.
- [ ] Committed `feat(activities): Rough Sketch`.

### W2-11 — Rough Sketch screen

**Objective.** The Rough Sketch screen:
- the drawer's pointer-only pad with its 60 s clock started by the first touch, no auto-send;
- the guesser's replay, Skip and Watch it again, and the guess field;
- the strokes fetch that never loses a loaded drawing.

([04 §9](04-frontend-guide.md#9-w2-11--rough-sketch), AD-6, AD-15)

**Dependencies.** W2-10 committed on `duo-w2-sketch`.

**Files.**
- Replace `frontend/src/components/duo/activities/RoughSketch.tsx` and `frontend/src/lib/games/sketch.ts`.
- Create `frontend/src/components/duo/games/boards/SketchPad.tsx` (`SketchPad`, `SketchView`), `frontend/src/components/duo/games/boards/SketchPad.test.tsx`, `RoughSketch.test.tsx` and `lib/games/sketch.test.ts`.
- Change only `rough_sketch`'s `available` line.

**Implementation requirements.**
1. `lib/games/sketch.ts` and its test first ([04 §9.4](04-frontend-guide.md#94-words-libgamessketchts)). **`TEN_SECONDS` is "10 seconds left."**, Wave 1's digit form (G-2).
2. The pad per [04 §9.2](04-frontend-guide.md#92-the-pad-and-the-view-boardssketchpadtsx):
   - pointer capture; points at least 4 units apart; the live `d` written with `setAttribute`;
   - stops at `ROUGH_SKETCH_MAX_POINTS` and at `ROUGH_SKETCH_DRAW_SECONDS × 1000` ms after the first touch;
   - nothing sends by itself; Clear resets the clock;
   - `memo`, so the seconds counter doesn't re-render it.
3. The view: a chained WAAPI replay from `replayPlan`; Skip; Watch it again; drawn at once with reduced motion, with no Skip or Watch it again (FD-6). It replays only until the first guess (Ruling 30).
4. The screen per [04 §9.1, §9.3](04-frontend-guide.md#93-states):
   - the phases; the seconds in the `aside`; "10 seconds left." and the stop lines in the live region;
   - the guesses list and the guess field (draft keyed by `guesses.length`);
   - `sketchFinish`; no hold.
5. The strokes fetch: holding `hasDrawing && strokes === null`, call `useRun().refresh()` once per run id, with its own "Opening the drawing…" state, and `Problem` with Try again on failure ([02 §8.3](02-architecture.md#83-the-single-run-fetch), AD-6).
6. Every sheet `<svg viewBox="0 0 1000 1000">`, with the default aspect ratio.
7. The tests of [05 §2.13](05-testing-and-qa.md#213-w2-11-rough-sketch-screen): SC15 N/A; SC10 replaced by "guesses with Enter in the field" and "Watch it again works with Enter"; the clock test at 50 s and 60 s.
8. The harness-page look on port 5294, as W2-03 step 6, for [04 §9.3](04-frontend-guide.md#93-states)'s states, both roles, including a live stroke on the pad and a replay of a three-stroke fixture drawing.
9. Flip `available`, last.

**Expected outcome.** SC1–SC14 (as adapted) and the AD-6 tests pass. A drawing survives a strokes-less copy at any version.

**Verification** (from `cc-w2-sketch/frontend`): the W2-03 commands for the Rough Sketch files, plus `src/components/duo/games/boards/SketchPad.test.tsx`, and:

```bash
git grep -n "Ten seconds" -- src
```

Pass as W2-03; the last command prints nothing.

**Completion criteria.**
- [ ] Tests first.
- [ ] Each applicable SC name, the two SC10 replacements, the four `SketchPad` tests, the three AD-6 / Ruling 32 tests, the clock test and the ended test are present and pass.
- [ ] Full vitest, `tsc -b` and lint are green; the `git grep`s print nothing.
- [ ] Looked at on the harness page (C-1): screenshots in `cc-w2-qa/shots/sketch/`; the server stopped and the junction removed.
- [ ] `available: true` last; the diff only the lane's files.
- [ ] OQ-3 (default A, with "10 seconds left.") and OQ-4 (default A) named in the report.
- [ ] Committed `feat(duo): Rough Sketch screen`.
- [ ] Gate 2a passed.

### W2-12 — Merge and verification

**Objective.** Merge the five lanes into `duo-wave2`, add the Tic-tac-toe e2e test, and verify the whole wave: full suites, CI equivalents, e2e, performance, visual and motion QA, and a whole-wave review ([01 §5 Stage 3](01-blueprint.md#stage-3--merge-and-verification-w2-12)).

**Dependencies.** All ten lane tasks committed, each lane past Gate 2a.

**Files.**
- `frontend/e2e/games.spec.ts` (the new test).
- Fixes only in the owning lane's files, or W2-01's files for a shared one, committed on `duo-wave2` as `fix(duo): …` / `fix(activities): …`.
- The local QA and performance files of [05 §6–§7](05-testing-and-qa.md#6-performance-tests) are never committed.

**Implementation requirements.**
1. Merge each lane (§2.6), Tic-tac-toe first. Gate 2b (§4.3) after each, before the next.
2. Confirm no lane changed a W2-01 file:
   - Run `git diff --stat <GATE1>..duo-wave2 -- <paths>`, where `<paths>` is W2-01's "Files" **minus the fifteen that lanes take over at Gate 1**: the five `rules/<game>.py` stubs, the five stub screens and the five `lib/games/<game>.ts` placeholders (01 §8).
   - It shows only `frontend/src/config/activities.ts`, five one-line hunks.
3. Add `two students play Tic-tac-toe to the end` to `frontend/e2e/games.spec.ts` with [05 §2.14](05-testing-and-qa.md#214-w2-12-merge-and-verification)'s values. Add `browserErrors.allowStatus(409)` only if the test exercises a retry (AD-12).
4. Measure the 100-run list ([05 §6.1](05-testing-and-qa.md#61-the-100-run-list-u-5)) and the main-thread tasks at 4× CPU ([05 §6.3](05-testing-and-qa.md#63-main-thread-tasks-at-4-cpu)). Record both.
5. Visual, motion and interaction QA ([05 §7](05-testing-and-qa.md#7-visual-and-motion-qa), [04 §11](04-frontend-guide.md#11-visual-qa-per-screen)) at 390 × 844, 320 × 568 and 200% text, with reduced motion, including:
   - a reconnect mid-Rough Sketch;
   - the offline check;
   - an unseen finish;
   - the phone checks, if a phone is available.
6. A whole-wave code review: one reviewer per lane, plus one for W2-01. Fix every Critical and Important finding in the owning files, then rerun the affected checks.
7. Update the ledger (`.superpowers/sdd/2026-11-20-duo-last-page/progress.md`; if it's missing, put its content in the report). Then §2.7's teardown.
8. Gate 3 (§4.4).

**Expected outcome.** `duo-wave2` holds all five games, open, green on every CI equivalent, with the measurements and QA evidence recorded. Nothing is pushed.

**Verification.** Gate 3's commands (§4.4).

**Completion criteria.**
- [ ] Five lanes merged, each followed by a green Gate 2b.
- [ ] No lane diff in a W2-01 file other than the five `available` flips.
- [ ] `grep -c "available: false" frontend/src/config/activities.ts` gives `0`, and `available: true` gives `20`.
- [ ] The new e2e test is in `games.spec.ts` and passes.
- [ ] The list latency p50 and max are recorded (a max over 500 ms is reported as a finding).
- [ ] The long-task results per routine are recorded.
- [ ] The QA screenshots are in `C:/Users/abhay/Desktop/AI/cc-w2-qa/shots/gate3/`, with every 05 §7.2 rule checked.
- [ ] The review is done; every Critical and Important finding is fixed and rechecked.
- [ ] Local QA and performance files deleted: `git status --porcelain` shows no new entry.
- [ ] Ledger updated; worktrees and lane databases removed.
- [ ] Gate 3 passed.

---

## 4. Stage gates

Each gate lists, in order:
- tests;
- lint and type checks;
- integration checks against Wave 1;
- UI inspection;
- CI-equivalent green.

**Resolve before proceeding.** A red item at a gate stops the stage (§1.3). It is fixed in the owning files, and the **whole** gate is run again from its first item.

Long runs (the full backend suite, the full e2e) go in the background with their output kept, e.g. `.venv/Scripts/python.exe -m pytest -q > "$TEMP/w2-gate1-backend.log" 2>&1; echo "exit=$?" >> "$TEMP/w2-gate1-backend.log"`, then `tail -5` the log. Never interrupt them.

### 4.1 Gate 1 — after W2-01 (both commits)

**B-1:** checked only after the app commit. Between the commits, `test_each_activitys_room_is_the_apps` is the one allowed red test, and `schema.gen.ts` lags `openapi.json`. At this gate both must be green.

*Tests*
- [ ] Gate 1 slice: `.venv/Scripts/python.exe -m pytest tests/activities tests/rooms tests/realtime tests/db/test_migrations.py -q` → 0 failed.
- [ ] Full backend suite: `.venv/Scripts/python.exe -m pytest -q` → 0 failed, no new skip, passed above the baseline's 1284. It includes `tests/security/` (the log-call scan, 03 §5.6).
- [ ] Full frontend suite: `npx vitest run` → 0 failed, above the baseline's 1142.
- [ ] Full e2e: `npm run test:e2e` → 0 failed (W2-01 changes Wave 1's finish call sites and the merge rule), apart from the sign-up and onboarding specs' known camera failure on this machine, recorded with its error and left to CI (05 §1.5).

*Lint and types*
- [ ] `ruff check .`, `ruff format --check .`, `mypy app tests scripts migrations` clean.
- [ ] `npx tsc -b`, `npm run lint` clean.

*Integration against Wave 1*
- [ ] Migrations up, down, up on `campus_crush_test` with the explicit `DATABASE_URL` (B-3; W2-01's commands).
- [ ] `.venv/Scripts/python.exe scripts/export_openapi.py && git diff --exit-code -- openapi/openapi.json` → exit 0.
- [ ] `npm run api:types && git diff --exit-code -- src/services/api/schema.gen.ts` → exit 0.
- [ ] `cmp` of the two content files prints nothing.
- [ ] The SPS, NPAT, Book Cricket, `SealedRoundsGame` and Ruling 31 finish tests pass unchanged.
- [ ] No stub calls `useRun`; `available: false` count is `5`.

*UI inspection* (05 §7.1's local QA spec, 390 × 844; compare with `shots/baseline/`)
- [ ] The Games screen is unchanged and lists none of the five.
- [ ] A Stone Paper Scissors finish and an ended game are identical to the baseline shots.
- [ ] Wave 1's covers draw unchanged (G-1).
- [ ] `/duo/<id>/play/tic_tac_toe` shows the cover; Start shows "This game isn't open yet.", plain centred text, with no menu.

*CI-equivalent*
- [ ] `npm run build` and `npm run check:bundle` → every chunk loads.
- [ ] Both audits (05 §8) report nothing new.

*Close*
- [ ] Both commits reviewed by someone other than the builder (or by the coordinator); every Critical and Important finding fixed and this gate rerun.
- [ ] W2-01's two commits are on `duo-wave2`, made there directly with no merge (C-2).
- [ ] `git rev-parse HEAD` recorded as `<GATE1>`. Lanes branch from it (§2.4).

### 4.2 Gate 2a — per lane, in its worktree, before the merge

*Tests*
- [ ] The rules task: `"$PY" -m pytest tests/activities -q` on the lane's own database and Redis → 0 failed; `"$PY" -m pytest tests/security/test_policy_docs.py -q` → 0 failed (no log call passes a masked key, 03 §5.6).
- [ ] The screen task: `npx vitest run` (full) → 0 failed.
- [ ] Each SC name that applies is present (`git grep -nF '<name>' -- <the screen test>`); N/A rows recorded (05 §2.1).

*Lint and types*
- [ ] `"$PY" -m mypy app tests scripts migrations`, `"$PY" -m ruff check .`, `"$PY" -m ruff format --check .` clean.
- [ ] `npx tsc -b`, `npm run lint` clean.

*Integration against Wave 1*
- [ ] `git diff duo-wave2...duo-w2-<lane> --stat` touches only the lane's files (01 §8) and its one `available` line. The lane's files include its rules stub, stub screen and `lib/games/<game>.ts` placeholder, which it owns from Gate 1.
- [ ] The secrecy and logging `git grep`s (05 §5.1) print nothing.
- [ ] The screen's `preserveAspectRatio`, `LAST_BALL_HOLD_MS` and date-literal `git grep`s print nothing.

*UI inspection* (on the lane's harness page, C-1; [05 §7.5](05-testing-and-qa.md#75-inside-a-lane-the-harness-page-c-1))
- [ ] The screen task's harness-page look is done: every state of the screen's states table at 390 × 844, 320 × 568 and 200% root text, motion scrubbed at 04 §11's times, reduced motion emulated, every 05 §7.2 rule holding. Screenshots in `C:/Users/abhay/Desktop/AI/cc-w2-qa/shots/<lane>/`.
- [ ] The harness server is stopped, its port is free and the `node_modules` junction is removed; `git status --porcelain` in the worktree lists nothing new.
- [ ] The real app with two students waits for Gate 2b and Gate 3: lanes start no API and no e2e run (01 §5).

*CI-equivalent*
- [ ] The lane-safe subset above is green.
- [ ] `npm run build` exits 0 in the lane's `frontend/`.
- [ ] `check:bundle`, the full backend suite and e2e wait for Gate 2b (port 4178; the shared S3 test bucket, 07 U-2).
- [ ] Both lane commits present: `git log --oneline duo-wave2..duo-w2-<lane>` shows `feat(activities): <Game>` and `feat(duo): <Game> screen`.

### 4.3 Gate 2b — per lane, in the main checkout, after its merge

*Tests*
- [ ] Right after the merge (01 §5): `.venv/Scripts/python.exe -m pytest tests/activities -q` → 0 failed (no other pytest session on `campus_crush_test`).
- [ ] `npx tsc -b` and `npx vitest run` → clean, 0 failed.
- [ ] The full backend suite, `.venv/Scripts/python.exe -m pytest -q` → 0 failed, no new skip. Run it in the background and finish it before the next merge.

*Lint and types*
- [ ] ruff check, ruff format and mypy clean; `npm run lint` clean.

*Integration against Wave 1*
- [ ] The OpenAPI and `api:types` diffs exit 0 (lanes change no schema).
- [ ] The `available: false` count dropped by exactly one.
- [ ] `git diff --stat <GATE1>..duo-wave2 -- <paths>` (W2-01's files minus the fifteen lanes take over; W2-12 step 2) shows only `available` flips.

*UI inspection* (05 §7.1's local QA spec, 390 × 844 and 320 × 568)
- [ ] The merged game: its cover, a game played to the finish, End game → "This game was ended. It won't count.".
- [ ] It appears on the Games screen.
- [ ] Wave 1's rows and covers are unchanged.
- [ ] Nothing overlaps and nothing scrolls sideways.

*CI-equivalent*
- [ ] `npm run build` and `npm run check:bundle` → every chunk loads (the new screen's chunk included).

### 4.4 Gate 3 — the wave (end of W2-12)

*Tests*
- [ ] Full backend suite → 0 failed, no new skip.
- [ ] `npm run lint && npx tsc -b && npx vitest run && npm run build` → green.
- [ ] Full e2e, `npm run test:e2e`, → 0 failed. It includes `two students play Tic-tac-toe to the end` and `games.spec.ts`, `activities.spec.ts`, `rooms.spec.ts` and `realtime.spec.ts` (01 §5). Flaky reruns are reported; the sign-up and onboarding specs' camera failure on this machine is recorded and left to CI (05 §1.5). Nothing under `frontend/src` is edited while it runs.

*Lint and types*
- [ ] ruff check, ruff format, mypy; `tsc -b`, lint, all clean.

*Integration against Wave 1*
- [ ] OpenAPI diff and `api:types` diff → exit 0.
- [ ] `npm run check:bundle` → every chunk loads, the five new screens included.
- [ ] Every EXISTING-MUST-STAY-GREEN test of 05 §3 passes (it's in the full runs above).

*Performance*
- [ ] The list latency (05 §6.1): five times, p50 and max recorded against ≤ 500 ms.
- [ ] Main-thread tasks (05 §6.3): zero long tasks per routine, or each reported with its profile.

*UI inspection* (05 §7)
- [ ] Every new game played in Edge at 390 × 844, 320 × 568 and 200% root text, to a finish and to an ended game.
- [ ] Motion scrubbed at 04 §11's times; the reduced-motion run shows only end states.
- [ ] Reload mid-game draws everything still; an unseen finish shows once.
- [ ] The offline check passes, and a reconnect mid-Rough Sketch keeps the drawing.
- [ ] Keyboard-only play works on every board.
- [ ] Optional, on Android (the emulator or a phone; 00 §7, 05 §7.4): the Dots & Boxes focus stroke on TAB, a Rough Sketch drawing by touch, each screen at Android's 200% text, "Remove animations", and Back. U-8 and U-9 are already resolved by the emulator probe; with no device, record "not checked".

*CI-equivalent*
- [ ] Every row of 05 §8 is green locally, the two audits included.

*Close*
- [ ] The whole-wave review is done, with every Critical and Important finding fixed and this gate rerun.
- [ ] The ledger is updated; worktrees and lane databases are removed.
- [ ] `git status --porcelain` lists nothing new.

---

## 5. The final hand-back

When Gate 3 is green, hand the wave back to the product owner with one report:

- [ ] **Where it is:**
  - the branch `duo-wave2` and its tip (`git rev-parse duo-wave2`);
  - `git log --oneline <BASE>..duo-wave2` (W2-01's two commits, ten lane commits, five merges, any fixes);
  - the confirmation that **nothing was pushed, merged to `main` or opened as a PR**.
- [ ] **Evidence per gate:** each command and the tail of its output; test counts against the baseline (backend 1284 passed, vitest 1142).
- [ ] **Measurements:**
  - the list latency (five times, p50, max, against ≤ 500 ms);
  - the long-task results per routine;
  - the QA screenshot folder.
- [ ] **Decisions taken on defaults:** OQ-1 A, OQ-2 A, OQ-3 A ("10 seconds left."), OQ-4 A, OQ-5 A ([07 §3](07-risks-and-open-questions.md#3-open-questions-for-the-product-owner)).
- [ ] **UNKNOWNs resolved or not** ([05 §10](05-testing-and-qa.md#10-unknowns-this-plan-depends-on), [07 §5](07-risks-and-open-questions.md#5-unknowns)):
  - U-1, framer-motion and the `animate` spy;
  - U-5, the list latency;
  - U-6, the performance and visual-QA harness (the lanes' harness pages included);
  - U-7, the generated DTO names;
  - U-8 and U-9 are resolved (07 §5); report the optional Android check's result, or "not checked".
- [ ] **Where the code and this package disagreed,** what was followed, and every open question with options and a recommendation.
- [ ] **The review's findings** and their fixes.
- [ ] **The ask:** whether to push `duo-wave2` and open a pull request to `main`. Nothing is pushed, merged or opened without the product owner's say-so (00 §5).
