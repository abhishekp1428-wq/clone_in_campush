# Duo Wave 2: implementation handoff

This package is everything you need to build Wave 2 of the Duo redesign ("The Last Page") in Campus Crush. Wave 2 adds five games: Tic-tac-toe, Dots & Boxes, Drop Four, Petals and Rough Sketch.

It is written for the coding agent who will implement Wave 2. The architect who led Wave 1 wrote it against the **baseline**: branch `duo-wave1-hardening` at commit `1658067`. That is Wave 1 as merged to `main` (`a29b030`, PR #15) plus the hardening fixes listed under Status. Once `duo-wave1-hardening` is merged, the baseline is `main`. Every file path, function name, signature and `path:line` in this package was checked against `1658067`.

**Where the package lives (C-6).** This package is committed to git on branch `duo-wave2-handoff`, which is based on `duo-wave1-hardening`. Once both are merged to `main`, `main` carries it. Every worktree and lane reads it from git, in its own checkout.

**Before you start**, pick the start point for branch `duo-wave2` (`06-execution-checklist.md` §2.2 has the commands):
1. If `main` contains both `1658067` and the package commit (`git merge-base --is-ancestor 1658067 main` exits 0 **and** `git cat-file -e main:docs/duo-wave2/README.md` exits 0), branch `duo-wave2` from `main`.
2. Otherwise, before that merge, branch `duo-wave2` from `duo-wave2-handoff`.

Then, on `duo-wave2`, `git merge-base --is-ancestor 1658067 HEAD` must exit 0 (or `git log --oneline` must show `1658067`), and `git ls-files docs/duo-wave2/README.md` must print the path. If either fails, stop: you are on code older than this package describes, or on a branch without the package. If the code has moved since, see "When the code and this package disagree" below.

## Read in this order

| # | Document | What it gives you | Read when |
|---|---|---|---|
| 1 | [00-ground-rules.md](00-ground-rules.md) | Engineering standards, what you may and may not touch, the decisions that are already made, how to handle ambiguity, and the local environment's traps | First, in full, before anything else |
| 2 | [01-blueprint.md](01-blueprint.md) | What Wave 2 is, feature by feature: what exists, what changes, what's new. Stages, dependencies and order | Second |
| 3 | [02-architecture.md](02-architecture.md) | Architecture decisions, data flow, API contracts, DTOs, database changes, state sync and realtime, how Wave 2 plugs into Wave 1 | Before writing any code |
| 4 | [03-backend-guide.md](03-backend-guide.md) | The rules engine for each game, validation, errors, secrecy, content, migrations, performance | Before any backend task |
| 5 | [04-frontend-guide.md](04-frontend-guide.md) | Screens, boards, design system, states, motion, responsive behaviour, accessibility, interactions | Before any frontend task |
| 6 | [05-testing-and-qa.md](05-testing-and-qa.md) | The test plan for every layer, acceptance criteria, CI gates, performance and security checks | Before writing tests, and at every gate |
| 7 | [06-execution-checklist.md](06-execution-checklist.md) | The sequential task list (W2-01 … W2-12), each with its requirements, files, dependencies, verification and completion criteria, plus the stage gates | Your working checklist, all the way through |
| 8 | [07-risks-and-open-questions.md](07-risks-and-open-questions.md) | Known risks with their mitigations, the questions this package deliberately leaves to the product owner, the unknowns, and the architect's rulings of 2026-11-23 (G-n, B-n, C-n, §7) | Before starting, and whenever something is unclear |

Documents 1–3 are the frame. Documents 4–6 are the detail you work from. Document 7 is where to look before you guess.

## Authority and precedence

1. **The product owner's explicit instructions** win over everything. In this project, the product owner is the person you are working for.
2. **The spec**, `docs/superpowers/specs/2026-11-20-duo-last-page-design.md`, is the binding product definition. This package interprets it and never overrides it. If you find a contradiction between the two, stop and flag it: see `00-ground-rules.md` §6.
3. **This package**, `docs/duo-wave2/`, is the single source of truth for how Wave 2 is built. It supersedes the earlier plan at `docs/superpowers/plans/2026-11-21-duo-last-page-wave2.md`. That plan was written before Wave 1's final fix passes, and some of its references are stale. This package keeps its decisions and test values and corrects what changed. Don't work from the old plan.
4. **The approved visual contract**, `docs/superpowers/specs/2026-11-20-duo-last-page-prototype.html`, also published at https://claude.ai/artifact/JhjjL5i3MS4ji4zGpF5zgz, decides how things look. Where a game has no full screen in the prototype, `04-frontend-guide.md` says what to build in the same language.
5. **The project's own guidance**, `frontend/AGENTS.md`, `frontend/DESIGN.md`, `frontend/PRODUCT.md`, `frontend/ARCHITECTURE.md` and `backend/README.md`, applies to everything. This package never relaxes it.
6. **The Wave 1 ledger**, `.superpowers/sdd/2026-11-20-duo-last-page/progress.md`, records every ruling made while Wave 1 was built. Its rulings bind Wave 2, and the ones that matter are restated in `00-ground-rules.md` §4. The ledger lives in a git-ignored folder, so it may be missing on a fresh clone. That's fine: §4 is complete.

## When the code and this package disagree

The code at `1658067` (the baseline) is what this package describes. If you find a mismatch:

- **A name or line moved but the meaning is the same.** Follow the code, and note the correction in your task report.
- **The behaviour is different from what this package says exists.** Stop. Don't "fix" either side on your own. Report it as an open question (`00-ground-rules.md` §6).

## Status

| | |
|---|---|
| Wave 1 | Complete and merged to `main` (`a29b030`, PR #15). CI is green. |
| Wave 1 hardening (the baseline) | Branch `duo-wave1-hardening`, tip `1658067`, based on `a29b030`. It fixes defects found while this package was researched. The run list survives one bad run. The kind CHECKs are pinned to the enums by a test. A game left out of the room map is refused cleanly. `already_answered` re-reads the run, and `useRun().refresh()` is a quiet single-run read. Paper contrast is measured for real. Date tests hold in any locale. Test pins are moved off Wave 2's names. It is fully verified:
- backend: full suite 1186 passed, 1 skipped; ruff, format and mypy clean; OpenAPI up to date;
- frontend: vitest 1098; tsc, lint and build clean; `check:bundle` 24/24; `npm audit` 0;
- e2e: 32/32. The full run had five specs failing under load, and those passed when rerun alone (`07-risks-and-open-questions.md` R-41).

It was not yet merged to `main` when this package was written. `02-architecture.md` §1 lists what it made existing. |
| This package | Committed on branch `duo-wave2-handoff`, based on `duo-wave1-hardening` (C-6). |
| Wave 2 | Not started. This package is the handoff. |
| Waves 3–5 | Carrom and Pen Fight; After dark; the landing page and docs. Out of scope here: don't build any part of them. |

## Glossary

| Term | Meaning |
|---|---|
| Duo | Two matched students, and the private space they share |
| Run | One play of one game: a row in `activity_runs`, with its answers in `activity_answers` |
| Kind | A game or activity type, an `ActivityKind` enum member (e.g. `book_cricket`) |
| Round key | The key one answer is stored under, matching `^[a-z0-9-]{1,40}$` (e.g. `r1`, `m3`, `r2-open`) |
| Two pens | The viewer's marks are rani (`--primary`); the other person's are ink (`--ink`) on paper |
| Lane | A game's two tasks (rules, then screen), built in its own git worktree in parallel with other lanes |
| Gate | The verification checkpoint at the end of a stage: Gate 1 (after W2-01), Gate 2a (each lane, before its merge), Gate 2b (each lane, after its merge), Gate 3 (the wave). Nothing proceeds past a red gate. |
| Harness page | A lane's scratch page that renders its screen with fixture runs and a mocked `useRun`, served by Vite on the lane's port, with no API or database (C-1; `05-testing-and-qa.md` §7.5) |
| AD-n, PD-n, FD-n | The architect's decisions (`02-architecture.md` §2.1), the package's decisions (`02` §2.2), the frontend guide's decisions (`04` §12) |
| G-n, B-n, C-n | The architect's rulings of 2026-11-23 (`07-risks-and-open-questions.md` §7) |
| OQ-n, R-nn, U-n | Open questions, risks and unknowns (`07` §3, §2, §5) |
| SCn | The screen checklist SC1–SC15 (`05-testing-and-qa.md` §2.1) |

## Package consistency record

**Date:** 2026-11-23. A final edit and audit of all nine documents against the code at `1658067` and against the spec.

**Applied everywhere:** AD-1 … AD-16; the baseline update (hardening `1658067` is the baseline, with its seven EXISTING items); the rulings G-1 … G-5, B-1 … B-5 and C-1 … C-6, with U-5 and U-6 (`07-risks-and-open-questions.md` §7, §5).

**Audited:**
- Task IDs W2-01 … W2-12, the gate names (Gate 1, 2a, 2b, 3) and file ownership agree in 01, 05 and 06. No file belongs to two tasks: the fifteen stub files pass from W2-01 to their lanes at Gate 1, and each lane owns only its own `available` line in `config/activities.ts` (01 §8).
- Every markdown link and heading anchor resolves (311 links). Every AD, PD, FD, OQ, R, U, SC, G, B and C reference points at a defined entry.
- The contracts match across 02, 03, 04, 05 and 06: type names and fields, answer types, round keys, error codes (`{"text": "invalid"}` included), the `Finish` shape and `scoredFinish(kind, winner, score, partnerName)` with no `at`, the `listed` flag, the quiet `refresh()` with PD-4, and `view_for` returning `None` (PD-3).
- Test names, counts and values in 05 and 06 match 03 and 04. Screen copy is identical wherever it is quoted, "10 seconds left." included.
- `1658067` is the baseline everywhere; `a29b030` appears only as history.
- 285 `path:line` references, mostly in 02, 03 and 04, were checked against the code; the wrong ones were corrected.
- No vague instruction remains. Every command uses `git grep`, never `rg`.

**Open UNKNOWNs** (`07-risks-and-open-questions.md` §5): U-1 (framer-motion and the test `animate` spy), U-2 (the shared S3 test bucket), U-3 (Redis indexes 12 and 13), U-4 (the hardening e2e result), U-5 (the 100-run list latency), U-6 (the untried performance, visual-QA and harness-page approach), U-7 (the generated DTO names), U-8 (`:focus-visible` on an SVG polygon in the WebView), U-9 (`getCoalescedEvents` in the WebView).
