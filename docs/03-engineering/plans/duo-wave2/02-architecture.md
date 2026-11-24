# 02 — Architecture

How Wave 2 is built on Wave 1: the decisions, who does what, how data moves, the exact contracts, the database change, state and sync, every shared table the new kinds join, security and performance.

Read [00-ground-rules.md](00-ground-rules.md) and [01-blueprint.md](01-blueprint.md) first. Unknowns and open questions are in [07-risks-and-open-questions.md](07-risks-and-open-questions.md).

Paths are relative to the repo root. Under `backend/`, `app/` and `tests/` are written without the prefix. Under `frontend/`, `src/` and `e2e/` are written without it. Every `path:line` is at the baseline, `f68d92d` (see [§1](#1-baseline-and-scope)).

---

## 1. Baseline and scope

**Baseline:** branch `duo-wave1-hardening` at `f68d92d`, or `main` once that branch is merged. It is Wave 1 as merged (`a29b030`, PR #15), plus the hardening fixes listed below (merged in PR #17 at `1658067`), plus the log and error policy and the Android fixes listed after them. This package is in git at `docs/03-engineering/plans/duo-wave2/` on `duo-wave1-hardening` (C-6); README "Before you start" says where `duo-wave2` is cut from. Before starting, confirm the baseline is in your history: `git merge-base --is-ancestor f68d92d HEAD` must exit 0.

The hardening made seven items that earlier drafts gave to W2-01 into **existing behaviour**. They are marked EXISTING throughout this package:

| Item | Commit | What now exists |
|---|---|---|
| AD-2 | `5cf31df` | `service.views(..., *, listed=True)` (`service.py:116-145`) guards each run's view in the run list. A view that raises logs one warning, `activity_run_view_failed` (run id, kind and exception type only), and that run is left out. `list_runs` passes `listed=True` (`service.py:725`). Single-run paths still raise. |
| AD-4 (part) | `3037c7e` | `tests/activities/test_kinds.py:124` `test_each_kind_check_in_the_database_allows_exactly_its_enum` compares each kind CHECK in `pg_constraint` with the enums. `:144` `test_a_run_of_every_kind_can_be_stored` stores one run of every `ActivityKind`. |
| B3 | `1365812` | A kind missing from `ACTIVITY_ROOM` is refused cleanly: `invitations.send` uses `ACTIVITY_ROOM.get` and returns 422 `invitation_invalid` `{activity: wrong_room}` (`rooms/invitations.py:154-157`). `gateway._enter` closes 1008 (`realtime/gateway.py:338-343`). |
| AD-8 (part) | `9bcbf36` | The unknown-kind fixtures use `"not_a_real_game"` (`HttpActivityService.test.ts:271`, `AppProvider.games.test.tsx:267`). `GamesIndex.test.tsx:141-143` scopes "7" to its own group's region. |
| AD-9 + quiet refresh | `7063adf`, `1658067` | `useRun`'s `already_answered` fallback calls `refreshActivity(duo.id, id)` (`useRun.ts:157-158`). `refreshActivity(duoId, runId)` is on `state/app-context.ts:148-149` and built in `AppProvider.tsx:1154-1157` through `activityCall`. `RunHandle.refresh()` (`useRun.ts:33`, `:188-197`) is a quiet read: no `busy`, and it never touches a failed answer's error. |
| AD-11 | `cc6bf91` | Date assertions use `formatShortDate`. The e2e stub regexes accept either day order (`e2e/games.spec.ts:122-124`, `:189`). |
| AD-13 | `76a0941`, `df4a7a9` | `palette.test.ts` reads the real `@utility on-paper` block. It asserts the paper pairs (`gamesOnPaper`), rani's pen on paper at 3:1, **rani on muted paper as never-use** (below 3:1), and a drift guard tying `bg-paper` to `on-paper`. |

After the hardening, the baseline gained three things outside the Duo's own modules that Wave 2 builds with. They change no contract in this document:

| Item | What now exists | Where Wave 2 follows it |
|---|---|---|
| The log and error policy | One processor chain masks secret and personal keys in every log line; exceptions are logged as type and frames, never their message; a 422 never echoes what was sent; `APP_ENV` `local` and `test` alone may log at DEBUG, use the email outbox or echo SQL. Policy: `docs/04-operations/SECURITY.md`, "Logging and error reporting". Code: `app/core/logging.py`, `app/core/errors.py`, `app/core/config.py`. Tests: `tests/security/`. | `03-backend-guide.md` §5.6, `05-testing-and-qa.md` §5.5 |
| 200% text measured as drawn | `hooks/useNarrowerThanText.ts` (`useNarrowerThanText`, `useTextScale`, `useMeasured`, `contentWidth`, `TEXT_ZOOM_EVENT`). Every Wave 1 layout that stacked with a rem container query now stacks from this measure. | `04-frontend-guide.md` §3.9 |
| Android shell behaviour | One reduced-motion switch (`lib/reducedMotion.ts`, `followReducedMotion`, fed by the app's `MotionSetting` bridge); a status-bar scrim (`components/layout/StatusBarScrim.tsx`, laid by `MobileFrame` and `DuoLayout`); Back offered to the page first (`hooks/useAppBack.ts`, `MainActivity`). | `04-frontend-guide.md` §3.9 |

**Scope.** This package covers Wave 2's five kinds and the shared changes they need. Nothing else in the app changes; see `00-ground-rules.md` §2.

---

## 2. Decisions

### 2.1 The architect's decisions

These are binding (`00-ground-rules.md` §4). The "Lands in" column says where each is specified and which task builds it.

| AD | Decision | Status at baseline | Lands in |
|---|---|---|---|
| AD-1 | The new kinds' "earlier runs" include **ended** runs. Tic-tac-toe X alternation and the Petals / Rough Sketch "already offered or drawn" words read every earlier run of the kind. Wave 1 kinds keep `_new_content`'s `NOT_ENDED` filter (`service.py:229`). A separate, kind-scoped query serves the new kinds. | Wave 2 | [§4.1](#41-start), PD-5; W2-01 (query), W2-02, W2-08, W2-10 (tests) |
| AD-2 | The run list survives one bad run. | **EXISTING** | [§4.5](#45-reading-the-list-a-single-run-events); the new kinds get it for free |
| AD-3 | Words stay secret. The Petals offers and the Rough Sketch word are server-chosen app content, so they may live in `run.content`. They never reach a member not entitled to them, in any view, list, event, outbox row, summary or log. The setter's chosen word is that member's answer, encrypted. | Wave 2 | [§10.3](#103-secrecy); W2-08, W2-10 |
| AD-4 | Migration `0036` (`down_revision = "c4d8f21a9e65"`) rewrites the CHECKs. Each new list is exactly 0035's final list plus the five; the downgrade restores 0035's lists. The CHECK-versus-enum test and the every-kind storage test exist. | **CHECK tests EXISTING**; migration Wave 2 | [§7](#7-database); W2-01 |
| AD-5 | Rough Sketch strokes appear only in a single run's own responses (start, get, answer, end). They never appear in the run list, the Duo snapshot or any realtime payload, the completed event included. Those carry `strokes: null, hasDrawing: true`. In listed mode the drawing is not decrypted. A listed view of a 600-point drawing serializes to under 2 KB. The `listed` flag is the one that already exists in `service.views`. | `listed` flag EXISTING; strokes rule Wave 2 | [§5.6](#56-listed-mode-and-strokes), PD-3; W2-01 (plumbing), W2-10 (sketch view, size test) |
| AD-6 | The app never loses a loaded drawing. `withServerRun` carries kept strokes onto an incoming copy with `strokes: null`, at any version. An equal-version copy *with* strokes replaces a kept copy without them. A Rough Sketch screen holding `hasDrawing && strokes === null` calls `useRun().refresh()`. | `refresh()` EXISTING; merge rule Wave 2 | [§8.2](#82-the-merge-rule-withserverrun), PD-4; W2-01, W2-11 |
| AD-7 | `GameFinish` keeps every prop except `kind`, `winner`, `score` and `partnerName`, which become `finish: Finish \| null`. | Wave 2 | [§6](#6-the-finish); W2-01 |
| AD-8 | Wave 1 test pins Wave 2 must update. The unknown-kind fixtures and the GamesIndex "7" are done. **Still W2-01:** the `duoRecommendations.test.ts` "everything played" rewrite and the `catalogue.test.ts` availability rewrite. | Part EXISTING | [§9](#9-integration-with-wave-1); W2-01 |
| AD-9 | `already_answered` re-reads the run; it never starts one. | **EXISTING** | [§4.2](#42-a-move-or-an-answer) |
| AD-10 | Every board keeps each possible mark mounted from the start, undrawn (`drawn=false`). `InkPath` animates only on a false→true flip while mounted (`components/motion/InkPath.tsx:41-59`). A reload renders marks drawn, with no motion. | Wave 2 | `04-frontend-guide.md`; W2-03, W2-05, W2-07, W2-09 |
| AD-11 | No test asserts a locale-formatted date literal. | **EXISTING** rule; new tests follow it | `05-testing-and-qa.md`; every task |
| AD-12 | An e2e spec that exercises a retry declares the expected 409 with `browserErrors.allowStatus(409)` (`e2e/support/test.ts:44-71`). | Wave 2 | W2-12 |
| AD-13 | Paper contrast is measured for real. Rani is never drawn on muted paper. Each new board colour pair is added to `palette.test.ts` before a board uses it. | **EXISTING** test; new rows Wave 2 | [§9](#9-integration-with-wave-1); W2-01 |
| AD-14 | Turn wording. Screens say "Your move" / "<Name>'s move", never "Your turn". A turn game counts as the viewer's turn on the Duo home and the Games row only when `turn === "me"` AND (the other has acted OR `startedBy === "them"`). | Wave 2 | [§8.4](#84-whose-move-it-is-outside-the-game), PD-6; W2-01 |
| AD-15 | Turn games have no clock. The 14-day idle end applies. Rough Sketch's 60 s is client-side, started by an explicit tap, with no auto-send. The server accepts a late drawing. A 24 KB guard applies to the drawing's JSON. | Wave 2 | [§4.4](#44-end-game-and-the-14-day-idle-end), [§10.2](#102-validation); W2-10, W2-11 |
| AD-16 | Wave 2 works on branch `duo-wave2`, cut from the baseline (from `main` or `duo-wave1-hardening`, C-6). W2-01 commits directly on it, with no merge (C-2). Lanes branch from it once W2-01's commits are on it and Gate 1 has passed. | Wave 2 | `01-blueprint.md` §5 |

### 2.2 Package decisions

These fill gaps the research marked MISSING, where the ADs, the spec and the old plan are silent. They are internal (storage shape, plumbing, wording that follows an AD). The product owner's open questions are in `07` §3.

| PD | Decision | Why | Task |
|---|---|---|---|
| PD-1 | Petals stores each offer **with its hint** in `run.content`: `{"setter", "guesser", "offers": [{"word": "PROXY", "hint": "campus slang"}, …3]}`. Views and rules never read the private list after start. | A word later removed from `private_content.json` would otherwise raise `KeyError` in every view of that run (backend research M2). It also keeps the hint the setter saw. | W2-01 (DTO docstring), W2-08 |
| PD-2 | `StrokeIn.points` is `list[Annotated[list[int], Field(min_length=3, max_length=3)]]`, not a `tuple`. The generated TS type is `number[][]`; `runOf` maps each point to the `SketchPoint` tuple. | A `tuple[int, int, int]` emits `prefixItems`, which changes `schema.gen.ts` in a way no Wave 1 DTO has needed (backend M9). The inner `Field` keeps the "exactly 3" refusal at the schema. | W2-01 |
| PD-3 | One `listed` flag runs from `list_runs` and the realtime publisher down to `sketch.view`. `service.views(listed=True)` passes it to `_answers` (the drawing row is not decrypted) and to `rules.view(..., listed=listed)`. `view_for(..., *, listed: bool = False) -> RunOut \| None` returns `None` only when `listed` and the view failed (already logged). `publisher.activity_changed` calls it with `listed=True` and skips that member on `None`. | AD-5 requires reusing the existing flag. That flag also means "leave a failing run out", so `view_for` has to say when it left its one run out. Without this, `[0]` raises `IndexError`. | W2-01 |
| PD-4 | `useRun().refresh()` clears an error that **its own earlier failure** set, on its next success. It never clears a failed answer's error. | The quiet refresh (`useRun.ts:188-197`) never clears its own failure. After "Try again" loads the drawing, the stale "couldn't connect" would stay above the Guess pill until the next send. See [07 R-33](07-risks-and-open-questions.md#23-app-design-and-accessibility). | W2-01 |
| PD-5 | The new kinds' earlier runs come from a new helper, `_earlier_of_kind(db: AsyncSession, match: Match, kind: ActivityKind) -> list[dict[str, Any]]` in `service.py`. It returns every earlier run's `content` of that kind in the Duo, ended included, ordered `ActivityRun.created_at, ActivityRun.id` (oldest first). The existing `earlier` query (`service.py:225-233`) is unchanged. | AD-1. | W2-01 |
| PD-6 | What "the other has acted" means per kind, for AD-14: Tic-tac-toe, Dots & Boxes, Drop Four → `moves.length > 0`; Petals → `pattern !== null \|\| guesses.length > 0`; Rough Sketch → `hasDrawing \|\| guesses.length > 0`. | AD-14 gives the rule in `moves.length`, which two kinds don't have. | W2-01 |

### 2.3 Structural decisions

**One flow, per-game rules.** `service.py` stays the single flow: start, answer, reveal, end, idle end, read. Each game is a pure rules module under `app/modules/activities/rules/`. The spec's package list names `turns.py` (spec `:368-371`). The spec's non-goal "no general game engine" holds: `turns.py` is a helper for the three board games, not an SDK.

**The shared turn engine, `rules/turns.py`.** Tic-tac-toe, Dots & Boxes and Drop Four share one move shape and one refusal order, so they share one module:

```python
@dataclass(frozen=True)
class Move:
    by: uuid.UUID
    at: int
    made_at: datetime

def order_of(run: ActivityRun) -> tuple[uuid.UUID, uuid.UUID]: ...   # content["order"], first mover first (same shape as cricket.order_of, cricket.py:84-86)
def move_key(n: int) -> str: ...                                     # f"m{n}"
def moves_of(run: ActivityRun, answers: Answers) -> list[Move]: ...  # m1, m2, … by whichever member holds each key; stops at the first missing key
def clean_move(run, viewer, round_key, answer, answers, *, mover: uuid.UUID | None,
               problem: Callable[[int], str | None], now: datetime) -> dict[str, Any]: ...
def move_outs(moves: Sequence[Move], viewer: uuid.UUID) -> list[MoveOut]: ...
```

`clean_move` checks in this order:
1. `viewer in order_of(run)`, else `not_your_part`.
2. `isinstance(answer, MoveAnswer)`, else `answer_invalid("answer", "wrong_type")`.
3. `(viewer, round_key)` already stored → return `{"at": answer.at, "madeAt": stored["madeAt"]}`. This branch is reached only by a retried command, because `service.answer` refuses `already_answered` first (`service.py:414-415`).
4. `mover == viewer`, else `not_your_part`.
5. `round_key == move_key(len(moves) + 1)`, else `answer_invalid("roundKey", "unknown")`.
6. `problem(answer.at)` gives a reason → `answer_invalid("at", reason)`.
7. Return `{"at": answer.at, "madeAt": now.isoformat()}`.

Petals and Rough Sketch have roles, not alternating moves, so they don't use `clean_move`. They use the same refusal vocabulary.

**Dispatch.** Every shared entry point gains one branch per new kind. Each branch sits **before** any `round_keys` / `SINGLE_ROUND` lookup, because those raise `KeyError` for an unlisted kind. The new kinds never join `SINGLE_ROUND`, `SEALED_ROUND_KINDS`, `CHOICE_KINDS` or the `rounds_reveal` tuple (`service.py:435-446`). Joining `SINGLE_ROUND` would make `all_in` mark them READY. The full list is in [§9](#9-integration-with-wave-1).

**Content and private content.**
- Public numbers go in the shared package: `content.json` and `frontend/src/data/duoActivities.json`, byte-identical (`tests/activities/test_content.py:21-26`).
  - `"petals": {"wrongLetters": 7, "offers": 3}`
  - `"roughSketch": {"guesses": 3, "maxPoints": 600, "maxBytes": 24576, "maxCoordinate": 1000, "drawSeconds": 60}`
- Word lists would give answers away, so they live only in the new server-only `app/modules/activities/private_content.json` (spec "Resolved after the builder check"):
  - `{"version": 1, "petals": {"words": [{"word", "hint"}, …60]}, "roughSketch": {"words": [string, …80]}}`
  - It loads at import as `PRIVATE: Final = load_private()` in `content.py`.
  - `load_private` raises `ValueError` naming the file, the list and the index of the bad entry (e.g. `private_content.json: petals.words[3]: …`), never the word, so a bad file never prints a private word into boot or CI logs (B-4; [03 §2.4](03-backend-guide.md#24-private-content)). The cases: a Petals word not matching `^[A-Z]{3,10}$`; a hint outside `PETALS_HINTS = ("campus slang", "everyday word")`; a sketch word not matching `^[A-Za-z]+( [A-Za-z]+)*$` or outside 2–24 characters; a duplicate in either list (sketch words compared case- and space-insensitively).
  - The file is never copied into the app.

---

## 3. Module responsibilities

### 3.1 Backend

| Module | Responsibility in Wave 2 | Status |
|---|---|---|
| `app/db/enums.py` | `ActivityKind` (`:177-194`) and `MomentKind` (`:206-225`, before `SONG_LOVED`) gain `TIC_TAC_TOE`, `DOTS_AND_BOXES`, `DROP_FOUR`, `PETALS`, `ROUGH_SKETCH`. `_keep_moment` needs the same value in both (`service.py:335-339`). | MODIFIED |
| `migrations/versions/20261121_0036_duo_games_wave2.py` | The CHECK rewrite ([§7](#7-database)). | NEW |
| `app/modules/rooms/invitations.py` | `ACTIVITY_ROOM` (`:42-58`): the five → `DuoRoom.GAMES`. | MODIFIED |
| `app/modules/activities/content.py` | `Content` gains `petals_wrong`, `petals_offers`, `sketch_guesses`, `sketch_max_points`, `sketch_max_bytes`, `sketch_max_coordinate`, `sketch_draw_seconds`. New: `PRIVATE_PACKAGE`, `PETALS_HINTS`, `PetalsWord(word, hint)`, `PrivateContent(petals_words, sketch_words)`, `load_private(path=PRIVATE_PACKAGE)`, `PRIVATE`. | MODIFIED |
| `app/modules/activities/schemas.py` | Five answer models in `Answer`; nine output models; five run DTOs in `RunOut` ([§5](#5-api-contracts)). | MODIFIED |
| `rules/turns.py` | The shared turn engine ([§2.3](#23-structural-decisions)). | NEW |
| `rules/ttt.py`, `dots.py`, `drop_four.py`, `petals.py`, `sketch.py` | Each game's rules. API: `new_content`, `clean`, `finished`, `mover`, `outcome`, `view`. W2-01 creates them as stubs whose functions `raise NotImplementedError`; each lane fills its own. | NEW |
| `rules/classic.py` `clean_answer` (`:120`) | One dispatch line per kind, beside the SPS / NPAT / cricket lines (`:133-138`), before `:139`. | MODIFIED |
| `rules/sealed.py` `complete` (`:26-41`), `status_of` (`:50-90`) | `complete` → `<game>.finished`. `status_of`, after the completed/ready checks (`:53-56`) → `"inProgress" if <game>.mover(run, answers) == viewer else "waitingForPartner"`. | MODIFIED |
| `rules/views.py` `view` (`:66`) | Gains `*, listed: bool = False`. One branch per kind before `:327`, spreading `base`; Rough Sketch also gets `listed=listed`. | MODIFIED |
| `rules/outcome.py` `outcome_of` (`:16-26`) | → `<game>.outcome(run, answers)`. | MODIFIED |
| `rules/__init__.py` | Its docstring (`:1-24`) lists the five kinds and their round keys. | MODIFIED (doc) |
| `service.py` | `_new_content` (`:220-273`): five branches calling `<game>.new_content(match, viewer, await _earlier_of_kind(...)[, rand=secrets.randbelow])`, at the top of the function, above the shared `earlier` query (`:225-233`) and so also before the `{}` fallback (`:273`). A Wave 2 start runs one earlier-runs query, not two (B-4; [03 §2.7](03-backend-guide.md#27-dispatch)). `_earlier_of_kind` (PD-5). `views` passes `listed` on to `_answers` and `rules.view` (PD-3). `view_for` gains `listed` (PD-3). | MODIFIED |
| `realtime/publisher.py` `activity_changed` (`:205-244`) | `view_for(db, cipher, run, member, listed=True)`; skips a member on `None` (PD-3). | MODIFIED |
| `summary.py` `_last_result` (`:61-76`) | An outcome with `"winner"` and no `"score"` gives `LastResult(winner=me\|them\|draw, summary=None, score=None, at)`. The test is `"winner" in outcome`, never truthiness. An outcome with both keeps today's path, byte-identical. | MODIFIED |

### 3.2 Frontend

| Module | Responsibility in Wave 2 | Status |
|---|---|---|
| `types/duo.ts` | `ActivityKind` (`:30-51`) gains the five. Five run interfaces `extends RunBase` (`:128-145`). The `DuoActivityRun` union (`:395-410`) and the `ActivityAnswer` union (`:413-427`) gain them ([§5](#5-api-contracts)). | MODIFIED |
| `services/activities/HttpActivityService.ts` | `RunDto` (`:14-27`) and five `runOf` cases (`:63-229`). `madeAt` is mapped with `Date.parse`. | MODIFIED |
| `data/duoActivities.json` / `.ts` | The two public sections, and the constants `PETALS_WRONG_LETTERS`, `PETALS_OFFERS`, `ROUGH_SKETCH_GUESSES`, `ROUGH_SKETCH_MAX_POINTS`, `ROUGH_SKETCH_MAX_COORDINATE`, `ROUGH_SKETCH_DRAW_SECONDS`. | MODIFIED |
| `config/activities.ts`, `config/games.ts` | Five `ACTIVITIES` entries (`available: false` until each screen task). The play group's kinds become `[…book_cricket, "dots_and_boxes", "tic_tac_toe", "drop_four", "petals", "rough_sketch"]`. | MODIFIED |
| `lib/games/moves.ts` `partnerMoved` | Five cases implementing AD-14 with PD-6. | MODIFIED |
| `lib/games/results.ts` | `Finish`, `scoredFinish` ([§6](#6-the-finish)). | MODIFIED |
| `lib/games/turns.ts` | `turnLine(run, opts)`, `initialsOf(myName, partnerName)`. | NEW |
| `lib/games/{ttt,dots,dropFour,petals,sketch}.ts` | Each game's words (names, move lines, moment, finish). W2-01 creates the moment placeholder; each lane owns its file after. | NEW |
| `state/duo/activities.ts` | `momentText` / `starterFor` cases (`starterFor` returns `null` for all five). The AD-6 merge rule in `withServerRun` (`:143-185`). | MODIFIED |
| `components/duo/activities/useRun.ts` | PD-4 only. `refresh`, `refreshActivity` and the `already_answered` re-read exist. | MODIFIED (one rule) |
| `components/duo/activities/gameParts.tsx` | `GameFinish` takes `finish` ([§6](#6-the-finish)). | MODIFIED |
| `components/duo/activities/useTurnMove.ts` | `useTurnMove`, `useSteppedAway` ([§8.5](#85-shared-turn-screen-parts)). | NEW |
| `components/duo/games/boards/rovingFocus.ts` | `gridStep`, `useRovingFocus`. | NEW |
| `components/duo/activities/answered.ts`, `finishSeen.ts` | Five `answered` cases; the five join `FINISHING` (`finishSeen.ts:28-34`). | MODIFIED |
| `pages/duo/DuoActivity.tsx` `LOADERS` (`:32-54`) | One entry per kind, the Wave 1 pattern: `tic_tac_toe: () => import("@/components/duo/activities/TicTacToe").then((m) => ({ default: m.TicTacToe }))`. `SCREENS` is derived (`:57-59`). | MODIFIED |
| `components/duo/activities/{TicTacToe,DotsAndBoxes,DropFour,Petals,RoughSketch}.tsx` | The screens. In W2-01 they are stubs: `GameShell` plus the plain centred line "This game isn't open yet.". Stubs **never call `useRun`**, so they never start a run against the backend stubs. | NEW |
| `components/duo/games/boards/{TicTacToeBoard,DotsBoard,DropFourBoard,Daisy,SketchPad}.tsx` | Each game's board, owned by its lane. | NEW |
| `components/duo/games/marks/*`, `tilt.ts`, `components/duo/icons.ts` | Five marks, tilts and icons. | NEW / MODIFIED |
| `components/duo/games/marks/papers.tsx` | `GraphPaper` gains an optional `size` prop, default 64 (today's size), used for the pattern rect's width and height only, so every Wave 1 mark renders unchanged. Tic-tac-toe and Dots & Boxes draw on it at `size={300}` (G-1). | MODIFIED |
| `lib/motion.ts` | `FINISH_HOLD_MS = 1000`, the pause before a finish seen live; `LAST_BALL_HOLD_MS = FINISH_HOLD_MS`, so Book Cricket's hold is unchanged. Wave 2 screens use `FINISH_HOLD_MS` (G-4). | MODIFIED |

---

## 4. Data flow

### 4.1 Start

1. Cover → Start (or Play with <Name>) → the screen mounts → `useRun(duo, KIND, {unseen})`, whose start effect (`useRun.ts:78-96`) calls `startActivity(duo.id, kind)` → `POST /v1/duos/{duoId}/activity-runs {kind}`.
2. `router.post_run` → `START_LIMIT` → `service.start` (`service.py:276-316`):
   - `member_duo` (404 / 410);
   - `_open_run` returns the open run (200, resumed) or nothing;
   - with no open run: `allowances.spend(feature_use)` → `_new_content` → `INSERT … ON CONFLICT DO NOTHING` on the partial unique index `(match_id, kind) WHERE status <> 'completed'`. A lost race re-reads the other member's run.
3. `_new_content` for the five calls `<game>.new_content(match, viewer, earlier[, rand=secrets.randbelow])`, with `earlier = await _earlier_of_kind(db, match, kind)` (PD-5, AD-1):

| Kind | `content` stored |
|---|---|
| `tic_tac_toe` | `{"order": [x_id, o_id]}`. X = `earlier[-1]["order"][1]` when there is an earlier run (ended included), else the starter (Ruling 25). |
| `dots_and_boxes`, `drop_four` | `{"order": [starter_id, other_id]}` |
| `petals` | `{"setter": starter_id, "guesser": other_id, "offers": [{"word", "hint"} ×3]}`. The words are drawn with `rand` without replacement from words in no earlier run's `offers`. If fewer than three remain, from the whole list (PD-1, AD-1). |
| `rough_sketch` | `{"drawer": starter_id, "guesser": other_id, "word": w}`. `w` is drawn with `rand` from words in no earlier run's `word`. If none remain, from the whole list. |

4. Emit `started` (ids only). Commit. Respond 201 with the starter's single-run view.
5. The app: `activityCall` → `applyRun` → `withActivityRun` → `withServerRun`. `useRun` reads `duo.runs` by id and kind (`useRun.ts:98`).

### 4.2 A move or an answer

1. The board's `tap(at)` or the pill's `play()` (`useTurnMove`), or the Petals key, Petals offer confirm, Send it or Guess → `useRun().answer(roundKey, value)`.
   - `answer` keeps one `clientCommandId` per `runId:roundKey:JSON(value)` (`useRun.ts:147-149`).
   - It calls `answerActivity` → `POST …/activity-runs/{runId}/answers {clientCommandId, roundKey, answer}`.
2. `service.answer` (`service.py:379-462`):
   1. `member_duo` → `_locked_run` (`SELECT … FOR UPDATE`; the run must belong to the Duo). Load and decrypt the run's answers. `now = _now()` (`:392`).
   2. **Retry check** (`:393-410`). If this member already has a row with this `clientCommandId`, compare `round_key` and the stored answer with `rules.clean_answer(...)` of this body. Equal → 200 with the run, version untouched. Unequal → 422 `client_command_id_reused`. This runs **before** `run_closed`, so each game's `clean` must handle a stored key on a completed run without raising.
   3. `run.status is not OPEN` → 409 `run_closed` (`:412-413`).
   4. `(viewer, round_key)` stored → 409 `already_answered` (`:414-415`).
   5. `clean_answer` → `<game>.clean(...)`: legality, turn, bounds ([§5.5](#55-errors)).
   6. Insert the AES-GCM answer. `_touch` (version + 1). Emit `answered` with the round key.
   7. `all_in` is always `False` for the new kinds. If `complete` (→ `<game>.finished`): COMPLETED, `completed_at`, `outcome_of` (→ `<game>.outcome`), `keeps_moment` (always `True` for these kinds, `sealed.py:93-104`) → `_keep_moment`, emit `completed`.
   8. Commit. Respond 201 with the mover's single-run view.
3. The app applies the response. On `already_answered` it re-reads the run (EXISTING, AD-9). On any other failure `useRun` keeps the error and the lost answer until a copy of the run shows it landed (`useRun.ts:100-110` via `answered.ts`).
4. The other device gets `activity:answered {duoId, runId, kind, roundKey, by}` → `activityService.get` → `applyRun` (`AppProvider.tsx:1585-1603`).

### 4.3 Completion: outcome, moment, summary

| Kind | `outcome` stored | `games[kind].last` | Moment |
|---|---|---|---|
| `tic_tac_toe` | `{"winner": id \| None, "line": [c, c, c] \| None}` | winner me / them / draw, `summary: None`, `score: None` | one, `MomentKind.TIC_TAC_TOE` |
| `dots_and_boxes` | `{"winner": id \| None, "score": {id: n, id: n}}` | today's path: e.g. `summary "9 to 7"` | one |
| `drop_four` | `{"winner": id \| None, "line": [[col, row], …] \| None}` | winner, no score | one |
| `petals` | `{"winner": id, "found": bool, "wrong": int}` | winner, no score | one |
| `rough_sketch` | `{"guessed": bool, "tries": int}`. **No `winner` key**: a `None` winner would read as "draw". | `winner: None`: the row shows "Played N times" only (Ruling 26) | one |

- The app sees a newly completed, not-ended run → `finishedSince` → `refreshGames(duoId)` (`AppProvider.tsx:1077-1086`). That re-reads `GET /v1/duos/{id}` for `games`. This is generic, so there is no per-kind code.
- The moment's words come from `momentText` → `lib/games/<game>.ts` `<game>Moment(run, partnerName)`.

### 4.4 End game and the 14-day idle end

- **End game:** `POST …/end` → `service.end` (`service.py:639-654`).
  - An OPEN run → `_end_run` (`:629-636`): COMPLETED, `outcome = {"ended": {"by": <id>}}`, no moment, emit `completed` with `by`.
  - A COMPLETED run comes back unchanged (200).
  - The new kinds are never READY.
- **Idle end:** `end_idle` (`:657-683`), hourly through `end_idle_job` (`:686-697`). It ends runs with `updated_at < now − 14 d`, `by: null`. Turn games have no other clock (AD-15). A turn waits indefinitely within those 14 days, and every move resets `updated_at`.
- **Views of an ended run** (all five):
  - `turn: null` and `winner: null` (`guessed: null` for Rough Sketch). `ended: true` comes from `base` (`views.py:82`).
  - The Petals guesser and the Rough Sketch guesser see the word once the run is completed, ended included. The Petals unpicked offers are never shown.
  - Nothing may assume the game was played out: a view must render any prefix of moves.

### 4.5 Reading: the list, a single run, events

| Path | Server call | Strokes | On a failing view |
|---|---|---|---|
| Duo open, reconnect (`AppProvider.tsx:1114-1139`, `:1427-1432`) | `GET …/activity-runs?limit=100` → `list_runs` → `views(listed=True)` | `null` | run left out, one warning (EXISTING, AD-2) |
| Start, answer, get, end responses | `views([run])` | included once sent | raises (500) |
| `activity:answered` / `activity:ready` | ids only → app `GET …/activity-runs/{runId}` | included | raises (the app ignores the failure until the next load) |
| `activity:started / revealed / completed / updated` | `view_for(..., listed=True)` per member (PD-3) | `null` | that member is skipped, one warning |
| Outbox row `activity.changed` | `_changed` (`service.py:157-169`): `{duoId, runId, kind, change, by, roundKey}` | never | n/a |

---

## 5. API contracts

### 5.1 Endpoints

There are no new endpoints. Wave 2 uses the existing activity routes (`router.py`, prefix `/v1/duos/{duo_id}/activity-runs`):

| Method and path | Used for | Limit |
|---|---|---|
| `POST ""` `{kind}` | start or resume (201 / 200) | `START_LIMIT` 60/60 s |
| `GET ""` `?kind&status&limit≤100` | the run list (listed mode) | — |
| `GET /{run_id}` | one run (strokes included) | — |
| `POST /{run_id}/answers` `AnswerIn` | a move, pick, letter, drawing or guess (201 / 200 retry) | `ANSWER_LIMIT` 120/60 s |
| `POST /{run_id}/end` | End game | `ANSWER_LIMIT` |

`AnswerIn` is unchanged: `{clientCommandId: ^[A-Za-z0-9_-]{8,64}$, roundKey: ^[a-z0-9-]{1,40}$, answer: Answer}` (`schemas.py:155-162`). JSON is camelCase, and unknown fields are refused (`ApiModel`, `core/schemas.py:9-22`).

### 5.2 Answers (requests)

Pydantic, added to `schemas.py` before the `Answer` union, which gains the five as members (discriminator `type`):

```python
# A shape guard for one drawing: strokes per drawing, and points per stroke. The
# total across strokes is the rules' limit (content roughSketch.maxPoints).
SKETCH_SHAPE_MAX = 600


class MoveAnswer(ApiModel):
    """Tic-tac-toe, Dots & Boxes, Drop Four: one move. ``at`` is a cell (0-8), a line
    (0-39) or a column (0-6); each game refuses what its own board doesn't have."""

    type: Literal["move"]
    at: int = Field(ge=0, le=39)


class WordPickAnswer(ApiModel):
    """Petals: the setter's word, by its place among the three offered."""

    type: Literal["word_pick"]
    choice: int = Field(ge=0, le=2)


class LetterAnswer(ApiModel):
    """Petals: one guessed letter."""

    type: Literal["letter"]
    letter: str = Field(pattern=r"^[A-Z]$")


class StrokeIn(ApiModel):
    """One stroke: points as [x, y, t], board units 0-1000 and ms since the first touch."""

    points: list[Annotated[list[int], Field(min_length=3, max_length=3)]] = Field(
        min_length=1, max_length=SKETCH_SHAPE_MAX
    )


class SketchAnswer(ApiModel):
    """Rough Sketch: the whole drawing, sent once (draw, then send)."""

    type: Literal["sketch"]
    strokes: list[StrokeIn] = Field(min_length=1, max_length=SKETCH_SHAPE_MAX)


class WordGuessAnswer(ApiModel):
    """Rough Sketch: one guess at the word."""

    type: Literal["word_guess"]
    text: str = Field(max_length=40)
```

TypeScript, added to `ActivityAnswer` in `types/duo.ts`:

```ts
export type SketchPoint = [x: number, y: number, t: number];
export interface SketchStroke { points: SketchPoint[] }

  | { type: "move"; at: number }
  | { type: "word_pick"; choice: number }
  | { type: "letter"; letter: string }
  | { type: "sketch"; strokes: SketchStroke[] }
  | { type: "word_guess"; text: string }
```

What each game **stores** (encrypted, one row per member and key):

| Answer | Stored payload |
|---|---|
| move | `{"at": n, "madeAt": "<ISO 8601, the server's now>"}` |
| word_pick | `{"word": "PROXY"}` (the picked offer's word) |
| letter | `{"letter": "A"}` |
| sketch | `{"strokes": [[[x, y, t], …], …]}` (the checked strokes) |
| word_guess | `{"text": "<clean_text result>"}` |

### 5.3 Runs (responses)

Pydantic, added to `schemas.py`. The `RunOut` union (`:450-465`) gains the five run DTOs. Each extends `RunBase` (`:187-198`, which already has `ended` and `version`). **`turn` is null whenever the run is completed, ended included.**

```python
class MoveOut(ApiModel):
    """One move: who made it, where (a cell, line or column), and when the server took it."""

    by: Side
    at: int
    made_at: datetime


class TttRunOut(RunBase):
    """Tic-tac-toe. ``mark``: the viewer's ("x" moves first). ``board``: nine cells, row by
    row. ``turn``: who moves next; null once completed. ``line``: the three winning
    cells, or null. ``winner``: null while playing and on an ended run."""

    kind: Literal["tic_tac_toe"]
    mark: Literal["x", "o"]
    board: list[Side | None]
    moves: list[MoveOut]
    turn: Side | None
    line: list[int] | None
    winner: Side | Literal["draw"] | None


class DotsMoveOut(MoveOut):
    """A line, and the boxes it closed (none, one or two, ascending)."""

    closed: list[int]


class BoxesOut(ApiModel):
    mine: int
    theirs: int


class DotsRunOut(RunBase):
    """Dots & Boxes, 4x4 boxes. ``lines``: 40, across lines 0-19 then down lines 20-39.
    ``boxes``: 16, row by row. Closing a box gives the mover another move."""

    kind: Literal["dots_and_boxes"]
    lines: list[Side | None]
    boxes: list[Side | None]
    moves: list[DotsMoveOut]
    turn: Side | None
    score: BoxesOut
    winner: Side | Literal["draw"] | None


class DiscOut(ApiModel):
    column: int
    row: int  # 0 is the bottom row


class DropFourRunOut(RunBase):
    """Drop Four, 7 columns x 6 rows. ``columns``: seven lists, each bottom first."""

    kind: Literal["drop_four"]
    columns: list[list[Side]]
    moves: list[MoveOut]
    turn: Side | None
    line: list[DiscOut] | None
    winner: Side | Literal["draw"] | None


class PetalsOfferOut(ApiModel):
    word: str
    hint: str


class PetalsGuessOut(ApiModel):
    letter: str
    hit: bool


class PetalsRunOut(RunBase):
    """Petals. ``offers``: to the setter only, while the run is open and before the pick.
    ``word``: to the setter once picked; to the guesser once the run is completed.
    ``hint`` and ``pattern`` (a letter where found, else null): to both once picked.
    ``winner``: there is no draw."""

    kind: Literal["petals"]
    setter: Side
    offers: list[PetalsOfferOut] | None
    word: str | None
    hint: str | None
    pattern: list[str | None] | None
    guesses: list[PetalsGuessOut]
    wrong: int
    turn: Side | None
    winner: Side | None


class StrokeOut(ApiModel):
    points: list[list[int]]  # [x, y, t]


class SketchGuessOut(ApiModel):
    text: str
    right: bool


class SketchRunOut(RunBase):
    """Rough Sketch. ``word``: to the drawer always; to the guesser once completed.
    ``hasDrawing``: the drawing was sent. ``strokes``: null before it is sent, and
    always in the run list and in realtime events (fetch the run for them).
    ``guessed``: null until completed, and on an ended run."""

    kind: Literal["rough_sketch"]
    drawer: Side
    word: str | None
    has_drawing: bool
    strokes: list[StrokeOut] | None
    guesses: list[SketchGuessOut]
    turn: Side | None
    guessed: bool | None
```

TypeScript, in `types/duo.ts`. Field names and nullability match the DTOs exactly. Timestamps are epoch ms.

```ts
export interface TurnMove { by: Participant; at: number; madeAt: number }
export type TttMark = "x" | "o";

export interface TicTacToeRun extends RunBase {
  kind: "tic_tac_toe";
  mark: TttMark;
  board: (Participant | null)[];
  moves: TurnMove[];
  turn: Participant | null;
  line: number[] | null;
  winner: Participant | "draw" | null;
}

export interface DotsMove extends TurnMove { closed: number[] }
export interface DotsAndBoxesRun extends RunBase {
  kind: "dots_and_boxes";
  lines: (Participant | null)[];
  boxes: (Participant | null)[];
  moves: DotsMove[];
  turn: Participant | null;
  score: { mine: number; theirs: number };
  winner: Participant | "draw" | null;
}

export interface DropFourRun extends RunBase {
  kind: "drop_four";
  columns: Participant[][];
  moves: TurnMove[];
  turn: Participant | null;
  line: { column: number; row: number }[] | null;
  winner: Participant | "draw" | null;
}

export interface PetalsOffer { word: string; hint: string }
export interface PetalsGuess { letter: string; hit: boolean }
export interface PetalsRun extends RunBase {
  kind: "petals";
  setter: Participant;
  offers: PetalsOffer[] | null;
  word: string | null;
  hint: string | null;
  pattern: (string | null)[] | null;
  guesses: PetalsGuess[];
  wrong: number;
  turn: Participant | null;
  winner: Participant | null;
}

export interface SketchGuess { text: string; right: boolean }
export interface RoughSketchRun extends RunBase {
  kind: "rough_sketch";
  drawer: Participant;
  word: string | null;
  hasDrawing: boolean;
  strokes: SketchStroke[] | null;
  guesses: SketchGuess[];
  turn: Participant | null;
  guessed: boolean | null;
}
```

The generated `schema.gen.ts` types `strokes[].points` as `number[][]` (PD-2). `runOf` maps each point to `[x, y, t]`. `HttpActivityService.test.ts` asserts the mapping per kind: `madeAt` as epoch ms, nulls kept, `hasDrawing` mapped, strokes as tuples.

### 5.4 Round keys

All keys match `ROUND_KEY_PATTERN = ^[a-z0-9-]{1,40}$` (`schemas.py:25`). A key that fails the pattern is a schema 422 `validation_failed`, not `answer_invalid`.

| Game | Keys | Who sends them | The only key the server takes next |
|---|---|---|---|
| Tic-tac-toe | `m1`–`m9` | the member whose turn it is, alternating | `m{len(moves) + 1}` |
| Dots & Boxes | `m1`–`m40` | the mover; the same member again after closing a box | `m{len(moves) + 1}` |
| Drop Four | `m1`–`m42` | alternating | `m{len(moves) + 1}` |
| Petals | `word`, then `g1`–`g26` | `word`: the setter; `g<n>`: the guesser | `word` once; then `g{len(guesses) + 1}` |
| Rough Sketch | `sketch`, then `g1`–`g3` | `sketch`: the drawer; `g<n>`: the guesser | `sketch` once; then `g{len(guesses) + 1}`, up to `CONTENT.sketch_guesses` |

A move key is stored under the mover's user id. `already_answered` is per (member, key), so a stale key from the *other* member reaches `clean`, which refuses it (`not_your_part` or `roundKey: unknown`).

### 5.5 Errors

All errors are RFC 9457 `application/problem+json` with `code` and, for 422s, `fields` (`core/errors.py`).

**Common to the five:**

| Status | Code | When |
|---|---|---|
| 404 | `duo_not_found` / `run_not_found` | not a member; the run isn't this Duo's |
| 410 | `duo_ended` | the Duo ended |
| 422 | `validation_failed` | schema: a bad `roundKey` / `clientCommandId` pattern, `at` outside 0–39, `choice` outside 0–2, `letter` not `^[A-Z]$`, `text` over 40, a point without exactly 3 numbers, 0 or over 600 strokes, 0 or over 600 points in a stroke, an unknown field |
| 422 | `client_command_id_reused` | a known command id with a different key or body |
| 409 | `run_closed` | the run is completed (finished or ended) |
| 409 | `already_answered` | this member already holds this key (new command id) |
| 422 | `answer_invalid` `{"answer": "wrong_type"}` | another game's answer type |
| 409 | `not_your_part` | not a member of `order`; not your turn; the wrong role |
| 422 | `answer_invalid` `{"roundKey": "unknown"}` | not the next key |
| 429 | `rate_limited` | `ANSWER_LIMIT` / `START_LIMIT` exceeded |

**Per game:**

| Game | Code and fields | When |
|---|---|---|
| Tic-tac-toe | 422 `answer_invalid` `{"at": "out_of_range"}` | `at > 8` |
| | 422 `answer_invalid` `{"at": "taken"}` | the cell has a mark |
| Dots & Boxes | 422 `answer_invalid` `{"at": "taken"}` | the line is drawn (every 0–39 is a line) |
| Drop Four | 422 `answer_invalid` `{"at": "out_of_range"}` | `at > 6` |
| | 422 `answer_invalid` `{"at": "full"}` | the column holds six discs |
| Petals | 425 `not_ready` | a letter before the word is picked |
| | 409 `not_your_part` | `word_pick` by the guesser; `letter` by the setter |
| | 422 `answer_invalid` `{"letter": "repeated"}` | a letter already guessed |
| Rough Sketch | 425 `not_ready` | a guess before the drawing |
| | 409 `not_your_part` | `sketch` by the guesser; `word_guess` by the drawer |
| | 422 `answer_invalid` `{"strokes": "too_many_points"}` | over `CONTENT.sketch_max_points` (600) points in total |
| | 422 `answer_invalid` `{"strokes": "out_of_bounds"}` | a coordinate outside 0–`CONTENT.sketch_max_coordinate` (1000) |
| | 422 `answer_invalid` `{"strokes": "time"}` | `t` below 0, decreasing anywhere through the drawing in stroke order, or over `drawSeconds × 1000` (60,000) |
| | 422 `answer_invalid` `{"strokes": "too_large"}` | the compact JSON of the checked strokes over `CONTENT.sketch_max_bytes` (24,576) |
| | 422 `answer_invalid` `{"text": "too_short"}` | a guess that is empty after trimming (`clean_text(minimum=1, maximum=40, field="text", lines=False)`) |
| | 422 `answer_invalid` `{"text": "invalid"}` | a guess holding a control character, refused by the same `clean_text` (B-4; [03 §4.5](03-backend-guide.md#45-rough-sketch-w2-10)) |

The stroke checks run in the order listed, and nothing is stored on any refusal. The app shows `describeError` of the problem through `Problem` (`gameParts.tsx:37-43`). The server's `detail` / `title` is the copy; screens never reword a refusal.

**Retries and `clean`** (correcting the old plan's I5 wording). The mechanism is Wave 1's: `service.answer` compares the stored answer with `clean` of the new body (`service.py:401-408`). Wave 1's cricket ball (`cricket.py:157-159`) and NPAT open (`npat.py:168-169`) return the stored answer as-is for a stored key. That is harmless there because those bodies carry no choice. Every Wave 2 body carries a choice. So for a stored key, each Wave 2 `clean` returns **what this body would store**, keeping only server-made fields:

| Answer | Returned for a stored key |
|---|---|
| move | `{"at": answer.at, "madeAt": stored["madeAt"]}` |
| word pick | `{"word": offers[answer.choice]["word"]}` |
| letter | `{"letter": answer.letter}` |
| sketch | `{"strokes": check_strokes(...)}` |
| word guess | `{"text": clean_text(...)}` |

The stored-key branch comes before the turn and role checks, so a retry on a completed run compares instead of raising.

### 5.6 Listed mode and strokes

- `listed=True` is passed by `list_runs` (EXISTING) and by `publisher.activity_changed` through `view_for` (PD-3). Everything else uses the default `False`.
- In `service.views(listed=True)`:
  - `_answers` gains `*, unread: Callable[[ActivityAnswer], bool] | None = None`. `views` passes `lambda row: row.run_id in drawings and row.round_key == "sketch"`, where `drawings` is the ids of the `rough_sketch` runs being viewed.
  - An unread row maps to the placeholder `{}`: "this answer exists; its content wasn't read". No decrypt and no `json.loads`.
  - `rules.view(..., listed=True)` → `sketch.view(..., base, listed=True)` emits `strokes: None` and `has_drawing` from the key's presence.
- Every other `sketch` function (`mover`, `finished`, `status_of`'s use, `outcome`) reads only the **presence** of the drawer's `sketch` key, never its content, so the placeholder is enough.
- Other kinds ignore `listed`, except the existing guard.
- **Size:** the listed view of a run with a 600-point drawing serializes to under 2 KB (`test_sketch.py`, W2-10). A single-run view with a full drawing is about 19 KB (600 one-point strokes as `{"points":[[1000,1000,60000]]}`). The stored payload at the cap is about 12 KB compact, so the 24 KB guard is unreachable under the other limits. It stays as a guard (AD-15).

### 5.7 Examples

Request (Tic-tac-toe, X's third move):

```json
POST /v1/duos/7b0c…/activity-runs/5d1e…/answers
{"clientCommandId": "9f2c4d1a-0b7e-4c1d-9e55-2a1c3b4d5e6f", "roundKey": "m5", "answer": {"type": "move", "at": 8}}
```

A refusal:

```json
{"type": "urn:campus-crush:problem:answer_invalid", "title": "That answer doesn't fit this activity.", "status": 422,
 "code": "answer_invalid", "fields": {"at": "taken"}, "requestId": "…"}
```

The ids, times and versions below are illustrative. The shapes and values follow the rules.

**Tic-tac-toe**, Alice's view after X 0, O 4, X 1:

```json
{"kind": "tic_tac_toe", "id": "5d1e…", "status": "waitingForPartner", "startedBy": "me",
 "startedAt": "2026-11-23T18:00:00Z", "updatedAt": "2026-11-23T18:01:10Z", "completedAt": null,
 "ended": false, "version": 4, "moment": null,
 "mark": "x", "board": ["me", "me", null, null, "them", null, null, null, null],
 "moves": [{"by": "me", "at": 0, "madeAt": "2026-11-23T18:00:20Z"},
           {"by": "them", "at": 4, "madeAt": "2026-11-23T18:00:41Z"},
           {"by": "me", "at": 1, "madeAt": "2026-11-23T18:01:10Z"}],
 "turn": "them", "line": null, "winner": null}
```

**Dots & Boxes**, Bob's view after Alice 0, Bob 20, Alice 4, Bob 21 (Bob closed box 0 and goes again):

```json
{"kind": "dots_and_boxes", "status": "inProgress", "startedBy": "them", "ended": false, "version": 5,
 "lines": ["them", null, null, null, "them", null, …, "me", "me", null, …],
 "boxes": ["me", null, null, null, null, null, null, null, null, null, null, null, null, null, null, null],
 "moves": [{"by": "them", "at": 0, "madeAt": "…", "closed": []},
           {"by": "me", "at": 20, "madeAt": "…", "closed": []},
           {"by": "them", "at": 4, "madeAt": "…", "closed": []},
           {"by": "me", "at": 21, "madeAt": "…", "closed": [0]}],
 "turn": "me", "score": {"mine": 1, "theirs": 0}, "winner": null, "…": "RunBase fields"}
```

**Drop Four**, Alice's view after a win across the bottom (A0 B0 A1 B1 A2 B2 A3):

```json
{"kind": "drop_four", "status": "completed", "ended": false,
 "columns": [["me", "them"], ["me", "them"], ["me", "them"], ["me"], [], [], []],
 "moves": [{"by": "me", "at": 0, "madeAt": "…"}, "… 7 moves"],
 "turn": null, "line": [{"column": 0, "row": 0}, {"column": 1, "row": 0}, {"column": 2, "row": 0}, {"column": 3, "row": 0}],
 "winner": "me", "…": "RunBase fields"}
```

**Petals**, the guesser's (Bob's) view after the pick and two guesses:

```json
{"kind": "petals", "status": "inProgress", "startedBy": "them", "ended": false,
 "setter": "them", "offers": null, "word": null, "hint": "campus slang",
 "pattern": [null, null, "O", null, null], "guesses": [{"letter": "O", "hit": true}, {"letter": "E", "hit": false}],
 "wrong": 1, "turn": "me", "winner": null, "…": "RunBase fields"}
```

The setter (Alice) before her pick sees `"offers": [{"word": "PROXY", "hint": "campus slang"}, {"word": "CHAI", "hint": "everyday word"}, {"word": "BUNK", "hint": "campus slang"}]`, `"word": null`, `"pattern": null`, `"turn": "me"`.

**Rough Sketch**, the guesser's view in the run list (listed) after the drawing is sent:

```json
{"kind": "rough_sketch", "status": "inProgress", "startedBy": "them", "ended": false,
 "drawer": "them", "word": null, "hasDrawing": true, "strokes": null,
 "guesses": [], "turn": "me", "guessed": null, "…": "RunBase fields"}
```

The same run from `GET …/activity-runs/{runId}` carries `"strokes": [{"points": [[0, 0, 0], [500, 500, 400]]}, {"points": [[10, 990, 900]]}]`.

---

## 6. The finish

`GameFinish` (`components/duo/activities/gameParts.tsx:160-225`) stays the one finish (Rulings 22, 28, 34). AD-7 replaces four props with one.

```ts
// lib/games/results.ts
export interface Finish {
  /** The h1: "You take it.", "You found it.", "Kavya got it.". */
  heading: string;
  /** The stub's title: "You won", "A draw", "Got it", "Not this time". */
  stubTitle: string;
  /** The stub's line before the day: "Dots & Boxes · 9 to 7", "Petals · 3 left". */
  stubLine: string;
}

/** Wave 1's words, unchanged: heading finishHeading(); title "A draw" / "You won" / "<name> won";
 *  line the game's title, plus " · " and scoreFor() with its spaces non-breaking when there is a score. */
export function scoredFinish(
  kind: ActivityKind,
  winner: Participant | "draw",
  score: { mine: number; theirs: number } | null,
  partnerName: string,
): Finish;
```

```ts
// components/duo/activities/gameParts.tsx
interface GameFinishProps {
  runId: string;                 // kept: markFinishSeen (Ruling 31)
  finish: Finish | null;         // null: ended early
  at: number;                    // kept: the stub's day (FinishStub formats it, deferred)
  error: string | null;
  reduce: boolean;
  onAgain: () => void;           // Rematch
  onTalk: () => void;            // Talk about it (Ruling 34)
  onDone: () => void;            // Back to games
  top?: ReactNode;
  children?: ReactNode;
}
```

**Behaviour:**
- `finish === null`: `GAME_ENDED` ("This game was ended. It won't count.", `aria-hidden`; the screen's live region says it), no stub, no `KEPT`, then `FinishActions`.
- Otherwise, in this order: `top`; the `motion.h1` keyed by `finish.heading`, with today's classes and `INK` transition; `children`; then, a render later through `startTransition`, `FinishStub({title: finish.stubTitle, line: finish.stubLine, at})`, which appends `NBSP + "· " + day` with the day's spaces non-breaking (`gameParts.tsx:142-151`); then `FinishActions`.
- `markFinishSeen(runId)` fires only when `finish !== null`. Rough Sketch's finish is never null when finished, so it is marked seen.

**Call sites** (the words on screen stay identical; the existing finish tests prove it):

| File | Today | After |
|---|---|---|
| `StonePaperScissors.tsx:216-233` | `winner={phase === "ended" ? null : run.winner}` + `score` | `finish={phase === "ended" \|\| run.winner === null ? null : scoredFinish(KIND, run.winner, score, partner.name)}` |
| `NameGame.tsx:233-248` | the same | the same pattern |
| `BookCricket.tsx:197-212` | the same | the same pattern |
| `SealedRoundsGame.tsx:126-138` | `winner={null} score={{mine: 0, theirs: 0}}` | `finish={null}` |

`phase === "ended"` still comes from `run.ended` (never inferred from a null winner).

**New builders:**
- Tic-tac-toe and Drop Four use `scoredFinish(kind, winner, null, name)`, giving stub line "Tic-tac-toe" / "Drop Four".
- Dots & Boxes uses `scoredFinish("dots_and_boxes", winner, run.score, name)`.
- Petals uses `petalsFinish(run, name): Finish | null` (`lib/games/petals.ts`) and Rough Sketch uses `sketchFinish(run, name): Finish | null` (`lib/games/sketch.ts`). Their exact words are in `04-frontend-guide.md`.
- A number and its word never split in any `stubLine` (`9 to 7`, `3 left`, `in 2 guesses`).

AD-7 writes the builder as `scoredFinish(kind, winner, score, at, partnerName)`. The `at` is dropped here. The day stays with `GameFinish`'s kept `at` prop, so `FinishStub` keeps formatting it a render later: the first date format is the costliest part of the finish (`gameParts.tsx:136-141`). See [07 §6](07-risks-and-open-questions.md#6-where-this-package-refines-an-ad).

---

## 7. Database

**Enum values** (`app/db/enums.py`), in both `ActivityKind` and `MomentKind`:

| Member | Value | Length |
|---|---|---|
| `TIC_TAC_TOE` | `tic_tac_toe` | 11 |
| `DOTS_AND_BOXES` | `dots_and_boxes` | 14 |
| `DROP_FOUR` | `drop_four` | 9 |
| `PETALS` | `petals` | 6 |
| `ROUGH_SKETCH` | `rough_sketch` | 12 |

**Migration** `backend/migrations/versions/20261121_0036_duo_games_wave2.py`:
- `revision`: a new 12-hex id. `down_revision = "c4d8f21a9e65"` (0035, the only head).
- Built like 0035 (`20261120_0035_duo_games_wave1.py:28-100`), without `_widen`. The columns are VARCHAR(40) since 0035, and the longest new value is 14 characters.

```python
_ACTIVITIES_BEFORE = (  # 0035's _ACTIVITIES_AFTER, exactly
    "this_or_that", "would_you_rather", "two_truths", "guess_me", "our_questions",
    "first_hangout", "campus_bingo", "campus_memory", "song_swap", "movie_pick",
    "who_more_likely", "never_have_i_ever", "stone_paper_scissors",
    "name_place_animal_thing", "book_cricket",
)
_NEW = ("tic_tac_toe", "dots_and_boxes", "drop_four", "petals", "rough_sketch")
_ACTIVITIES_AFTER = (*_ACTIVITIES_BEFORE, *_NEW)
_MOMENTS_BEFORE = (*_ACTIVITIES_BEFORE, "song_loved", "movie_night")
_MOMENTS_AFTER = (*_ACTIVITIES_AFTER, "song_loved", "movie_night")

_COLUMNS = (
    ("activity_runs", "kind", "activity_kind", _ACTIVITIES_BEFORE, _ACTIVITIES_AFTER),
    ("duo_moments", "kind", "moment_kind", _MOMENTS_BEFORE, _MOMENTS_AFTER),
    ("duo_invitations", "activity", "invitation_activity_kind", _ACTIVITIES_BEFORE, _ACTIVITIES_AFTER),
)
```

- `upgrade()` → `_recreate(1)`: drop and create `op.f(f"ck_{table}_{name}")`, i.e. `ck_activity_runs_activity_kind`, `ck_duo_moments_moment_kind` and `ck_duo_invitations_invitation_activity_kind`.
- `downgrade()`:
  1. `DELETE FROM activity_runs WHERE kind IN (<_NEW>)` (answers cascade);
  2. the same for `duo_moments.kind` and `duo_invitations.activity`;
  3. `_recreate(0)`.
- A Wave 1 value left out of `_BEFORE` would make the CHECK fail on existing rows when created.
- **Guards (EXISTING, AD-4):** `test_each_kind_check_in_the_database_allows_exactly_its_enum` fails as soon as the enums gain the five without 0036, and passes once 0036 is right. `test_a_run_of_every_kind_can_be_stored` then covers the five automatically. `test_the_database_refuses_a_kind_it_does_not_know` (`'carrom'`, still unknown) stays. `migrations/versions` is excluded from ruff and mypy (`pyproject.toml:44, :65`), so these tests are the only check on the file.

**No new table and no new column.** Checked against the models:
- A run's chosen content goes in `activity_runs.content` (JSONB). Its result goes in `outcome` (JSONB). `version` already orders copies.
- Each move, pick, letter, drawing and guess is one `activity_answers` row: PK `(run_id, user_id, round_key)`, `round_key` String(40) (`g26` fits), AES-GCM `payload`, UNIQUE `(run_id, user_id, client_command_id)` (`models/activities.py:84-103`).
- `madeAt` rides inside the encrypted payload. `_answers` returns payloads only, not row metadata, so the time must be in the payload for `moves_of`.
- One open run per Duo and kind is the existing partial unique index `uq_activity_runs_open_kind` (`models/activities.py:44-50`).
- Moments use `duo_moments` with the new `moment_kind` values. Invitations use `duo_invitations.activity`.

---

## 8. State and sync

### 8.1 What exists

- `withServerRun(duo, run, partnerName)` (`state/duo/activities.ts:143-185`):
  - an older version is ignored (`:145`);
  - an equal version keeps the copy already held, unchanged (`again`, `:149-151`);
  - a newer one replaces it.
- Events carry ids only: the outbox payload (`service.py:157-169`) and `activity:answered` / `activity:ready`. The app then GETs the single run (`AppProvider.tsx:1585-1603`). The other activity events carry views (PD-3: listed).
- `withServerRuns` applies runs oldest `updatedAt` first (`:188-193`).
- A reconnect reloads every loaded Duo's runs (`AppProvider.tsx:1427-1432`).
- A newly finished run → `finishedSince` → `refreshGames` (`AppProvider.tsx:1077-1086`).
- **Ruling 31:** `DuoActivity.opening` (`pages/duo/DuoActivity.tsx:73-79`) → `unseenFinish` → `hasFinish` checks `FINISHING` (`finishSeen.ts:28-34`). W2-01 adds the five kinds, and each screen's finish marks itself seen through `GameFinish` ([§6](#6-the-finish)).

### 8.2 The merge rule (`withServerRun`)

AD-6, added for `rough_sketch` only, before the version comparison's outcome is applied:

1. **Carry-over.** The incoming copy has `strokes === null`, and the held copy (same id) has `strokes !== null`. If the incoming version is not older, it is merged with `strokes: held.strokes`. A sent drawing never changes (draw, then send), so this is safe at any newer version.
2. **Equal-version upgrade.** The incoming copy has the held copy's version, `strokes !== null`, and the held copy has `strokes === null`. The incoming copy **replaces** the held one. It is still treated as `again` for the moment, first-hangout and starter logic below, so nothing fires twice.
3. Everything else follows today's rules.

**Tests** (`state/duo/activities.test.ts`, W2-01):
- held V3 with strokes S + incoming V3 `strokes: null, hasDrawing: true` → S kept;
- held V3 with S + incoming V4 `strokes: null` with a new guess → S **and** the guess;
- held V3 `strokes: null` + incoming V3 with S → S taken;
- held V3 with S + incoming V4 with S → S;
- incoming V2 when V3 is held → ignored.

### 8.3 The single-run fetch

A Rough Sketch screen holding `hasDrawing && strokes === null` calls `useRun().refresh()` once per run id.
- The screen keeps its own `opening` state ("Opening the drawing…") while the call is in flight. `refresh()` sets no `busy`.
- On `null` it shows `Problem` with Try again, which calls `refresh()` again.
- With PD-4, a later success clears the error that refresh set. A failed answer's error is never cleared by it (EXISTING tests `useRun.test.tsx:355-385`).
- When it happens: the screen usually gets strokes from its own start/resume response. The strokes-less copy reaches the screen mainly on the unseen-finish path (`useRun` starts nothing) and after a reconnect reload.

### 8.4 Whose move it is, outside the game

`partnerMoved(run)` (`lib/games/moves.ts:4-27`) gains five cases:

`turn === "me" && (acted(run) || run.startedBy === "them")`

`acted` follows PD-6. This drives, with no per-kind code there:
- `catalogue.gameState` (`lib/games/catalogue.ts:78-89`): Games row label "Your turn" (tone `turn`) when true. An in-progress run where it is your move but `partnerMoved` is false → "Your move". `waitingForPartner` → "<Name>'s turn".
- `lib/duo.ts` `yourMoves` (`:384-423`): "Your turn in <Title>" when true, else "<Title> · in progress".

`theirsNext` (`catalogue.ts:59-70`) needs no case: a new-kind run in `inProgress` is always the viewer's move.

Test all four combinations of (`acted`, `startedBy`) with `turn: "me"`, plus `turn: "them"` and `turn: null`, for each kind (`catalogue.test.ts`, `duo.test.ts`, W2-01).

AD-14's "'Your turn' is never used" governs the game screens' headings. The shared Games row and Duo home words above are Wave 1's, unchanged for every kind ([07 OQ-2](07-risks-and-open-questions.md#oq-2--your-turn-on-the-games-row-and-the-duo-home)).

### 8.5 Shared turn-screen parts

| Part | Contract |
|---|---|
| `useTurnMove(run: {id; moves; turn} \| undefined, answer: RunHandle<K>["answer"])` → `{picked: number \| null; pick(at): void; tap(at): Promise<boolean>; play(): Promise<boolean>; latest: TurnMove \| null}` (`RunHandle` is generic in the kind, `useRun.ts:17`; the full TypeScript is in [04 §2.9](04-frontend-guide.md#29-the-shared-turn-screen-parts)) | Ruling 27. `tap(at)` off your move does nothing. A new target picks and resolves `false`. The picked target → `play()`. `play()` sends `m{moves.length + 1}` `{type: "move", at: picked}` through `useOneAtATime` (`gameHooks.ts:37-48`) and resolves whether `answer` gave a run. The pick is held as `{key: "<runId>:<moves.length>", at}` and shown only while that key is current and `turn === "me"`. That makes stale picks vanish (SC8). `latest` is the newest move this screen saw arrive, `null` on first render. The old plan's `sending` field is dropped: screens render from `useRun().busy` (frontend research M7). |
| `useSteppedAway(live: boolean, runId: string \| undefined)` → `boolean` | `true` after `live` goes true → false; reset by `live` again or a new `runId`. |
| `turnLine(run, {partnerName, live, left, now})` → `{heading; detail}` | Every waiting line. The exact strings are in `04-frontend-guide.md`, from the old plan's Task 1 values. |
| `initialsOf(myName, partnerName)` → `{mine; theirs}` | Never equal. Handles `me.name === "You"` (`duoContext.ts:36-38`). |
| `gridStep(columns, count)` + `useRovingFocus(count, step, initial)` | Grid keyboard (no grid helper exists). `useRovingFocus`'s return shape and edge behaviour are defined once, by 04's FD-8 in [04 §2.9](04-frontend-guide.md#29-the-shared-turn-screen-parts) (G-5). Radio groups reuse `moveRadio` (`gameHooks.ts:60-82`); there is no `radioStep` (frontend research M8). |

---

## 9. Integration with Wave 1

Every shared table, switch and test the five kinds join. A missing line has the failure shown. Unless noted, the task is W2-01. Lanes touch none of these, except their own `available` line.

| File | Entry | Fails without it | Task |
|---|---|---|---|
| `backend/app/db/enums.py` | 5 × `ActivityKind`, 5 × `MomentKind` | completion `ValueError` (`MomentKind(run.kind.value)`) | W2-01 |
| `migrations/versions/…0036…` | the CHECK lists | the EXISTING CHECK test fails; inserts refused | W2-01 |
| `rooms/invitations.py:42-58` | `ACTIVITY_ROOM[kind] = GAMES` | invitation 422, presence close 1008 (EXISTING net, B3); `test_each_activitys_room_is_the_apps` red | W2-01 |
| `activities/content.json` + `frontend/src/data/duoActivities.json` | `petals`, `roughSketch` | parity test | W2-01 |
| `content.py` | `Content` fields; `PRIVATE` | import error | W2-01 |
| `private_content.json` | 60 Petals words, 80 sketch words | `load_private` `ValueError` at import | W2-01 |
| `schemas.py` | 5 answers in `Answer`; 5 runs in `RunOut` | 422 on every answer; DTO build error | W2-01 |
| `rules/classic.py:133-138` | `clean_answer` dispatch | `KeyError` at `round_keys` (`:139`) | W2-01 |
| `rules/sealed.py:26-41` | `complete` → `finished` | the run never completes, silently | W2-01 |
| `rules/sealed.py:53-90` | `status_of` → `mover` | `KeyError` (`:89`) | W2-01 |
| `rules/views.py:66-327` | `view` branch (+ `listed`) | `KeyError` (`:327`); the run is left out of the list | W2-01 |
| `rules/outcome.py:16-26` | `outcome_of` | no outcome stored; no last result | W2-01 |
| `service.py:220-273` | `_new_content` branch, above the shared `earlier` query `:225-233` (B-4), + `_earlier_of_kind` | empty content `{}`, silently (`:273`) | W2-01 |
| `service.py:116-154`, `publisher.py:205-244` | the `listed` plumbing (PD-3) | strokes in events and lists (AD-5) | W2-01 |
| `summary.py:61-76` | winner without score | "Last time" missing for TTT / D4 / Petals | W2-01 |
| `tests/activities/conftest.py:73-82` | builders `move`, `word_pick`, `letter`, `sketch`, `word_guess` | — | W2-01 |
| `backend/openapi/openapi.json`, `frontend/src/services/api/schema.gen.ts` | regenerated | CI diff fails (`ci.yml:115-118, :169-172`) | W2-01 |
| `types/duo.ts:30-51, :395-410, :413-427` | kinds, runs, answers | `tsc` (Ruling 7) | W2-01 |
| `HttpActivityService.ts:14-27, :63-229` | `RunDto` + `runOf` case | the unknown-kind skip drops the run | W2-01 |
| `config/activities.ts` | `ACTIVITIES[kind]` (`room: "games"`, `group: "play"`, `plays`, `available: false`, `rules`) | `tsc` (Record); the rooms parity test | W2-01; `available` flip by W2-03/05/07/09/11 |
| `config/games.ts:17-21` | play kinds | not listed | W2-01 |
| `components/duo/games/tilt.ts:9-25` | D&B −2, TTT 1.5, D4 −1, Petals 2, Sketch −1.5 | `tsc` | W2-01 |
| `components/duo/games/marks/index.ts:25-41` + 5 marks | ported from prototype `mk-ttt` 567–572, `mk-dots` 574–583, `mk-four` 585–592, `mk-petals` 594–608, `mk-sketch` 610–618 | `tsc`; `marks.test.tsx` | W2-01 |
| `components/duo/icons.ts:37-53` | `Hash`, `Grip`, `CircleDot`, `Flower2`, `Brush` | `tsc` | W2-01 |
| `lib/games/moves.ts:4-27` | `partnerMoved` (AD-14) | `tsc` (exhaustive) | W2-01 |
| `state/duo/activities.ts:47-93, :96-131` | `momentText`, `starterFor` | `tsc` (exhaustive) | W2-01; the words by each lane in `lib/games/<game>.ts` |
| `state/duo/activities.ts:143-185` | the stroke rule (AD-6) | a drawing lost on reload | W2-01 |
| `components/duo/activities/answered.ts:15-58` | `answered(run, key)`: moves `moves.length >= n`; Petals `word` → `pattern !== null \|\| word !== null`, `g<n>` → `guesses.length >= n`; Sketch `sketch` → `hasDrawing`, `g<n>` → `guesses.length >= n` | `tsc`; a lost-answer error never clears | W2-01 |
| `finishSeen.ts:28-34` | `FINISHING` | an unseen finish opens on the cover | W2-01 |
| `pages/duo/DuoActivity.tsx:32-54` | `LOADERS` | "Couldn't open this game." | W2-01 (stubs); lanes replace the screen file only |
| `lib/games/results.ts`, `gameParts.tsx`, 4 call sites | `Finish`, `GameFinish` | — | W2-01 |
| `lib/palette.test.ts` | three new named rows (AD-13, G-3): ink initials on a rani disc (`ink` on `primary`, 5.10 ≥ 4.5); paper initials on an ink disc (`paper` on `ink`, 16.85 ≥ 4.5); rani's pen on the Duo's board, for the Petals offer ring and a fallen petal (`primary` on `duoBoard`, 4.91 ≥ 3). Exact row names: [04 §2.13](04-frontend-guide.md#213-palette-pairs-ad-13). | a board colour unmeasured | W2-01; a lane needing another pair stops and reports |
| `components/duo/games/marks/papers.tsx` | `GraphPaper`'s `size` prop, default 64 (G-1) | Tic-tac-toe and Dots & Boxes have no board-size graph paper, and lanes can't share a copy | W2-01 |
| `lib/motion.ts` | `FINISH_HOLD_MS = 1000`; `LAST_BALL_HOLD_MS = FINISH_HOLD_MS` (G-4) | a screen holds its finish on the cricket-named constant, or types 1000 | W2-01 |
| `lib/games/catalogue.test.ts:13-16` | availability test independent of which games are open (AD-8) | a lane's `available` flip breaks it | W2-01 |
| `lib/duoRecommendations.test.ts:94-101` | "everything played" over `GAME_GROUPS.flatMap(g => g.kinds)` (AD-8) | breaks at the first open game | W2-01 |
| `e2e/games.spec.ts` | "two students play Tic-tac-toe to the end" | spec requirement (spec "Testing and proof") | W2-12 |

Generic paths that need **nothing** per kind: `isEndedRun`, `finishedSince` → `refreshGames`, `toGames`, `withServerMoments`, `GamesIndex` / `GameRow` / `GameCover` / `TonightPage` / `ChitBowl`, `opensOnCover`, `catalogue.theirsNext` (`default: false`), presence (`RoomEnter.activity: ActivityKind`, `protocol.py:91-95`), `end` / `end_idle`, `summary.games`.

---

## 10. Security

### 10.1 Authorization

- **Membership:** every call goes through `member_duo` (`duos/service.py:53-69`): 404 for a non-member, 410 for an ended Duo. `_locked_run` checks the run belongs to that Duo.
- **Turn and role ownership** is checked in `clean`, under the run's row lock, so two devices and two members are serialized:
  - turn games: `viewer in order_of(run)`, then `mover == viewer`;
  - Petals: `word_pick` only by `content["setter"]`, `letter` only by `content["guesser"]`;
  - Rough Sketch: `sketch` only by `content["drawer"]`, `word_guess` only by `content["guesser"]`.
- **Nothing acts for the other person** (`AGENTS.md`). The server stamps `madeAt`. The app never sends a move for the partner.

### 10.2 Validation

- **The schema** bounds shapes ([§5.5](#55-errors)).
- **Each game's `problem(at)` bounds its own board.** The schema's 0–39 is shared, so Tic-tac-toe refuses `at > 8` and Drop Four `at > 6` as `out_of_range`.
- **Legality:** cell or line free; column not full; the next key only; no repeated letter; no guess before the word or drawing (425).
- **Rough Sketch:** total points ≤ 600, coordinates 0–1000, monotonic `t` ≤ 60,000 ms, and the 24 KB guard on the compact JSON (AD-15).
  - The timestamps are the client's. The server checks only their shape. AD-15 accepts this: a late drawing is still a drawing.
  - Before any rule runs, a request is bounded by the 1 MiB body cap (`core/config.py:110`) and `ANSWER_LIMIT`.
- **Guess text:** `clean_text` (trim, 1–40 characters, one line). Matching folds NFKD, drops combining marks, casefolds, keeps a–z, and accepts plurals (`s`, `es`, `y` → `ies`). That is the spec's "folded match, plurals accepted".

### 10.3 Secrecy

AD-3. Who sees which word, by state:

| Data | Setter / drawer | Guesser | Never |
|---|---|---|---|
| Petals offers (all three) | while OPEN and before the pick | never | any other view, list item, event, outbox row, summary, log |
| Petals picked word | from the pick | once COMPLETED (finished or ended) | outbox, summary, logs |
| Petals unpicked offers | before the pick | **never, in any state** | everywhere else |
| Rough Sketch word | always | once COMPLETED | outbox, summary, logs |
| Strokes | own drawing | once sent, single-run responses only | lists, events (AD-5) |

How it holds:
- `views.view` is the only DTO builder.
- `run.content` is never serialized directly.
- Outbox payloads are ids (`_changed`).
- The `games` summary reads only `winner` / `score` (and no new kind stores a word in `outcome`).
- The list guard logs the exception **type** only (`service.py:136-143`).
- PD-1 removes the one planned lookup that could raise with a word in a `KeyError` message.
- **Policy for Wave 2 code:** no rules or view code raises an exception whose message contains a word, an answer or any user text. Since the log policy landed, a 500 is logged as the exception's type and frames, never its message (`app/core/middleware.py:83`, `app/core/logging.py` `render_exceptions`; [07 OOS-1](07-risks-and-open-questions.md#oos-1--the-request-middleware-logs-exception-messages), resolved), but the rule stays: a message can still reach a `local` log, and a test's assertion text. Every log call follows `docs/04-operations/SECURITY.md` ("Logging and error reporting"; [03 §5.6](03-backend-guide.md#56-what-is-never-logged)).

Secrecy tests mirror `tests/activities/test_sealed.py:59-159` and `tests/activities/test_activities.py:502-522` (W2-08, W2-10). They scan everything the guesser's app receives: start, get, list and answer responses, refused calls, the Duo snapshot, every socket event including `activity:started`, and the run fetched after an event. They also scan the `activity.changed` outbox rows and the captured DEBUG log, for each of the three offers, the picked word and the sketch word (casefolded).

### 10.4 Idempotency

- The app sends one `clientCommandId` per answer action, reused by its retries (`useRun.ts:147-149`; `HttpActivityService.answer` retries: 2).
- The server compares a known command id's stored answer with `clean` of the new body ([§5.5](#55-errors)): 200 for the same, 422 `client_command_id_reused` for different.
- A second command id for a landed key is 409 `already_answered`. The app then re-reads the run (EXISTING, AD-9).
- Two devices sending one move at once: one 201, one 409 `already_answered` (row lock).
- E2E specs that can hit that 409 declare it (AD-12).

---

## 11. Performance

| Concern | Budget or fact | Design |
|---|---|---|
| The run list | Up to 100 runs (`AppProvider.tsx:1116`, `PAGE_MAX`). `_answers` decrypts every answer row in one query. Worst case: 100 finished Drop Four runs is about 4,200 AES-GCM decrypts and `json.loads`. | Two batched queries per call, no N+1 (`service.py:129-130`). Drawings are not decrypted in listed mode (AD-5, [§5.6](#56-listed-mode-and-strokes)). One failing view is skipped (AD-2). W2-12 measures the list with 100 finished Drop Four runs (`05-testing-and-qa.md`). |
| Replays per view | Each view replays its moves twice: `status_of` → `mover`, then the view itself. | Accepted: at most 42 int moves, pure functions. A game may compute its state once and use it for both; that is optional, not required. |
| Payload sizes (approx.) | Tic-tac-toe ≤ 1.5 KB; Dots & Boxes and Drop Four ≤ 5 KB at a full board; Petals ≤ 2 KB; Rough Sketch single run ≤ about 20 KB; Rough Sketch listed < 2 KB (tested). | Strokes only in single-run responses. |
| Realtime | Moves go over HTTP (`ANSWER_LIMIT` 120/min per student). The socket's 60 inbound frames / 10 s (`protocol.py:47-48`) is not used by moves. Per move: one `activity:answered` (ids) to each member, then one GET each. On completion: one `activity:completed` (listed) each. Outbound queue 256 per connection (`hub.py:106-116`). | No new frames. A 40-move Dots & Boxes game is 80 small events and 80 GETs. The completed event for Rough Sketch carries no strokes (AD-5). |
| Request size | A `SketchAnswer` is bounded by 600 × 600 points by the schema and by the 1 MiB body cap. | The rules refuse anything over 600 total points before storing. |
| App rendering | 60 fps at 4× CPU throttle (spec Goals). Each move re-renders the Duo subtree (`useRun` reads `duo.runs`; `DuoLayout`'s `activityKey` marks seen on each status flip, `DuoLayout.tsx:86-91`). | Memoise board cells, lines and holes on (owner, picked, focused). No `useSize` / ResizeObserver per cell (fixed `viewBox`). No framer `layout` / `drag`. `InkPath` paths stay mounted (AD-10) without a framer wrapper each. Rough Sketch: write the live stroke's `d` to the DOM directly; isolate the seconds counter so the pad doesn't re-render each second; chain replay strokes instead of scheduling 600 at once. Keep `FinishStub`'s deferred render. Details in `04-frontend-guide.md`. |
