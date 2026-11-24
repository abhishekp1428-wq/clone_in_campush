# Duo Wave 2: implementation handoff

This package is everything you need to build Wave 2 of the Duo redesign ("The Last Page") in Campus Crush. Wave 2 adds five games: Tic-tac-toe, Dots & Boxes, Drop Four, Petals and Rough Sketch.

It is written for the coding agent who will implement Wave 2. The architect who led Wave 1 wrote it against the **baseline**: branch `duo-wave1-hardening` at commit `f68d92d`. That is Wave 1 as merged to `main` (`a29b030`, PR #15), plus the Wave 1 hardening (PR #17), plus the backend's log and error policy and the Android fixes listed under Status, merged with `main` as it stood after PRs #16–#18. Once `duo-wave1-hardening` is merged to `main`, the baseline is `main`. Every file path, function name, signature and `path:line` in this package was checked against `f68d92d`.

**Where the package lives (C-6).** In git, at `docs/03-engineering/plans/duo-wave2/`. Its first version reached `main` in PR #18 at the old path `docs/duo-wave2/`. This version, moved into the engineering plans and brought up to date with `f68d92d`, is committed on `duo-wave1-hardening` and reaches `main` when that branch does. Every worktree and lane reads it from git, in its own checkout.

**Before you start**, pick the start point for branch `duo-wave2` (`06-execution-checklist.md` §2.2 has the commands):
1. If `main` contains both the baseline and this version of the package (`git merge-base --is-ancestor f68d92d main` exits 0 **and** `git cat-file -e main:docs/03-engineering/plans/duo-wave2/README.md` exits 0), branch `duo-wave2` from `main`.
2. Otherwise, before that merge, branch `duo-wave2` from `duo-wave1-hardening`.

Then, on `duo-wave2`, `git merge-base --is-ancestor f68d92d HEAD` must exit 0 (or `git log --oneline` must show `f68d92d`), and `git ls-files docs/03-engineering/plans/duo-wave2/README.md` must print the path. If either fails, stop: you are on code older than this package describes, or on a branch without this version of the package (a `main` that only has the old `docs/duo-wave2/` copy counts as without it). If the code has moved since, see "When the code and this package disagree" below.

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
2. **The spec**, [`docs/02-product-and-design/specs/2026-11-20-duo-last-page-design.md`](../../../02-product-and-design/specs/2026-11-20-duo-last-page-design.md), is the binding product definition. This package interprets it and never overrides it. If you find a contradiction between the two, stop and flag it: see `00-ground-rules.md` §6.
3. **This package**, `docs/03-engineering/plans/duo-wave2/`, is the single source of truth for how Wave 2 is built. It supersedes the earlier plan at [`docs/03-engineering/plans/2026-11-21-duo-last-page-wave2.md`](../2026-11-21-duo-last-page-wave2.md). That plan was written before Wave 1's final fix passes, and some of its references are stale. This package keeps its decisions and test values and corrects what changed. Don't work from the old plan. The Wave 1 plan is [`docs/03-engineering/plans/2026-11-20-duo-last-page.md`](../2026-11-20-duo-last-page.md).
4. **The approved visual contract**, [`docs/02-product-and-design/specs/2026-11-20-duo-last-page-prototype.html`](../../../02-product-and-design/specs/2026-11-20-duo-last-page-prototype.html), also published at https://claude.ai/artifact/JhjjL5i3MS4ji4zGpF5zgz, decides how things look. Where a game has no full screen in the prototype, `04-frontend-guide.md` says what to build in the same language.
5. **The project's own guidance**, `frontend/AGENTS.md`, `frontend/DESIGN.md`, `frontend/PRODUCT.md`, `frontend/ARCHITECTURE.md`, `backend/README.md` and the logging and error policy in [`docs/04-operations/SECURITY.md`](../../../04-operations/SECURITY.md) ("Logging and error reporting"), applies to everything. This package never relaxes it.
6. **The Wave 1 ledger**, `.superpowers/sdd/2026-11-20-duo-last-page/progress.md`, records every ruling made while Wave 1 was built. Its rulings bind Wave 2, and the ones that matter are restated in `00-ground-rules.md` §4. The ledger lives in a git-ignored folder, so it may be missing on a fresh clone. That's fine: §4 is complete.

## When the code and this package disagree

The code at `f68d92d` (the baseline) is what this package describes. If you find a mismatch:

- **A name or line moved but the meaning is the same.** Follow the code, and note the correction in your task report.
- **The behaviour is different from what this package says exists.** Stop. Don't "fix" either side on your own. Report it as an open question (`00-ground-rules.md` §6).

## Status

| | |
|---|---|
| Wave 1 | Complete and merged to `main` (`a29b030`, PR #15). CI is green. |
| Wave 1 hardening | Merged to `main` (PR #17, at `1658067`). It fixes defects found while this package was researched. The run list survives one bad run. The kind CHECKs are pinned to the enums by a test. A game left out of the room map is refused cleanly. `already_answered` re-reads the run, and `useRun().refresh()` is a quiet single-run read. Paper contrast is measured for real. Date tests hold in any locale (Copilot's PR #16 landed the same e2e regex fix). Test pins are moved off Wave 2's names. `02-architecture.md` §1 lists what it made existing. |
| The baseline, `f68d92d` | Branch `duo-wave1-hardening`: the hardening, plus these, merged with `main` after PRs #16–#18:
- **the documentation organised** into numbered categories (`docs/README.md`);
- **the backend's log and error policy** (`docs/04-operations/SECURITY.md`, "Logging and error reporting"; `03-backend-guide.md` §5.6): masked log keys, exceptions logged as type and frames, 422 bodies that never echo what was sent, and DEBUG, the email outbox and SQL echo allowed only under `APP_ENV` `local` and `test`;
- **the Android fixes** (`04-frontend-guide.md` §3.9): 200% text measured as drawn (`useNarrowerThanText`, `useMeasured`, the `campuscrush:textzoom` event), one reduced-motion switch that follows Android's "Remove animations" (`lib/reducedMotion.ts`), a status-bar scrim, Android Back offered to the page (`useAppBack`), the Lift's retarget under load, a live font-size change that keeps the app where it was, and a `capacitor.config.ts` that loads on Node 24.

The final verification at `f68d92d`:
- backend: full suite 1284 passed;
- frontend: vitest 1142; `tsc -b`, lint, build and `check:bundle` clean;
- e2e: the Duo, games, rooms and realtime specs pass. The specs that take a new student through sign-up and onboarding fail on this machine only: Edge's synthetic camera track ends mid-flow, then the page gets `NotFoundError`. The same failure reproduces on the old code at `1658067`, so it is this machine's camera service, not a regression. CI is the authority for those specs (`00-ground-rules.md` §7, `07-risks-and-open-questions.md` R-41). |
| This package | In git at `docs/03-engineering/plans/duo-wave2/` (C-6). The first version is on `main` (PR #18, at `docs/duo-wave2/`); this version is on `duo-wave1-hardening`. |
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

**Date:** 2026-11-23, updated 2026-11-24. A final edit and audit of all nine documents against the code at `1658067` and against the spec; then, on 2026-11-24, the package moved from `docs/duo-wave2/` to `docs/03-engineering/plans/duo-wave2/` and was brought up to date with `f68d92d`.

**Applied everywhere:** AD-1 … AD-16; the baseline update (hardening `1658067` made seven items EXISTING); the rulings G-1 … G-5, B-1 … B-5 and C-1 … C-6, with U-5 and U-6 (`07-risks-and-open-questions.md` §7, §5).

**The 2026-11-24 update** (baseline `f68d92d`):
- every path to a moved document (the spec, the prototype, the Wave 1 plan, the old Wave 2 plan, SECURITY.md) follows the reorganised `docs/`;
- the log and error policy is binding for Wave 2's backend code and tests (`03-backend-guide.md` §5.6, `05-testing-and-qa.md` §5.5), which closes OOS-1;
- 200% text is measured as drawn, never with a rem container query, and reduced motion goes through the one switch (`04-frontend-guide.md` §3.9), with R-42 for 200% text on Android;
- U-8 and U-9 are resolved by the emulator probe, and R-41 / U-4 carry the new verification;
- every `path:line` into a file changed since `1658067` was rechecked.

**Audited:**
- Task IDs W2-01 … W2-12, the gate names (Gate 1, 2a, 2b, 3) and file ownership agree in 01, 05 and 06. No file belongs to two tasks: the fifteen stub files pass from W2-01 to their lanes at Gate 1, and each lane owns only its own `available` line in `config/activities.ts` (01 §8).
- Every markdown link and heading anchor resolves (311 links). Every AD, PD, FD, OQ, R, U, SC, G, B and C reference points at a defined entry.
- The contracts match across 02, 03, 04, 05 and 06: type names and fields, answer types, round keys, error codes (`{"text": "invalid"}` included), the `Finish` shape and `scoredFinish(kind, winner, score, partnerName)` with no `at`, the `listed` flag, the quiet `refresh()` with PD-4, and `view_for` returning `None` (PD-3).
- Test names, counts and values in 05 and 06 match 03 and 04. Screen copy is identical wherever it is quoted, "10 seconds left." included.
- `f68d92d` is the baseline everywhere; `a29b030` and `1658067` appear only as history.
- 285 `path:line` references, mostly in 02, 03 and 04, were checked against the code; the wrong ones were corrected.
- No vague instruction remains. Every command uses `git grep`, never `rg`.

**Open UNKNOWNs** (`07-risks-and-open-questions.md` §5): U-1 (framer-motion and the test `animate` spy), U-2 (the shared S3 test bucket), U-3 (Redis indexes 12 and 13), U-5 (the 100-run list latency), U-6 (the untried performance, visual-QA and harness-page approach), U-7 (the generated DTO names). Resolved: U-4 (the baseline's e2e), U-8 (`:focus-visible` on an SVG polygon in the WebView) and U-9 (`getCoalescedEvents` in the WebView).
