# 03 — Backend guide

How to build Wave 2's backend: the foundation's steps (W2-01), the shared turn engine, the rules of each game (W2-02, -04, -06, -08, -10), validation, errors, secrecy, performance, and how to run and verify all of it.

Read [00-ground-rules.md](00-ground-rules.md), [01-blueprint.md](01-blueprint.md) and [02-architecture.md](02-architecture.md) first. This guide implements their contracts and never restates them differently: where 02 defines a DTO, an error, a round key or a decision (AD-n, PD-n), this guide links to it. Risks and open questions are in [07-risks-and-open-questions.md](07-risks-and-open-questions.md).

**Paths.** Relative to the repo root. Under `backend/`, `app/` and `tests/` are written without the prefix, as in 02. Every `path:line` is at the baseline, `duo-wave1-hardening` at `f68d92d` ([02 §1](02-architecture.md#1-baseline-and-scope)). If a line has moved but the meaning is the same, follow the code and note it in your task report (README, "When the code and this package disagree").

**What this guide supersedes.** The old plan's backend tasks ([`docs/03-engineering/plans/2026-11-21-duo-last-page-wave2.md`](../2026-11-21-duo-last-page-wave2.md), Task 1's backend items and Tasks 2, 4, 6, 8, 10). Their decisions and test values are carried here, corrected where the ADs, PDs or the code say so. §8 lists every correction.

---

## 1. Orientation

### 1.1 The layers

The activities module is one flow (`service.py`) over pure rules (`rules/`), with DTOs (`schemas.py`) as the only shape that leaves the server.

| Layer | File | What it does | Wave 2 touches it? |
|---|---|---|---|
| Routes | `app/modules/activities/router.py` | `/v1/duos/{duo_id}/activity-runs`: list `:41-61`, start `:64-84`, get `:87-95`, answer `:98-122`, end `:198-212`. Rate limits applied here. | No |
| Flow | `app/modules/activities/service.py` | Start, answer, reveal, end, idle end, read. Holds the row lock, the retry check, encryption, the outbox. | Yes (W2-01 only) |
| Rules: dispatch | `app/modules/activities/rules/{classic,sealed,views,outcome}.py` | One entry point each (`clean_answer`, `complete`/`status_of`, `view`, `outcome_of`), branching by kind. | Yes (W2-01 only) |
| Rules: per game | `app/modules/activities/rules/{sps,npat,cricket}.py` today; Wave 2 adds `turns.py`, `ttt.py`, `dots.py`, `drop_four.py`, `petals.py`, `sketch.py` | Pure functions: what a run holds, what an answer may be, who moves, when it ends, what each member sees. | New files |
| Shared rule names | `app/modules/activities/rules/common.py` | `Rand` `:22`, `Answers` `:60`, `answer_invalid` `:63-66`, `not_ready` `:69-70`, `not_your_part` `:73-74`, `clean_text` `:101-110`, `round_keys` `:127-139`, `side_of` `:150-151` | No (not W2-01-owned; use as is) |
| DTOs | `app/modules/activities/schemas.py` | Answers (`Answer` union `:136-152`), `AnswerIn` `:155-162`, `RunBase` `:187-198`, run DTOs, `RunOut` union `:450-465`, `LastResult` `:490-498` | Yes (W2-01 only) |
| Content | `app/modules/activities/content.py`, `content.json` | The public package, byte-identical to `frontend/src/data/duoActivities.json` | Yes (W2-01 only) |
| Private content | `app/modules/activities/private_content.json` (new) + loader in `content.py` | Petals and Rough Sketch words; server only | New (W2-01) |
| Summary | `app/modules/activities/summary.py` | `games` (played N, last result) on the Duo snapshot | Yes (W2-01 only) |
| Realtime | `app/modules/realtime/publisher.py` | Outbox `activity.changed` → socket events | Yes (W2-01 only) |
| Rooms | `app/modules/rooms/invitations.py` | `ACTIVITY_ROOM` | Yes (W2-01 only) |
| Storage | `app/db/enums.py`, `app/db/models/activities.py`, `migrations/versions/` | Kinds, runs, answers, moments; CHECK constraints | Enums + one new migration (W2-01) |

Rule modules import names from `app.modules.activities.rules.common`, `app.modules.activities.content` and `app.modules.activities.schemas`, and import sibling modules as submodules (`from app.modules.activities.rules import turns`, the way `classic.py:17` imports `cricket`). They never import a name that `rules/__init__.py` re-exports: the package is still initialising when they load.

### 1.2 The request lifecycle

**Start** (`POST …/activity-runs {kind}`, `router.py:64-84`, `START_LIMIT` 60/60 s): `service.start` (`service.py:276-316`) → `member_duo` (404 / 410) → `_open_run` (`:319-329`): an open run of the kind is resumed (200) → otherwise `allowances.spend` → `_new_content` (`:220-273`) → `INSERT … ON CONFLICT DO NOTHING` on the partial unique index (`models/activities.py:44-50`) → emit `started` → commit → 201 with the starter's single-run view. Full detail: [02 §4.1](02-architecture.md#41-start).

**Answer** (`POST …/{run_id}/answers`, `router.py:98-122`, `ANSWER_LIMIT` 120/60 s): `service.answer` (`service.py:379-462`), in this order:

1. `member_duo`, then `_locked_run` (`:172-180`, `SELECT … FOR UPDATE`; the run must be this Duo's, else 404 `run_not_found`).
2. Load and decrypt every answer of the run (`_answers`, `:93-106`). `now = _now()` (`:392`; the test seam is `service._now`, `:374-376`).
3. **Retry check** (`:393-410`): this member already has a row with this `clientCommandId` → if its round key differs, or the stored answer `!=` `rules.clean_answer(...)` of this body → 422 `client_command_id_reused`; else 200 with the run, version untouched. This runs **before** `run_closed`, so `clean` is called on completed runs for retries.
4. `run.status is not OPEN` → 409 `run_closed` (`:412-413`).
5. `(viewer, round_key)` already stored → 409 `already_answered` (`:414-415`). Per member and key: the other member's key never trips it.
6. `rules.clean_answer` (`rules/classic.py:120-220`) → the game's `clean`: the payload to store, or a problem.
7. Insert the encrypted row (`:420-429`), `_touch` (version + 1), emit `answered` with the round key (`:434`).
8. Per-round `revealed` only for the kinds in the inline tuple (`:435-446`); `all_in` → READY (`:447-450`); else `complete` → COMPLETED, `completed_at`, `outcome_of` (stored only if not None), `keeps_moment` → `_keep_moment`, emit `completed` (`:451-459`). The five new kinds never take the first two branches.
9. Commit, refresh, 201 with the mover's single-run view.

**End** (`POST …/{run_id}/end`): `service.end` (`:639-654`) → OPEN → `_end_run` (`:629-636`): COMPLETED, `outcome = {"ended": {"by": id}}`, no moment, emit `completed`. COMPLETED → unchanged. **Idle end**: `end_idle` (`:657-683`) hourly, 14 days quiet, `by: null`. No per-kind code ([02 §4.4](02-architecture.md#44-end-game-and-the-14-day-idle-end)).

**Read**: `list_runs` (`:703-725`) → `views(..., listed=True)` (`:116-145`): one bad view is left out and logged (AD-2, EXISTING). `get_run` (`:728-737`) and every write response → `views([run])`, which raises on a bad view. Events: [02 §4.5](02-architecture.md#45-reading-the-list-a-single-run-events).

### 1.3 Where each piece of Wave 2 goes

| Piece | Path | Task |
|---|---|---|
| Five `ActivityKind` + five `MomentKind` members | `app/db/enums.py:177-194`, `:206-225` | W2-01 |
| Migration 0036 | `migrations/versions/20261121_0036_duo_games_wave2.py` (new) | W2-01 |
| `ACTIVITY_ROOM` entries | `app/modules/rooms/invitations.py:42-58` | W2-01 |
| Public numbers | `frontend/src/data/duoActivities.json` → copied to `app/modules/activities/content.json`; `Content` in `content.py:32-69`, `load` `:107-160` | W2-01 |
| Private words + loader | `app/modules/activities/private_content.json` (new); `content.py` | W2-01 |
| Answer and run DTOs | `app/modules/activities/schemas.py` | W2-01 |
| Turn engine | `app/modules/activities/rules/turns.py` (new) | W2-01 |
| Rule stubs, then rules | `app/modules/activities/rules/{ttt,dots,drop_four,petals,sketch}.py` (new) | W2-01 stubs; W2-02, -04, -06, -08, -10 |
| Dispatch | `rules/classic.py`, `rules/sealed.py`, `rules/views.py`, `rules/outcome.py`, `rules/__init__.py` (docstring), `service.py` `_new_content` | W2-01 |
| `_earlier_of_kind` | `service.py` | W2-01 |
| `listed` plumbing | `service.py` (`_answers`, `views`, `view_for`), `rules/views.py`, `realtime/publisher.py` | W2-01 |
| Winner without a score | `summary.py:61-76` | W2-01 |
| Test builders | `tests/activities/conftest.py:73-82` | W2-01 |
| OpenAPI | `backend/openapi/openapi.json` (generated) | W2-01 |
| Game tests | `tests/activities/test_{ttt,dots,drop_four,petals,sketch}.py` (new) | each rules task |

A rules task (W2-02 … W2-10) changes exactly one file under `app/` (its `rules/<game>.py`) and creates exactly one test file. Anything else is a shared file: stop and report ([01 §8](01-blueprint.md#8-file-ownership)).

---

## 2. The foundation's backend steps (W2-01)

W2-01 runs alone, in the main checkout, on `duo-wave2` ([01 §5](01-blueprint.md#5-stages-and-gates)). Write the tests in §2.14 first and see them fail for the right reason (unknown kinds, missing fields, missing modules).

### 2.1 Enum values

Add to **both** `ActivityKind` (after `BOOK_CRICKET`, `app/db/enums.py:194`) and `MomentKind` (after `BOOK_CRICKET` `:223`, before `SONG_LOVED` `:224`), in this order:

```python
TIC_TAC_TOE = "tic_tac_toe"
DOTS_AND_BOXES = "dots_and_boxes"
DROP_FOUR = "drop_four"
PETALS = "petals"
ROUGH_SKETCH = "rough_sketch"
```

Both enums in the same commit: `_keep_moment` builds `MomentKind(run.kind.value)` (`service.py:338`), so a kind missing from `MomentKind` raises `ValueError` at completion (R-03). The columns are VARCHAR(40) since 0035; the longest new value is 14 characters, so no model change.

### 2.2 Migration 0036

File `migrations/versions/20261121_0036_duo_games_wave2.py`. Copy the shape of `20261120_0035_duo_games_wave1.py` without `_widen` and without `import sqlalchemy as sa`.

- Header docstring: what it does (the five kinds join the three CHECKs; downgrade deletes their rows first), `Revision ID`, `Revises: c4d8f21a9e65`, `Create Date`.
- `revision`: a new 12-hex id (generate one: `.venv/Scripts/python.exe -c "import uuid; print(uuid.uuid4().hex[:12])"`). `down_revision = "c4d8f21a9e65"` (0035, the only head, `0035:23`).
- The lists, exactly ([02 §7](02-architecture.md#7-database), AD-4):

```python
_ACTIVITIES_BEFORE = (  # 0035's _ACTIVITIES_AFTER, exactly (0035:28-47)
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

- `_in(column, values)` and `_recreate(index)` exactly as `0035:59-60` and `0035:74-78` (drop and create `op.f(f"ck_{table}_{name}")`: `ck_activity_runs_activity_kind`, `ck_duo_moments_moment_kind`, `ck_duo_invitations_invitation_activity_kind`).
- `upgrade()`: `_recreate(1)`.
- `downgrade()`: `DELETE FROM activity_runs WHERE kind IN (<_NEW>)` (answers cascade), `DELETE FROM duo_moments WHERE kind IN (<_NEW>)` (a moment's `run_id` is `ON DELETE SET NULL`, so moments need their own delete), `DELETE FROM duo_invitations WHERE activity IN (<_NEW>)`, then `_recreate(0)`.

**The guards.** `migrations/versions` is excluded from ruff and mypy (`pyproject.toml:44`, `:65`), and `alembic check` doesn't compare CHECK contents (`migrations/env.py:69-70`). The only checks on this file are the EXISTING tests `tests/activities/test_kinds.py:124` `test_each_kind_check_in_the_database_allows_exactly_its_enum` (red as soon as §2.1 lands, green once 0036 is right) and `:143-155` `test_a_run_of_every_kind_can_be_stored` (covers the five automatically), plus `tests/db/test_migrations.py` (`migrated_database` runs base → head every session; `test_schema_round_trip` runs head → base → head, so 0036's downgrade runs there). `test_the_database_refuses_a_kind_it_does_not_know` (`test_kinds.py:83`, `'carrom'`) stays as it is.

### 2.3 Public content

Edit the app's copy first, then copy it byte for byte (`content.py:3-5`; parity test `tests/activities/test_content.py:21-26`):

1. In `frontend/src/data/duoActivities.json`, after the `"bookCricket"` section, add (2-space indent, as the file):
   ```json
   "petals": {
     "wrongLetters": 7,
     "offers": 3
   },
   "roughSketch": {
     "guesses": 3,
     "maxPoints": 600,
     "maxBytes": 24576,
     "maxCoordinate": 1000,
     "drawSeconds": 60
   }
   ```
2. Copy the file over `app/modules/activities/content.json` (`cp`, never a retype). `cmp` must be silent.
3. `Content` (`content.py:32-69`) gains, after `cricket_max_balls`, with a comment each: `petals_wrong: int`, `petals_offers: int`, `sketch_guesses: int`, `sketch_max_points: int`, `sketch_max_bytes: int`, `sketch_max_coordinate: int`, `sketch_draw_seconds: int`.
4. `load` (`:107-160`) reads them: `petals_wrong=int(raw["petals"]["wrongLetters"])`, `petals_offers=int(raw["petals"]["offers"])`, `sketch_guesses=int(raw["roughSketch"]["guesses"])`, `sketch_max_points=int(raw["roughSketch"]["maxPoints"])`, `sketch_max_bytes=int(raw["roughSketch"]["maxBytes"])`, `sketch_max_coordinate=int(raw["roughSketch"]["maxCoordinate"])`, `sketch_draw_seconds=int(raw["roughSketch"]["drawSeconds"])`.

The sections hold numbers only: no `"starter"` key, so `test_no_opener_repeats_across_the_whole_package` (`test_content.py:229-248`) is unaffected (R-07), and no `words` key ever (the words are private, §2.4).

### 2.4 Private content

**Where.** `app/modules/activities/private_content.json`, server only. It ships with `app/` (`backend/Dockerfile:21` `COPY app ./app`). It is never copied into `frontend/`; a test checks no file under `frontend/src` names it.

**Shape** ([02 §2.3](02-architecture.md#23-structural-decisions)):

```json
{
  "version": 1,
  "petals": {"words": [{"word": "PROXY", "hint": "campus slang"}, …60 entries]},
  "roughSketch": {"words": ["Samosa", "Cutting chai", …80 entries]}
}
```

**Words** (spec "Content"; the old plan's Step 4). In the app's voice: Indian campus life, warm, a little cheeky. No vulgarity, nothing After dark, no names of real people.
- Petals: 60 words, A–Z only, 3–10 letters, each with the hint `campus slang` (e.g. PROXY, BUNK, JUGAAD, FUNDA, RATTA, FACHCHA, BACKLOG, XEROX, VIVA, ATKT) or `everyday word` (e.g. CHAI, SAMOSA, PILLOW, BUCKET, UMBRELLA). Both hints used.
- Rough Sketch: 80 drawable campus things, letters and single spaces, 2–24 characters (e.g. Samosa, Cutting chai, Cycle, Water bottle, Ceiling fan, Auto rickshaw, ID card, Notice board, Cricket bat, Lab coat). Something a person can draw in a minute.

**Loader**, in `content.py`, after `CONTENT` (`:163`):

```python
PRIVATE_PACKAGE: Final = Path(__file__).with_name("private_content.json")
PETALS_HINTS: Final = ("campus slang", "everyday word")

@dataclass(frozen=True, slots=True)
class PetalsWord:
    word: str
    hint: str

@dataclass(frozen=True, slots=True)
class PrivateContent:
    petals_words: tuple[PetalsWord, ...]
    sketch_words: tuple[str, ...]

def load_private(path: Path = PRIVATE_PACKAGE) -> PrivateContent: ...

PRIVATE: Final = load_private()
```

`load_private` raises `ValueError` for each case of [02 §2.3](02-architecture.md#23-structural-decisions):
- a Petals word not matching `^[A-Z]{3,10}$`;
- a hint not in `PETALS_HINTS`;
- a sketch word not matching `^[A-Za-z]+( [A-Za-z]+)*$`, or outside 2–24 characters;
- a duplicate in either list. Sketch words are compared by `word.casefold().replace(" ", "")`.

The message names the file and the entry by **list and index**, never by the word: `f"{path.name}: petals.words[{i}]: …"`, `f"{path.name}: roughSketch.words[{i}]: …"`, and for a duplicate the index of the second occurrence. A word in the message would put a private word in boot and CI logs ([02 §10.3](02-architecture.md#103-secrecy) policy).

**Loading.** At import, once. A malformed file stops the API from importing, and the Campus feed too (`campus/games.py:47` imports `content`; R-08). That is intended: `test_private_words_are_well_formed` catches it in CI before any deploy.

**Who reads it.** Only `petals.new_content` and `sketch.new_content`, at start. Views and every other rule read the run's own `content` (PD-1). Rule modules import `PRIVATE` as a module global and read it inside the function (`PRIVATE.petals_words`), so a secrecy test can monkeypatch `petals.PRIVATE` / `sketch.PRIVATE` (§5.3).

### 2.5 Schemas

Add exactly the request models of [02 §5.2](02-architecture.md#52-answers-requests) (`SKETCH_SHAPE_MAX`, `MoveAnswer`, `WordPickAnswer`, `LetterAnswer`, `StrokeIn` per PD-2, `SketchAnswer`, `WordGuessAnswer`) before the `Answer` union (`schemas.py:136`), and add the five answer classes to the union. Add exactly the response models of [02 §5.3](02-architecture.md#53-runs-responses) (`MoveOut`, `TttRunOut`, `DotsMoveOut`, `BoxesOut`, `DotsRunOut`, `DiscOut`, `DropFourRunOut`, `PetalsOfferOut`, `PetalsGuessOut`, `PetalsRunOut`, `StrokeOut`, `SketchGuessOut`, `SketchRunOut`) after `CricketRunOut` (`:438-447`), and the five run DTOs to the `RunOut` union (`:450-465`). The docstrings in 02 are the docstrings: they say what each field means and when it is null (OpenAPI carries them to the app).

Facts that decide behaviour:
- `ApiModel` (`core/schemas.py:9-24`) sets `extra="forbid"` (an unknown field is 422 `validation_failed`) and `str_strip_whitespace=True` (`" A"` arrives as `"A"`, `"   "` as `""`).
- Every schema refusal is 422 `validation_failed` with `fields`, never `answer_invalid` (R-18): a `roundKey` / `clientCommandId` failing its pattern, `at` outside 0–39, `choice` outside 0–2, `letter` not `^[A-Z]$` (`"a"`), `text` over 40, a point without exactly three integers, `strokes: []`, over 600 strokes, `points: []`, over 600 points in one stroke. The validation handler never echoes the submitted value (`core/errors.py:270-288`, `_field_message` and `_validation_fields`): a field's message is pydantic's own only for a schema-built error (a length, a pattern, the allowed values), or a validator's sentence that repeats no run of six or more characters of what was sent; anything else reads `Invalid value.` (`INVALID_VALUE`, `:203`). So tests assert the 422's `code` and the field **names** in `fields`, never a message text, and a Wave 2 validator (if one is ever needed) never quotes its input.
- `MoveAnswer.at` is 0–39 for all three boards. Each game refuses what its own board doesn't have (`problem`, §3.3).
- No new class name collides with an existing OpenAPI schema name (checked by the backend research).

### 2.6 The five rule stubs

Create `rules/ttt.py`, `rules/dots.py`, `rules/drop_four.py`, `rules/petals.py`, `rules/sketch.py`. Each has a module docstring naming its game and "Filled by W2-0N", and exactly the six dispatch functions below, each with the full signature and the body `raise NotImplementedError` (no message). Lanes keep these signatures.

```python
def new_content(
    match: Match, viewer: uuid.UUID, earlier: Sequence[Mapping[str, Any]]
) -> dict[str, Any]: ...
# petals, sketch only:
def new_content(
    match: Match, viewer: uuid.UUID, earlier: Sequence[Mapping[str, Any]], *, rand: Rand
) -> dict[str, Any]: ...

def clean(
    run: ActivityRun, viewer: uuid.UUID, round_key: str, answer: Answer, answers: Answers,
    *, now: datetime,
) -> dict[str, Any]: ...
def finished(run: ActivityRun, answers: Answers) -> bool: ...
def mover(run: ActivityRun, answers: Answers) -> uuid.UUID | None: ...
def outcome(run: ActivityRun, answers: Answers) -> dict[str, Any]: ...

def view(
    run: ActivityRun, viewer: uuid.UUID, partner: uuid.UUID, answers: Answers, base: dict[str, Any]
) -> TttRunOut: ...   # DotsRunOut / DropFourRunOut / PetalsRunOut
# sketch only:
def view(
    run: ActivityRun, viewer: uuid.UUID, partner: uuid.UUID, answers: Answers, base: dict[str, Any],
    *, listed: bool,
) -> SketchRunOut: ...
```

Stubs make every new kind fail loudly (a 500, or "left out" in the list) rather than silently (R-01). Nothing reaches them in W2-01: the app's stub screens never call `useRun`, and W2-01's tests insert runs directly (R-11).

### 2.7 Dispatch

One branch per kind in each shared entry point, each **before** any `round_keys` / `SINGLE_ROUND` lookup (R-01). The five never join `SINGLE_ROUND`, `SEALED_ROUND_KINDS`, `CHOICE_KINDS`, `REVEAL_KINDS`, `WRITTEN_KINDS` or the `rounds_reveal` tuple (`service.py:435-439`); joining `SINGLE_ROUND` would make `all_in` mark them READY (R-06).

| Where | Insert | Branch |
|---|---|---|
| `rules/classic.py` `clean_answer` | after the Book Cricket line `:137-138`, before `:139` | `if kind is ActivityKind.TIC_TAC_TOE: return ttt.clean(run, viewer, round_key, answer, answers, now=now)`, and the same for `dots`, `drop_four`, `petals`, `sketch` |
| `rules/sealed.py` `complete` | after `:36-37`, before `return False` `:41` | `if run.kind is ActivityKind.TIC_TAC_TOE: return ttt.finished(run, answers)`, … |
| `rules/sealed.py` `status_of` | after the Book Cricket branch `:75-76` (any place after `:53-56` and before `:89` works) | `if run.kind is ActivityKind.TIC_TAC_TOE: return "inProgress" if ttt.mover(run, answers) == viewer else "waitingForPartner"`, … |
| `rules/views.py` `view` | signature `:66-72` gains `*, listed: bool = False`; branches before `key = SINGLE_ROUND[run.kind]` `:327` | `if run.kind is ActivityKind.TIC_TAC_TOE: return ttt.view(run, viewer, partner, answers, base)`, …; Rough Sketch: `return sketch.view(run, viewer, partner, answers, base, listed=listed)` |
| `rules/outcome.py` `outcome_of` | before `return None` `:26` | `if run.kind is ActivityKind.TIC_TAC_TOE: return ttt.outcome(run, answers)`, … |
| `rules/__init__.py` | docstring `:1-24` | Add the five kinds and their round keys ([02 §5.4](02-architecture.md#54-round-keys)) and `turns` to the package list. No new re-export. |
| `service.py` `_new_content` | at the top of the function, before the shared `earlier` query `:225-233` (so a Wave 2 start runs one query, not two; it is still before the `{}` fallback `:273` that 02 names) | see below |

Each of `classic.py`, `sealed.py`, `views.py`, `outcome.py` imports the five modules the way it imports `cricket, npat, sps` today (`from app.modules.activities.rules import cricket, dots, drop_four, npat, petals, sketch, sps, ttt`; ruff's isort orders the names).

`_new_content`'s branches (a short example; `secrets` is `service`'s own module global, so tests can replace it, `test_cricket.py:33-45`):

```python
if kind is ActivityKind.TIC_TAC_TOE:
    return ttt.new_content(match, viewer, await _earlier_of_kind(db, match, kind))
if kind is ActivityKind.DOTS_AND_BOXES:
    return dots.new_content(match, viewer, await _earlier_of_kind(db, match, kind))
if kind is ActivityKind.DROP_FOUR:
    return drop_four.new_content(match, viewer, await _earlier_of_kind(db, match, kind))
if kind is ActivityKind.PETALS:
    earlier = await _earlier_of_kind(db, match, kind)
    return petals.new_content(match, viewer, earlier, rand=secrets.randbelow)
if kind is ActivityKind.ROUGH_SKETCH:
    earlier = await _earlier_of_kind(db, match, kind)
    return sketch.new_content(match, viewer, earlier, rand=secrets.randbelow)
```

`service.py` imports the five modules directly: `from app.modules.activities.rules import dots, drop_four, petals, sketch, ttt`.

Every move, pick, letter, drawing and guess is one `activity_answers` row (PK `(run_id, user_id, round_key)`, `round_key` String(40), `models/activities.py:84-103`). No table or column is added ([02 §7](02-architecture.md#7-database)).

### 2.8 Rooms, invitations and presence

- **`ACTIVITY_ROOM`** (`rooms/invitations.py:42-58`): add the five, each `→ DuoRoom.GAMES`, after `BOOK_CRICKET` `:57`.
- **Invitations** need nothing else. `send` (`:150-201`) checks `ACTIVITY_ROOM.get(body.activity) is not body.room` (`:154-157`): an invitation to a new kind in room `games` is 201; in any other room it is 422 `invitation_invalid` with `fields == {"activity": "wrong_room"}`.
- **Presence** needs nothing per kind. `RoomEnter.activity: ActivityKind | None` (`realtime/protocol.py:95`) accepts the new members once the enum has them; `gateway._enter` (`realtime/gateway.py:334-343`) closes 1008 when `ACTIVITY_ROOM[activity].value != room`. EXISTING tests in `tests/realtime/test_presence_activity.py` cover the mechanism.
- **Completeness:** `tests/rooms/test_invitations.py:27` `test_each_activitys_room_is_the_apps` asserts `set(ACTIVITY_ROOM) == set(ActivityKind)` and that the map equals the app's `frontend/src/config/activities.ts` (regex `kind: "…",\s*room: "…"`). It is red from the backend commit until the app commit adds the five `ACTIVITIES` entries (the Wave 1 Ruling 5 pattern; see §2.15).

### 2.9 The games summary

`summary._last_result` (`summary.py:61-76`) today returns a result only when the outcome has both `"winner"` and `"score"` (`:65-66`). Change it so that ([02 §3.1](02-architecture.md#31-backend), R-04):

| Outcome | `LastResult` |
|---|---|
| None, `{}`, or no `"winner"` key (Wave 1's movie pick; **Rough Sketch** `{"guessed", "tries"}`) | `winner=None, summary=None, score=None, at` (today's date-only path) |
| `"winner"` and no `"score"` (Tic-tac-toe, Drop Four, Petals) | `winner="draw"` if `outcome["winner"] is None`, else `"me"` if it equals `str(viewer)`, else `"them"`; `summary=None`, `score=None`, `at` |
| `"winner"` and `"score"` (SPS, NPAT, Book Cricket, Dots & Boxes) | today's path, byte-identical: `_line(kind, mine, theirs)` and `LastScore` |

The test is `"winner" in outcome`, never truthiness: a draw's winner is `None`. Rough Sketch needs no change of its own: its outcome must simply never carry a `winner` key, because `None` would read as "draw" (Ruling 26). `games` (`:79-110`) is kind-agnostic: Rough Sketch counts as played (completed, not ended) with `last.winner is None`, so the row shows "Played N times" only. Ended runs never count (`NOT_ENDED`, `:23`, `:101`). `tests/activities/test_games_summary.py:44-72` stays green unchanged.

### 2.10 Earlier runs (AD-1, PD-5)

New helper in `service.py`, next to `_new_content`:

```python
async def _earlier_of_kind(
    db: AsyncSession, match: Match, kind: ActivityKind
) -> list[dict[str, Any]]:
    """Every earlier run's content of ``kind`` in the Duo, ended runs included, oldest
    first. The Wave 2 kinds read it (X's swap, words already offered or drawn): a game
    that was ended still had an X, and still showed its word."""
```

- Query: `select(ActivityRun.content).where(ActivityRun.match_id == match.id, ActivityRun.kind == kind).order_by(ActivityRun.created_at, ActivityRun.id)`. **No `NOT_ENDED` filter, no status filter.** At start time there is no open run of the kind (start resumes one), so every row is a completed run.
- `created_at` is the database's `now()` at insert (`db/base.py:42-43`). Runs started by separate requests are ordered by it; a test that inserts several runs in one transaction gets equal `created_at` and falls back to the random `id` order, so order-sensitive tests start runs through the API.
- The shared `earlier` query (`service.py:225-233`, `NOT_ENDED`, no order) is unchanged for Wave 1 kinds.

### 2.11 Listed mode, `view_for` and the publisher (AD-5, PD-3)

One flag, the one that already exists in `service.views` (`:116-145`), runs from `list_runs` and the publisher down to `sketch.view` ([02 §5.6](02-architecture.md#56-listed-mode-and-strokes)).

1. **`_answers`** (`service.py:93-106`) gains `*, unread: Callable[[ActivityAnswer], bool] | None = None`. A row for which `unread(row)` is true is stored as the placeholder `{}` under its `(user_id, round_key)`, with no decrypt and no `json.loads`. Every other row is unchanged.
2. **`views`**: build `drawings = {run.id for run in runs if run.kind is ActivityKind.ROUGH_SKETCH}`; when `listed`, call `_answers(db, cipher, ids, unread=lambda row: row.run_id in drawings and row.round_key == "sketch")`; otherwise no `unread`. Pass `listed=listed` to `rules.view(...)` in both the guarded loop (`:135`) and the plain list (`:145`). The guard, its log line and its docstring stay as they are.
3. **`rules.view`** (`views.py:66`) takes `*, listed: bool = False` and passes it to `sketch.view` only. Other kinds ignore it.
4. **`view_for`** (`:148-154`) becomes `view_for(db, cipher, run, viewer, *, listed: bool = False) -> RunOut | None`: `shown = await views(db, cipher, viewer, partner_of(match, viewer), [run], listed=listed)`; return `shown[0] if shown else None`. It returns `None` only when `listed` and the view failed, which `views` has already logged once.
5. **`publisher.activity_changed`** (`realtime/publisher.py:205-244`): the `else` branch (`:236-243`) calls `view_for(db, cipher, run, member, listed=True)`; on `None` it `continue`s to the next member, sending that member nothing. The other member still gets their event. `answered` and `ready` are unchanged (ids only).

Effects:
- Rough Sketch strokes never ride in the run list or any socket event, `activity:completed` included (AD-5). Every other single-run path (start, get, answer, end) is non-listed and carries them.
- Wave 1 kinds' list and event views are byte-identical (they ignore `listed`; nothing of theirs is unread).
- An event whose view fails is now skipped for that member instead of raising and retrying the outbox message (R-13, accepted).

**Test helper change (required).** `tests/activities/test_run_list.py:33-42` `_broken` replaces `rules.view` with `view(run, *rest)`. Once `views` passes `listed=`, that replacement raises `TypeError` for every run. W2-01 changes it to `def view(run: ActivityRun, *rest: Any, **named: Any) -> RunOut` returning `real(run, *rest, **named)`. The three tests in that file then pass unchanged.

### 2.12 Test builders

Add to `tests/activities/conftest.py` after `guess` (`:81-82`):

```python
def move(at: int) -> dict[str, Any]:          # {"type": "move", "at": at}
def word_pick(choice: int) -> dict[str, Any]: # {"type": "word_pick", "choice": choice}
def letter(value: str) -> dict[str, Any]:     # {"type": "letter", "letter": value}
def sketch(strokes: list[list[list[int]]]) -> dict[str, Any]:
    # {"type": "sketch", "strokes": [{"points": points} for points in strokes]}
def word_guess(text: str) -> dict[str, Any]:  # {"type": "word_guess", "text": text}
```

### 2.13 OpenAPI regeneration

After §2.5, from `backend/`: `.venv/Scripts/python.exe scripts/export_openapi.py` (it prints the file and its path count; the count is unchanged, since there are no new endpoints). Commit `backend/openapi/openapi.json` with the backend commit. Then, in `frontend/`, `npm run api:types` regenerates `src/services/api/schema.gen.ts`; commit it with the app commit, where the app maps the new DTOs (§2.15). Never edit either file by hand. CI diffs both (`ci.yml:115-118`, `:169-172`). No lane regenerates them: lanes don't change `schemas.py`.

### 2.14 W2-01's backend tests

Write these first. Values are exact.

**`tests/activities/test_kinds.py`** (the Wave 1 tests there stay unchanged):
- `WAVE2_KINDS = ("tic_tac_toe", "dots_and_boxes", "drop_four", "petals", "rough_sketch")`.
- `test_wave2_kinds_round_trip`: one `ActivityRun` and one `DuoMoment` of each, inserted directly as `test_new_kinds_round_trip` (`:31-52`) does, committed and read back; the kind sets equal `set(WAVE2_KINDS)`.
- `test_invitation_to_a_wave2_game_is_in_games_room` (parametrized over `WAVE2_KINDS`): `invite(alice, duo, "games", kind)` → 201; `invite(alice, duo, "music", kind)` → 422, `code == "invitation_invalid"`, `fields == {"activity": "wrong_room"}`.
- `test_wave2_kinds_join_no_round_collection`: none of the five is in `rules.SINGLE_ROUND`, `rules.SEALED_ROUND_KINDS`, `rules.CHOICE_KINDS`, `rules.REVEAL_KINDS`, `rules.WRITTEN_KINDS` (R-06). (The inline `rounds_reveal` tuple is covered by each lane's outbox assertion.)
- The EXISTING `test_each_kind_check_in_the_database_allows_exactly_its_enum` and `test_a_run_of_every_kind_can_be_stored` go red with §2.1 and green with §2.2. The old plan's `test_an_unknown_kind_is_refused_by_the_check` is not written: `test_the_database_refuses_a_kind_it_does_not_know` (`:83`) already covers all three CHECKs.

**`tests/activities/test_content.py`:**
- `test_wave2_content_loads`: `CONTENT.petals_wrong == 7`, `petals_offers == 3`, `sketch_guesses == 3`, `sketch_max_points == 600`, `sketch_max_bytes == 24576`, `sketch_max_coordinate == 1000`, `sketch_draw_seconds == 60`.
- `test_private_words_are_well_formed`: `len(PRIVATE.petals_words) == 60`; `len(PRIVATE.sketch_words) == 80`; `{w.hint for w in PRIVATE.petals_words} == set(PETALS_HINTS)`; `load_private(PRIVATE_PACKAGE) == PRIVATE`.
- `test_a_malformed_private_file_is_refused` (parametrized; each case edits a copy of the real file written to `tmp_path / "private_content.json"`, then `pytest.raises(ValueError, match=…)`):

  | Case | Edit | `match` |
  |---|---|---|
  | a word with a space | `petals.words[0].word = "PRO XY"` | `petals\.words\[0\]` |
  | a lower-case word | `petals.words[0].word = "proxy"` | `petals\.words\[0\]` |
  | a word too short | `petals.words[0].word = "AB"` | `petals\.words\[0\]` |
  | a word too long | `petals.words[0].word = "ABCDEFGHIJK"` | `petals\.words\[0\]` |
  | an unknown hint | `petals.words[0].hint = "slang"` | `petals\.words\[0\]` |
  | a repeated word | `petals.words[1] = petals.words[0]` | `petals\.words\[1\]` |
  | a sketch word with a digit | `roughSketch.words[0] = "Cycle 2"` | `roughSketch\.words\[0\]` |
  | a sketch word too short | `roughSketch.words[0] = "A"` | `roughSketch\.words\[0\]` |
  | a sketch word too long | `roughSketch.words[0] = "A" * 25` | `roughSketch\.words\[0\]` |
  | a sketch word repeated by case and space | `roughSketch.words[1] = words[0].upper().replace(" ", "")` | `roughSketch\.words\[1\]` |

  Each case also asserts the refused word is **not** in the message.
- `test_private_words_never_reach_the_app`: the shared package's `petals` and `roughSketch` sections have no `words` key; no file under `frontend/src` contains the text `private_content`.

**`tests/activities/test_turns.py`** (pure): §3.7.

**`tests/activities/test_games_summary.py`** (runs inserted directly as `ActivityRun(match_id=…, kind=…, started_by_id=alice, status=ActivityRunStatus.COMPLETED, completed_at=datetime.now(UTC), content=…, outcome=…)`, committed, then `GET /v1/duos/{id}`; `start` would hit the stubs):
- `test_last_result_names_a_winner_without_a_score` (parametrized): `tic_tac_toe` `{"winner": <alice>, "line": [0, 1, 2]}` → Alice's `last` is `{"winner": "me", "summary": None, "score": None, "at": …}` and Bob's is `"them"`; `tic_tac_toe` `{"winner": None, "line": None}` → both `"draw"`, `summary` and `score` `None`.
- `test_an_outcome_without_a_winner_has_no_result`: `rough_sketch` `{"guessed": True, "tries": 2}` → `played == 1`, `last.winner is None`, `last.summary is None`, `last.score is None`, `last.at` set.

**`tests/activities/test_run_list.py`:**
- The `_broken` change of §2.11; the three existing tests pass unchanged.
- `test_an_unread_answer_is_a_placeholder_and_never_decrypted` (FR-F6, the half W2-01 can test while the rules are stubs): insert a `rough_sketch` `ActivityRun` and an `ActivityAnswer(round_key="sketch", client_command_id="unread-test-01", payload=b"not-a-ciphertext", …)` for Alice directly; `await service._answers(auth.db, auth.app.state.field_cipher, [run.id], unread=lambda row: row.round_key == "sketch")` → `{run.id: {(alice_id, "sketch"): {}}}`; the captured log has no `activity_answer_unreadable` line (the bytes were never decrypted). The same call without `unread` returns `{run.id: {}}` and logs `activity_answer_unreadable` once (the control). Open the harness inside the test with `async for auth in open_harness(db_engine)` and take `capsys`, as `test_run_list.py:45-77` does, so the app's log handler writes where `capsys` reads. W2-10 tests the API half (`test_sketch_list_never_decrypts_the_drawing`).

**`tests/realtime/test_activity_events.py`:**
- `test_a_view_that_fails_for_one_member_skips_only_their_event` (FR-F6, PD-3): monkeypatch `rules.view` with a wrapper that raises `KeyError(SECRET)` when `viewer == bob_id` (and forwards `*rest, **named` otherwise); Alice starts `our_questions`; `deliver(auth)`; Alice's socket gets `activity:started` with `run.id == run["id"]`; `bob_live.silent("activity:started")`; exactly one `activity_run_view_failed` warning in the captured log, with that run id and kind `our_questions`; `SECRET` nowhere in the log. Use `open_harness(db_engine)` and `capsys` as `test_run_list.py:45-77` does.

### 2.15 Order, commit and done

Order: tests (§2.14) → §2.1 → §2.2 → §2.3 → §2.4 → §2.5 → §2.6 → `turns.py` (§3) → §2.7 → §2.8 → §2.9 → §2.10 → §2.11 → §2.12 → run → §2.13 → commit.

Commit `feat(duo): wave 2 kinds, content, DTOs and turn engine` with `openapi.json`. At that commit everything in `pytest tests/activities tests/rooms tests/realtime tests/db/test_migrations.py -q` is green **except** `tests/rooms/test_invitations.py::test_each_activitys_room_is_the_apps`, which turns green with the app commit's `config/activities.ts` entries. That one known red test between the two W2-01 commits is the Wave 1 Ruling 5 pattern and the one documented exception to "every commit leaves the tree green" (B-1, `00-ground-rules.md` §5). In the same window CI's `api:types` diff would fail too, because `schema.gen.ts` (app commit) lags `openapi.json` (this commit); nothing is pushed mid-task, so CI never sees it (C-4). Gate 1 is checked after both commits, when everything must be green. The backend part of W2-01 is done when §7.5's W2-01 row holds.

---

## 3. The shared turn engine, `rules/turns.py`

Tic-tac-toe, Dots & Boxes and Drop Four share one move shape and one refusal order ([02 §2.3](02-architecture.md#23-structural-decisions)). It is a helper for those three, not a general engine (spec non-goal). W2-01 writes it in full; lanes use it unchanged.

### 3.1 Public API

```python
@dataclass(frozen=True, slots=True)
class Move:
    by: uuid.UUID
    at: int           # a cell (0-8), a line (0-39) or a column (0-6)
    made_at: datetime # the server's time when the move was taken

def order_of(run: ActivityRun) -> tuple[uuid.UUID, uuid.UUID]: ...
    # content["order"] as UUIDs, first mover first (the shape of cricket.order_of, cricket.py:84-86)
def move_key(n: int) -> str: ...
    # f"m{n}"
def moves_of(run: ActivityRun, answers: Answers) -> list[Move]: ...
    # m1, m2, … each by whichever member of order_of(run) holds it; stops at the first key nobody holds
def clean_move(
    run: ActivityRun, viewer: uuid.UUID, round_key: str, answer: Answer, answers: Answers,
    *, mover: uuid.UUID | None, problem: Callable[[int], str | None], now: datetime,
) -> dict[str, Any]: ...
def move_outs(moves: Sequence[Move], viewer: uuid.UUID) -> list[MoveOut]: ...
    # MoveOut(by=side_of(m.by, viewer), at=m.at, made_at=m.made_at) per move, in order
```

`moves_of` reads each payload as `Move(by=member, at=int(p["at"]), made_at=datetime.fromisoformat(str(p["madeAt"])))`.

### 3.2 Whose turn, move numbering, round keys

- **Whose turn** is each game's `mover(run, answers)`, because the rule differs: Tic-tac-toe and Drop Four alternate (`order[len(moves) % 2]`); Dots & Boxes keeps the mover after a closed box. `mover` is `None` once the game is finished. The engine takes the result as its `mover` argument and never decides it.
- **Numbering:** moves are `m1`, `m2`, … in the order they were taken, whoever made them. The only key the server takes next is `move_key(len(moves_of(run, answers)) + 1)`.
- **Storage:** a move is stored under the **mover's** user id: `(mover_id, "m<n>")`. Exactly one member holds each `m<n>`. `already_answered` is per (member, key), so the other member's stale key reaches `clean_move`, which refuses it (R-16).

| Game | Keys | Next key |
|---|---|---|
| Tic-tac-toe | `m1`–`m9` | `m{len(moves) + 1}` |
| Dots & Boxes | `m1`–`m40` | `m{len(moves) + 1}` |
| Drop Four | `m1`–`m42` | `m{len(moves) + 1}` |

### 3.3 Refusals

`clean_move` checks in exactly this order ([02 §2.3](02-architecture.md#23-structural-decisions)):

| # | Check | Fails with |
|---|---|---|
| 1 | `viewer in order_of(run)` | 409 `not_your_part` |
| 2 | `isinstance(answer, MoveAnswer)` | 422 `answer_invalid` `{"answer": "wrong_type"}` |
| 3 | `(viewer, round_key)` already stored → **return** `{"at": answer.at, "madeAt": stored["madeAt"]}` (only a retried command reaches this; §3.4) | — |
| 4 | `mover == viewer` (also fails when `mover is None`) | 409 `not_your_part` |
| 5 | `round_key == move_key(len(moves) + 1)` | 422 `answer_invalid` `{"roundKey": "unknown"}` |
| 6 | `reason = problem(answer.at)` is `None` | 422 `answer_invalid` `{"at": reason}` |
| 7 | **return** `{"at": answer.at, "madeAt": now.isoformat()}` | — |

Before `clean_move` runs, the service has already refused `run_closed` (409) and `already_answered` (409) for new command ids (§1.2). A schema refusal (`at` outside 0–39, a bad key pattern) never reaches it: 422 `validation_failed`. Each game's `problem` returns only the reasons of [02 §5.5](02-architecture.md#55-errors): Tic-tac-toe `"out_of_range"` (`at > 8`) then `"taken"`; Dots & Boxes `"taken"`; Drop Four `"out_of_range"` (`at > 6`) then `"full"`.

### 3.4 Idempotency

Exactly Wave 1's mechanism (`service.py:393-410`), unchanged: the service finds this member's row with this `clientCommandId` and compares `retry.round_key` with the body's key and the stored payload with `clean_answer` of the body. Step 3 makes that comparison honest for a body that carries a choice ([02 §5.5](02-architecture.md#55-errors) "Retries and `clean`", R-14):

- same `at` → `{"at": at, "madeAt": T}` equals the stored `{"at": at, "madeAt": T}` → 200, the run as it is, version untouched;
- different `at` → `{"at": other, "madeAt": T}` differs → 422 `client_command_id_reused`, nothing stored;
- a different round key with a known id → 422 `client_command_id_reused` (the service's own key check).

Step 3 comes before steps 4–6, so retrying the final move of a finished or ended game compares instead of raising (R-15). A second command id for a stored key is 409 `already_answered` (service). Two devices sending one move at once: the row lock serializes them; one 201, one 409 `already_answered`.

### 3.5 `madeAt`

- The server stamps it: `now` is the `service._now()` of the request (`service.py:392`), passed down through `clean_answer(..., now=now)`. The app never sends a time for a move.
- Stored inside the encrypted payload as `now.isoformat()` (e.g. `"2026-11-23T18:00:20.123456+00:00"`), because `_answers` returns payloads, not row metadata ([02 §7](02-architecture.md#7-database)).
- Read back with `datetime.fromisoformat`, emitted as `MoveOut.made_at`; pydantic serializes UTC as `…Z` (`"madeAt": "2026-11-23T18:00:20.123456Z"`).
- A retry keeps the first `madeAt` (step 3).

### 3.6 Completion

The engine never completes a run. After the row is stored, the service asks `rules.complete` → `<game>.finished(run, answers)`; when true it sets COMPLETED, stores `<game>.outcome(run, answers)`, keeps one moment (`keeps_moment` is `True` for every non-choice kind, `sealed.py:99-100`) and emits `completed` (`service.py:451-459`). A finished game always completes in the same transaction as its last move, so a run that `finished()` says is over is never OPEN, and an ended run is never "finished" by its rules.

### 3.7 Tests (`tests/activities/test_turns.py`, pure, W2-01)

Build an in-memory `ActivityRun(kind=ActivityKind.TIC_TAC_TOE, content={"order": [str(a), str(b)]})` and an `answers` dict directly; `T = "2026-11-21T18:00:00+00:00"`, `now = datetime(2026, 11, 21, 18, 5, tzinfo=UTC)`. Assert refusals with `pytest.raises(AppError)` on `.status`, `.code`, `.fields`.

- `test_order_and_keys`: `order_of(run) == (a, b)`; `move_key(3) == "m3"`.
- `test_moves_come_in_key_order_and_stop_at_a_gap`: answers `(a, "m1") = {"at": 4, "madeAt": T}`, `(b, "m2") = {"at": 0, "madeAt": T}`, `(a, "m4") = {"at": 8, "madeAt": T}` → `[Move(a, 4, datetime.fromisoformat(T)), Move(b, 0, …)]` (two moves).
- `test_clean_move_refuses_in_order`, with `(a, "m1")` stored:
  - viewer `c` (not in `order`) → 409 `not_your_part`;
  - viewer `b`, a `ChoiceAnswer(type="choice", choice=0)` → 422 `{"answer": "wrong_type"}`;
  - viewer `a`, key `m2`, `mover=b` → 409 `not_your_part`;
  - viewer `b`, key `m3`, `mover=b` → 422 `{"roundKey": "unknown"}`;
  - viewer `b`, key `m2`, `mover=b`, `problem=lambda at: "taken"` → 422 `{"at": "taken"}`;
  - viewer `b`, key `m2`, `mover=b`, `problem=lambda at: None`, `at=4` → `{"at": 4, "madeAt": now.isoformat()}`.
- `test_a_retried_move_is_compared_not_replayed`: with `(a, "m1") = {"at": 4, "madeAt": T}`, viewer `a`, key `m1`, `mover=b` (no longer `a`'s turn), `problem=lambda at: "taken"`: `at=4` → `{"at": 4, "madeAt": T}`; `at=0` → `{"at": 0, "madeAt": T}`. Also with `mover=None` (finished) → the same two results.
- `test_move_outs_are_from_the_viewers_side`: the two moves above, viewer `b` → `[MoveOut(by="them", at=4, …), MoveOut(by="me", at=0, …)]`.

---

## 4. The games

Each rules task fills its W2-01 stub and writes one test file. Follow [01 §7](01-blueprint.md#7-order-inside-each-lane): pure tests first (see them fail with `NotImplementedError`), then API tests, then the pure functions, then `new_content`, `clean`, `mover`, `finished`, `outcome`, `view`.

Conventions for all five:
- Content stores member ids as strings (`str(uuid)`); read them back with `uuid.UUID(str(...))`.
- The other member is `partner_of(match, viewer)` from `app.modules.duos.lifecycle` (`:35-36`; that module imports no feature module). Don't write a second helper.
- A view spreads `**base` (it already has `id`, `status`, `started_by`, `started_at`, `updated_at`, `completed_at`, `ended`, `version`, `moment`; `views.py:75-89`). `turn` is `None` whenever `run.status is ActivityRunStatus.COMPLETED`, ended included. A view renders any prefix of moves: an ended run can stop anywhere ([02 §4.4](02-architecture.md#44-end-game-and-the-14-day-idle-end)).
- `status` comes from `status_of` → `mover` (§2.7): `"inProgress"` when the viewer moves next, else `"waitingForPartner"`; `"completed"` once completed.
- A game may compute its state once per call through a private `_state(run, answers)`; each view still replays twice (`status_of`, then `view`), which is accepted ([02 §11](02-architecture.md#11-performance)).
- No code here raises an exception whose message holds a word, an answer or any user text (§5.6). Never index a dict by a word.
- API tests use `matched_pair(auth)` (`tests/duos/conftest.py:49-67`; both on an unlimited plan), `client_of(auth, pair.a)` (`tests/chat/conftest.py:20-28`), and the builders in `tests/activities/conftest.py`. Alice is `pair.a` and starts unless a test says otherwise.
- Every finish test asserts: the stored `outcome`; exactly one `DuoMoment` with this `run_id` and `kind == MomentKind.<KIND>`; the completed view's `moment` is not `None`; the outbox `activity.changed` changes for the run are exactly `["started", "answered", …, "completed"]` (no `revealed`, no `ready`; R-06); and the Duo's `games[kind]` from `GET /v1/duos/{id}`.

### 4.1 Tic-tac-toe (W2-02)

**Purpose.** The free-period classic: nine cells, three in a line. Played live or one move at a time.

**Rules.**
- Board: nine cells, `cell = 3 * row + column`, row by row (0 top left, 4 middle, 8 bottom right).
- Roles (Ruling 25): `content["order"] = [x_id, o_id]`; X moves first. X is the starter on the Duo's first game; on every later game X is whoever was O in the Duo's previous Tic-tac-toe run, **ended runs included**, whoever starts it (AD-1, FR-T1).
- A move: a free cell 0–8, by the mover. Moves alternate from X: `mover = order[len(moves) % 2]` until finished.
- End: after each move, scan `LINES` in order (rows, columns, diagonals); the first line whose three cells one member owns ends the game with that member winning and that line. A move that completes two lines reports the first in `LINES` order. Nine moves with no line is a draw. The line is checked first, so a line made by the ninth move is a **win** (FR-T3).
- Outcome (Ruling 26): `{"winner": str(id) | None, "line": [c, c, c] | None}`. Summary: winner me / them / draw, no score (§2.9).

**Content and new content.**
- `new_content(match, viewer, earlier)`: `other = partner_of(match, viewer)`. With `earlier` empty → `{"order": [str(viewer), str(other)]}`. Else `x = uuid.UUID(str(earlier[-1]["order"][1]))` (the previous run's O; `earlier` is oldest first) and `{"order": [str(x), str(the member who isn't x)]}`.

**Validation and errors** (beyond the common ones of [02 §5.5](02-architecture.md#55-errors)):

| Input | Response |
|---|---|
| `at` 9–39 | 422 `answer_invalid` `{"at": "out_of_range"}` |
| `at` a cell with a mark | 422 `answer_invalid` `{"at": "taken"}` |
| `at` 40+, a negative `at` | 422 `validation_failed` |
| a move when you aren't the next mover | 409 `not_your_part` |
| `m<n>` other than the next key | 422 `answer_invalid` `{"roundKey": "unknown"}` |
| a key you already hold, new command id | 409 `already_answered` |
| a known command id, different cell or key | 422 `client_command_id_reused` |
| any move on a completed run (finished or ended), new command id | 409 `run_closed` |
| a non-`move` answer | 422 `answer_invalid` `{"answer": "wrong_type"}` |

**View** (`TttRunOut`, [02 §5.3](02-architecture.md#53-runs-responses)), per viewer:

| Field | Value |
|---|---|
| `mark` | `"x"` if `viewer == order[0]`, else `"o"` |
| `board` | nine entries: `side_of(owner, viewer)` or `None` |
| `moves` | `turns.move_outs(moves, viewer)` |
| `turn` | `side_of(mover, viewer)` while OPEN; `None` once completed |
| `line` | the winning three cells as a list, else `None` |
| `winner` | `None` while playing and on an ended run; `"draw"` for nine moves with no line; else `side_of(winner, viewer)` |

Nothing is secret: both see every move. `listed` is ignored.

**Moment.** One, `MomentKind.TIC_TAC_TOE`, on a finished (not ended) game.

**Security.** `problem` bounds the board (`at > 8`), since the schema's 0–39 is shared (R-17). The turn is checked under the run's row lock.

**Performance.** ≤ 9 answer rows per run; a view is ≤ 1.5 KB.

**Public functions.**

```python
LINES: Final[tuple[tuple[int, int, int], ...]] = (
    (0, 1, 2), (3, 4, 5), (6, 7, 8), (0, 3, 6), (1, 4, 7), (2, 5, 8), (0, 4, 8), (2, 4, 6),
)

@dataclass(frozen=True, slots=True)
class TttState:
    board: list[uuid.UUID | None]
    line: tuple[int, int, int] | None
    winner: uuid.UUID | None
    finished: bool
    mover: uuid.UUID | None

def replay(order: tuple[uuid.UUID, uuid.UUID], cells: Sequence[int]) -> TttState: ...
# + the six dispatch functions of §2.6, returning TttRunOut from view
```

**Tests** (`tests/activities/test_ttt.py`; `a, b = uuid.uuid4(), uuid.uuid4()` in pure tests; "X0 O3" means X plays cell 0, then O plays cell 3):

Pure:
- `test_ttt_replay_finds_the_first_line`: `replay((a, b), [0, 3, 1, 4, 2])` → `line == (0, 1, 2)`, `winner == a`, `finished`, `mover is None`; `replay((a, b), [0, 1, 2, 4, 3, 5, 7, 6, 8])` → `line is None`, `winner is None`, `finished`; `replay((a, b), [4])` → `mover == b`, not `finished`.
- `test_ttt_a_move_making_two_lines_reports_the_first`: `replay((a, b), [0, 1, 3, 2, 5, 6, 8, 7, 4])` → `line == (3, 4, 5)` (not `(0, 4, 8)`), `winner == a`.
- `test_ttt_new_content_swaps_x` (in-memory `Match(user_low_id=a, user_high_id=b)`): `earlier=[]`, viewer `b` → `{"order": [str(b), str(a)]}`; `earlier=[{"order": [str(a), str(b)]}]`, viewer `a` → `{"order": [str(b), str(a)]}`, viewer `b` → the same; `earlier=[{"order": [str(a), str(b)]}, {"order": [str(b), str(a)]}]` → `{"order": [str(a), str(b)]}`.

API:
- `test_ttt_starter_is_x_and_turns_alternate` (`service._now` patched to `datetime(2026, 11, 21, 18, 0, tzinfo=UTC)`): Alice `mark == "x"`, `turn == "me"`, `status == "inProgress"`, `board == [None] * 9`, `moves == []`; Bob `mark == "o"`, `turn == "them"`, `status == "waitingForPartner"`. Alice `m1` at 4 → Bob's view `board[4] == "them"`, `turn == "me"`, `status == "inProgress"`, `moves == [{"by": "them", "at": 4, "madeAt": "2026-11-21T18:00:00Z"}]`.
- `test_ttt_refusals`: Bob `m1` at 0 → 409 `not_your_part`; Alice `m1` at 4 → 201; Alice `m2` at 0 → 409 `not_your_part`; Bob `m2` at 4 → 422 `{"at": "taken"}`; Bob `m2` at 9 → 422 `{"at": "out_of_range"}`; Bob `m2` at 40 → 422 `validation_failed`; Bob `m3` at 0 → 422 `{"roundKey": "unknown"}`; Bob `m2` with `{"type": "choice", "choice": 0}` → 422 `{"answer": "wrong_type"}`; Alice `m1` at 0, new command id → 409 `already_answered`; Bob's `board[0] is None` and `len(moves) == 1`.
- `test_ttt_retry_same_command_returns_run`: Alice `m1` at 4 with id `"cmd-ttt-0001"` twice → 201 then 200, the same `version`, one `ActivityAnswer` row for the run.
- `test_ttt_reused_command_id_for_another_cell_is_refused`: Alice `m1` at 4 with `"reuse-id-0001"` → 201; Alice `m1` at 0 with that id → 422 `client_command_id_reused`; Alice `m3` at 0 with that id → 422 `client_command_id_reused`; Bob's `board[0] is None`.
- `test_ttt_two_devices_sending_one_move_land_once`: two `client_of(auth, pair.a)` clients send `m1` at 4 and `m1` at 0 (different ids) under `asyncio.gather` → status codes sorted `[201, 409]`, the 409 `already_answered`; one answer row; Bob's board holds exactly one mark.
- `test_ttt_three_in_a_line_wins`: X0 O3 X1 O4 X2 → Alice `status == "completed"`, `winner == "me"`, `line == [0, 1, 2]`, `turn is None`; Bob `winner == "them"`, `line == [0, 1, 2]`; stored outcome `{"winner": <alice id>, "line": [0, 1, 2]}`; one moment; outbox changes `["started", "answered" × 5, "completed"]`; Alice's `games["tic_tac_toe"] == {"played": 1, "last": {"winner": "me", "summary": None, "score": None, "at": …}}`.
- `test_ttt_full_board_without_a_line_is_a_draw`: X0 O1 X2 O4 X3 O5 X7 O6 X8 → both `winner == "draw"`, `line is None`; outcome `{"winner": None, "line": None}`; Alice's `last.winner == "draw"`.
- `test_ttt_win_on_the_ninth_move_is_a_win_not_a_draw` (Review Focus 2): X0 O1 X2 O4 X5 O3 X7 O6 X8 → Alice `winner == "me"`, `line == [2, 5, 8]`.
- `test_ttt_move_after_the_end_or_an_end_game_is_refused` (Review Focus 3): after the win above (X0 O3 X1 O4 X2), Bob `m6` at 5 → 409 `run_closed`. Alice starts game 2 (Bob is X there, by the swap) and ends it at once with `POST …/end`; Bob `m1` at 0 → 409 `run_closed`.
- `test_ttt_retry_of_the_winning_move_after_the_end_is_a_retry` (R-15): X's winning `m5` at 2 sent with `"win-cmd-0001"` → 201 `completed`; the same id and body again → 200, the same `version`.
- `test_ttt_an_ended_run_has_no_turn`: Alice `m1` at 4, then Alice ends it → both views `status == "completed"`, `ended is True`, `turn is None`, `winner is None`, `line is None`, `board[4]` still drawn; no moment; `games` has no `tic_tac_toe` entry.
- `test_ttt_rematch_swaps_x_whoever_starts_it`: game 1 Alice starts and wins as X (X0 O3 X1 O4 X2); Alice starts game 2 → Alice `mark == "o"`, `turn == "them"`, Bob `mark == "x"`, `turn == "me"`; game 2 is played to Bob's win as X (Bob 0, Alice 3, Bob 1, Alice 4, Bob 2); Bob starts game 3 → Bob `mark == "o"`, `turn == "them"`, Alice `mark == "x"`.
- `test_ttt_an_ended_game_still_swaps_x` (AD-1, FR-T7): Alice starts (X), `m1` at 4, Bob ends it; Alice starts again → Alice `mark == "o"`, Bob `mark == "x"`, Bob's `turn == "me"`.
- `test_ttt_moves_are_heard_live`: with `subscribed`, `ready` sockets for both (`tests/realtime/conftest.py`), Alice `m1` at 4, `deliver(auth)` → Bob's `activity:answered` has exactly the keys `{"type", "duoId", "runId", "kind", "roundKey", "by", "at"}` with `roundKey == "m1"`, `by == "them"`, `kind == "tic_tac_toe"`; after a win, Bob's `activity:completed` has `run.winner == "them"`, `run.turn is None`.

**Done when** §7.5's rules-task row holds for `test_ttt.py`. Commit `feat(activities): Tic-tac-toe`.

### 4.2 Dots & Boxes (W2-04)

**Purpose.** The slow desk game: draw a line, close a box, go again.

**Rules.**
- Board: 5 × 5 dots, 40 lines, 16 boxes. Across lines `h(r, c) = 4r + c` (r 0–4, c 0–3) are 0–19; down lines `v(r, c) = 20 + 5r + c` (r 0–3, c 0–4) are 20–39; box `(r, c)` is `4r + c` (r, c 0–3) (FR-D1).
- A box's lines: top `h(r, c)`, bottom `h(r + 1, c)`, left `v(r, c)`, right `v(r, c + 1)`. An across line `h(r, c)` borders the boxes above `(r − 1, c)` and below `(r, c)` where they exist; a down line `v(r, c)` borders left `(r, c − 1)` and right `(r, c)` where they exist.
- Roles (Ruling 25): the starter moves first: `order = [starter, other]`.
- A move: a line not drawn, by the mover. If it completes one or two boxes, the mover owns them and **moves again**; otherwise the turn passes. A line closing two boxes counts both (FR-D2).
- End: when all 16 boxes are owned; then nobody moves (`mover is None`). Every line in order 0–39 ends 8–8 with the last move closing box 15 (FR-D3).
- Outcome (Ruling 26, OQ-1 default A): `{"winner": str(id) | None, "score": {str(a): n, str(b): m}}`, both members always present; `None` at 8–8 (a draw). Summary: today's score path, e.g. "9 to 7", "8 to 8".

**Content and new content.** `new_content(match, viewer, earlier)` → `{"order": [str(viewer), str(partner_of(match, viewer))]}`. `earlier` is unused (the uniform signature; one cheap query).

**Validation and errors:**

| Input | Response |
|---|---|
| a drawn line | 422 `answer_invalid` `{"at": "taken"}` |
| `at` 40+ | 422 `validation_failed` (every 0–39 is a line) |
| a move while the other moves (including during their extra turn) | 409 `not_your_part` |
| a stale or skipped key | 422 `answer_invalid` `{"roundKey": "unknown"}` |
| the rest | as Tic-tac-toe's table |

**View** (`DotsRunOut`):

| Field | Value |
|---|---|
| `lines` | 40 entries, across 0–19 then down 20–39: `side_of(drawer, viewer)` or `None` |
| `boxes` | 16 entries, row by row: `side_of(owner, viewer)` or `None` |
| `moves` | `DotsMoveOut(by, at, made_at, closed)` per move; `closed` is the boxes that move closed, ascending (`[]`, one or two) |
| `turn` | `side_of(mover, viewer)` while OPEN; `None` once completed |
| `score` | `BoxesOut(mine=boxes owned by viewer, theirs=by partner)`; partial counts on an ended run |
| `winner` | `None` while playing and on an ended run; `"draw"` at 8–8; else the side with more boxes |

Nothing is secret. `listed` is ignored. **Moment:** one, `MomentKind.DOTS_AND_BOXES`.

**Security.** Every 0–39 is a line, so the schema bound is the board bound. The extra turn is decided by the server's replay, never by the app.

**Performance.** ≤ 40 answer rows per run; a full-board view is ≤ 5 KB; a game is up to 40 `activity:answered` per member and 40 GETs each.

**Public functions.**

```python
LINES: Final = 40
BOXES: Final = 16

def box_lines(box: int) -> tuple[int, int, int, int]: ...  # (top, bottom, left, right)
def boxes_of(line: int) -> tuple[int, ...]: ...             # ascending

@dataclass(frozen=True, slots=True)
class DotsState:
    lines: list[uuid.UUID | None]
    boxes: list[uuid.UUID | None]
    closed: list[list[int]]  # per move, ascending
    finished: bool
    mover: uuid.UUID | None

def replay(order: tuple[uuid.UUID, uuid.UUID], lines: Sequence[int]) -> DotsState: ...
# + the six dispatch functions, view → DotsRunOut
```

**Tests** (`tests/activities/test_dots.py`):

Pure:
- `test_dots_ids`: `box_lines(0) == (0, 4, 20, 21)`; `box_lines(15) == (15, 19, 38, 39)`; `boxes_of(0) == (0,)`; `boxes_of(4) == (0, 4)`; `boxes_of(21) == (0, 1)`; `boxes_of(24) == (3,)`; `boxes_of(39) == (15,)`.
- `test_dots_every_line_in_order_ends_level` (Review Focus 1): `replay((a, b), range(40))` → `b` owns boxes 0–3 and 8–11, `a` owns 4–7 and 12–15; `finished is True`; `mover is None`; `closed[-1] == [15]`.

API:
- `test_dots_closing_a_box_goes_again`: Alice 0, Bob 20, Alice 4, Bob 21 → Bob's view `boxes[0] == "me"`, `turn == "me"`, `score == {"mine": 1, "theirs": 0}`, `moves[-1]["closed"] == [0]`, `moves[0]["closed"] == []`; Alice `m5` → 409 `not_your_part`.
- `test_dots_one_line_closing_two_boxes_counts_both` (Review Focus 1): Alice 0, Bob 4, Alice 20, Bob 1, Alice 5, Bob 22, Alice 21 → Alice's view `boxes[0] == boxes[1] == "me"`, `score == {"mine": 2, "theirs": 0}`, `moves[-1]["closed"] == [0, 1]`, `turn == "me"`.
- `test_dots_refusals`: after Alice 0: Bob `m2` at 0 → 422 `{"at": "taken"}`; Alice `m2` at 1 → 409 `not_your_part`; Bob `m3` at 1 → 422 `{"roundKey": "unknown"}`; Bob `m2` at 40 → 422 `validation_failed`; Bob `m2` at 1 with `"reuse-id-0001"` → 201, then Bob `m2` at 2 with that id → 422 `client_command_id_reused`.
- `test_dots_full_game_completes_level`: lines 0…39 in order, each sent by whoever the last response says has the turn. The senders are `ABABABABABABABABABABABBBBBAAAAABBBBBAAAA` (A = Alice). The 40th response: `status == "completed"`, `turn is None`; both `winner == "draw"`, `score == {"mine": 8, "theirs": 8}`; outcome `{"winner": None, "score": {<alice>: 8, <bob>: 8}}`; one moment; outbox `["started", "answered" × 40, "completed"]`; Alice's `last == {"winner": "draw", "summary": "8 to 8", "score": {"mine": 8, "theirs": 8}, "at": …}`.
- `test_dots_retry_of_the_last_line_after_the_end_is_a_retry` (R-15): in the full game, send the 40th line with `"last-line-0001"`; resend → 200, the same `version`.
- `test_dots_an_ended_run_has_no_turn`: Alice 0, Bob 20, Alice 4, Bob 21 (Bob closed box 0), Alice ends → both `turn is None`, `winner is None`; Bob's `score == {"mine": 1, "theirs": 0}`; `boxes[0]` still Bob's.

**Done when** §7.5's rules-task row holds. Commit `feat(activities): Dots & Boxes`.

### 4.3 Drop Four (W2-06)

**Purpose.** Four in a line, the quick competitive one.

**Rules.**
- Board: `COLUMNS = 7`, `ROWS = 6`. A disc falls to the lowest free row of its column; row 0 is the bottom.
- Roles (Ruling 25): the starter moves first; moves alternate: `mover = order[len(moves) % 2]` until finished.
- A move: a column 0–6 with fewer than six discs.
- End (FR-4-2): after each move, look for four or more of the mover's discs in a line through the disc just dropped, checking across `(1, 0)`, down `(0, 1)`, ↗ `(1, 1)`, ↘ `(1, −1)` in that order; the first direction with a run of four or more wins, and the line is the **whole** run, ordered by column then row. At 42 discs with no line, a draw. The line is checked first, so a line made by the 42nd disc is a **win**.
- Outcome (Ruling 26): `{"winner": str(id) | None, "line": [[col, row], …] | None}`. Summary: winner, no score.

**Content and new content.** `new_content(match, viewer, earlier)` → `{"order": [str(viewer), str(partner_of(match, viewer))]}`; `earlier` unused.

**Validation and errors:**

| Input | Response |
|---|---|
| `at` 7–39 | 422 `answer_invalid` `{"at": "out_of_range"}` |
| a column with six discs | 422 `answer_invalid` `{"at": "full"}` |
| `at` 40+ | 422 `validation_failed` |
| the rest | as Tic-tac-toe's table |

**View** (`DropFourRunOut`):

| Field | Value |
|---|---|
| `columns` | seven lists, each bottom first: `side_of(owner, viewer)` per disc |
| `moves` | `turns.move_outs(moves, viewer)` (`at` is the column) |
| `turn` | `side_of(mover, viewer)` while OPEN; `None` once completed |
| `line` | `[DiscOut(column=c, row=r), …]` in the line's order, else `None` |
| `winner` | `None` while playing and on an ended run; `"draw"` at 42 discs with no line; else `side_of(winner, viewer)` |

Nothing is secret. `listed` is ignored. **Moment:** one, `MomentKind.DROP_FOUR`.

**Security.** `problem` bounds the board (`at > 6`, R-17) and the column height.

**Performance.** ≤ 42 answer rows per run, the list's worst case (§6). `winning_line` walks at most 4 directions × 6 cells per move; a replay is ≤ 42 drops. A full-board view is ≤ 5 KB.

**Public functions.**

```python
COLUMNS: Final = 7
ROWS: Final = 6
T = TypeVar("T")

def winning_line(columns: Sequence[Sequence[T]], column: int) -> list[tuple[int, int]] | None: ...
    # through the top disc of `column`; (column, row) pairs, sorted by column then row
def settle(columns: Sequence[Sequence[T]], column: int) -> tuple[list[tuple[int, int]] | None, bool]: ...
    # (line, finished): finished on a line or at 42 discs; the line is checked first

@dataclass(frozen=True, slots=True)
class FourState:
    columns: list[list[uuid.UUID]]
    line: list[tuple[int, int]] | None
    winner: uuid.UUID | None
    finished: bool
    mover: uuid.UUID | None

def replay(order: tuple[uuid.UUID, uuid.UUID], played: Sequence[int]) -> FourState: ...
# + the six dispatch functions, view → DropFourRunOut
```

**Tests** (`tests/activities/test_drop_four.py`; in pure tests the owners are `"A"` / `"B"` and "A0 B1" means A drops in column 0, then B in column 1):

Pure:
- `test_drop_four_lines_in_every_direction`: build the columns from each sequence and call `winning_line(columns, <last column>)`:
  - across, A0 B0 A1 B1 A2 B2 A3 → `[(0, 0), (1, 0), (2, 0), (3, 0)]`;
  - down, A2 B0 A2 B0 A2 B1 A2 → `[(2, 0), (2, 1), (2, 2), (2, 3)]`;
  - ↗, A0 B1 A1 B2 A3 B2 A2 B3 A6 B3 A3 → `[(0, 0), (1, 1), (2, 2), (3, 3)]`;
  - ↘, A6 B5 A5 B4 A3 B4 A4 B3 A0 B3 A3 → `[(3, 3), (4, 2), (5, 1), (6, 0)]`.

  No earlier drop in any of these sequences makes a line.
- `test_drop_four_full_board_without_four_is_a_draw`: the columns in the order `[0, 2, 1, 3, 4, 6, 5] * 6`, owners alternating from A (even rows read A A B B A A B, odd rows B B A A B B A) → `settle(columns, 5) == (None, True)`; `replay((a, b), [0, 2, 1, 3, 4, 6, 5] * 6)` → `finished`, `winner is None`, `line is None`, `mover is None`.
- `test_drop_four_full_board_with_four_through_the_last_disc_is_a_win` (Review Focus 2): that full board with row 5's columns 4 and 5 set to A (row 5 reads B B A A A A A) → `settle(columns, 4) == ([(2, 5), (3, 5), (4, 5), (5, 5), (6, 5)], True)`.

API:
- `test_drop_four_disc_falls_to_the_lowest_free_row`: Alice 3, Bob 3 → Alice's `columns[3] == ["me", "them"]`, Bob's `["them", "me"]`; every other column `[]`.
- `test_drop_four_refusals`: A0 B0 A0 B0 A0 B0 (no line) → Alice `m7` at 0 → 422 `{"at": "full"}`; Alice `m7` at 7 → 422 `{"at": "out_of_range"}`; Bob `m7` at 1 → 409 `not_your_part`; Alice `m8` at 1 → 422 `{"roundKey": "unknown"}`; Alice `m7` at 1 with `"reuse-id-0001"` → 201, then Alice `m7` at 2 with that id → 422 `client_command_id_reused`.
- `test_drop_four_four_across_wins`: A0 B0 A1 B1 A2 B2 A3 → Alice `winner == "me"`, `line == [{"column": 0, "row": 0}, {"column": 1, "row": 0}, {"column": 2, "row": 0}, {"column": 3, "row": 0}]`, `turn is None`; Bob `winner == "them"`; outcome `{"winner": <alice>, "line": [[0, 0], [1, 0], [2, 0], [3, 0]]}`; one moment; outbox `["started", "answered" × 7, "completed"]`; Alice's `last.winner == "me"`, `last.score is None`, `last.summary is None`.
- `test_drop_four_full_board_is_a_draw`: the 42 moves `[0, 2, 1, 3, 4, 6, 5] * 6`, alternating Alice / Bob → both `winner == "draw"`, `line is None`, `turn is None`; outcome `{"winner": None, "line": None}`; Alice's `last.winner == "draw"`.
- `test_drop_four_retry_of_the_winning_disc_after_the_end_is_a_retry` (R-15): A3 sent with `"win-disc-0001"` in the across win; resend → 200, the same `version`.
- `test_drop_four_an_ended_run_has_no_turn`: Alice 3, Alice ends → both `turn is None`, `winner is None`, `line is None`; Alice's `columns[3] == ["me"]`.

**Done when** §7.5's rules-task row holds. Commit `feat(activities): Drop Four`.

### 4.4 Petals (W2-08)

**Purpose.** A word game with a daisy: the setter picks one of three server words; the guesser finds it a letter at a time before seven petals fall.

**Rules.**
- Roles (Ruling 25): the starter is the **setter**, the other the **guesser**.
- Keys ([02 §5.4](02-architecture.md#54-round-keys)): the setter answers `word` (`word_pick`, `choice` 0–2) once; then the guesser answers `g1`, `g2`, … (`letter`, A–Z), next key `g{len(guesses) + 1}`. The key space allows `g26`; by the rules a game ends within 16 guesses.
- A letter reveals every place it appears. A letter not in the word is wrong.
- End: at `CONTENT.petals_wrong` (7) wrong letters, or when every **distinct** letter of the word is found (FR-P3). Each guess ends at most one way, so the two never happen together.
- Mover: the setter until the word is picked; then the guesser until finished; then `None`.
- Outcome (Ruling 26): `{"winner": str(guesser if found else setter), "found": bool, "wrong": int}`. No draw, no score. Summary: winner, no score.

**Content and new content** (AD-1, PD-1).
- `new_content(match, viewer, earlier, *, rand)` → `{"setter": str(viewer), "guesser": str(partner_of(match, viewer)), "offers": [{"word": w.word, "hint": w.hint}, …]}` with exactly `CONTENT.petals_offers` (3) offers.
- Drawing: `seen = {offer["word"] for content in earlier for offer in content.get("offers", [])}`; `pool = [w for w in PRIVATE.petals_words if w.word not in seen]`; if `len(pool) < CONTENT.petals_offers`, `pool = list(PRIVATE.petals_words)`. Then three times: `pool.pop(rand(len(pool)))`. The offers keep that draw order. `earlier` includes ended runs, so an ended word isn't offered again while unseen words remain.
- Drawn once at start and never re-rolled: a resumed start returns the same three.
- Each offer is stored **with its hint** (PD-1). After start, nothing reads `PRIVATE`; a word later removed from `private_content.json` can't break a view (R-22).

**`clean` order** (the stored-key branch comes before the role checks, [02 §5.5](02-architecture.md#55-errors)):

| # | Check | Fails with / returns |
|---|---|---|
| 1 | `viewer` is the setter or the guesser | 409 `not_your_part` |
| 2 | `answer` is a `WordPickAnswer` or a `LetterAnswer` | 422 `answer_invalid` `{"answer": "wrong_type"}` |
| 3 | `(viewer, round_key)` stored (a retried command) | returns what this body would store: `{"word": offers[answer.choice]["word"]}` or `{"letter": answer.letter}` |
| 4 | a `WordPickAnswer` from the guesser, or a `LetterAnswer` from the setter | 409 `not_your_part` |
| 5 | pick: `round_key != "word"` | 422 `answer_invalid` `{"roundKey": "unknown"}` |
| 6 | pick: returns `{"word": offers[answer.choice]["word"]}` | — |
| 7 | letter: no word picked yet (`(setter, "word")` not stored) | 425 `not_ready` |
| 8 | letter: `round_key != f"g{len(guesses) + 1}"` | 422 `answer_invalid` `{"roundKey": "unknown"}` |
| 9 | letter: already guessed | 422 `answer_invalid` `{"letter": "repeated"}` |
| 10 | letter: returns `{"letter": answer.letter}` | — |

A second `word_pick` with a new command id is refused by the service first (409 `already_answered`). `letter: "a"`, `"AB"`, `""` and `choice: 3` are 422 `validation_failed`.

**View** (`PetalsRunOut`), per viewer ([02 §10.3](02-architecture.md#103-secrecy)):

| Field | Setter | Guesser |
|---|---|---|
| `setter` | `"me"` | `"them"` |
| `offers` | the three `{word, hint}` while OPEN and before the pick; else `None` | always `None` |
| `word` | the picked word once picked (any status) | the picked word once COMPLETED (finished or ended); else `None`. Ended before a pick: `None` |
| `hint` | the picked offer's hint once picked; else `None` | the same |
| `pattern` | once picked: one entry per letter of the word, the letter where guessed, else `None`; before the pick `None` | the same |
| `guesses` | `[PetalsGuessOut(letter, hit=letter in word)]` in order | the same |
| `wrong` | the count of misses | the same |
| `turn` | `side_of(mover, viewer)` while OPEN; `None` once completed | the same |
| `winner` | `None` while playing and on an ended run; once finished, `side_of(guesser if found else setter, viewer)` | the same |

The hint is found in `content["offers"]` by matching the stored `{"word": …}` (`next((o["hint"] for o in offers if o["word"] == word), None)`), never by indexing a dict with the word. `listed` is ignored (a Petals run is small).

**Moment:** one, `MomentKind.PETALS`, on a finished game.

**Security.** The heart of this game is AD-3: the offers and the word. Every rule is in the view table above; the tests in §5.3 prove it on every channel. The offers sit in plaintext `run.content` (accepted, R-20; nothing serializes `content`). The setter's choice is an encrypted answer.

**Performance.** ≤ 17 answer rows per run (the pick and ≤ 16 guesses); a view is ≤ 2 KB.

**Public functions.**

```python
WORD_KEY: Final = "word"

def guess_key(n: int) -> str: ...  # f"g{n}"

@dataclass(frozen=True, slots=True)
class PetalsState:
    pattern: list[str | None]
    wrong: int
    found: bool
    finished: bool

def state_of(word: str, guessed: Sequence[str]) -> PetalsState: ...
def roles_of(run: ActivityRun) -> tuple[uuid.UUID, uuid.UUID]: ...       # (setter, guesser)
def picked_word(run: ActivityRun, answers: Answers) -> str | None: ...
def guesses_of(run: ActivityRun, answers: Answers) -> list[str]: ...     # g1, g2, … to the first gap
# + the six dispatch functions; new_content takes *, rand: Rand; view → PetalsRunOut
```

**Tests** (`tests/activities/test_petals.py`; Alice starts, so Alice sets):

Pure:
- `test_petals_state`: `state_of("PROXY", [])` → `pattern == [None] * 5`, `wrong == 0`, not `found`, not `finished`; `state_of("PROXY", ["O", "E"])` → `pattern == [None, None, "O", None, None]`, `wrong == 1`; `state_of("PROXY", ["P", "R", "O", "X", "Y"])` → `found`, `finished`, `wrong == 0`; `state_of("BUNK", ["A", "C", "D", "E", "F", "G", "H"])` → `wrong == 7`, `finished`, not `found`; `state_of("FACHCHA", ["A", "C", "H", "F"])` → `found` (four distinct letters), `pattern == list("FACHCHA")`.
- `test_petals_offers_prefer_words_the_duo_has_not_been_offered` (in-memory `Match`; `words = PRIVATE.petals_words`): `earlier = [{"offers": [{"word": w.word, "hint": w.hint} for w in words[3:30]]}, {"offers": [… for w in words[30:]]}]`; for `rand` in `(lambda n: 0, lambda n: n - 1)`: the offers' words as a set `== {w.word for w in words[:3]}`, each offer's hint is its word's hint, `setter == str(viewer)`, `guesser == str(other)`. With every word in `earlier` → three distinct words, each in the list.

API:
- `test_petals_offers_three_words_to_the_setter_only`: Alice's `offers` are three distinct `{word, hint}` pairs from `PRIVATE.petals_words`, `turn == "me"`, `word is None`, `pattern is None`; the same three on a second `GET` and after Bob's `POST …/activity-runs {kind: "petals"}` resumes the run (200); Bob's `offers`, `word`, `hint`, `pattern` all `None`, `turn == "them"`, `status == "waitingForPartner"`.
- `test_petals_word_never_reaches_the_guesser_before_the_end` (Review Focus 4): Alice `word` `word_pick(1)` → Alice `word == offers[1]["word"]`, `offers is None`, `hint == offers[1]["hint"]`; Bob's response text contains none of the three offers quoted (`'"' + w + '"'`); Bob's `hint == offers[1]["hint"]`, `pattern == [None] * len(word)`. Bob guesses `sorted(set(word))` → Bob's last view `word == offers[1]["word"]`, and its text still contains neither unpicked offer quoted.
- `test_petals_refusals`: before the pick, Bob `g1` `letter("A")` → 425 `not_ready`; Bob `word` `word_pick(0)` → 409 `not_your_part`; Alice `g1` `letter("A")` → 409 `not_your_part`; Alice `word_pick(3)` → 422 `validation_failed`. Alice picks. Then Bob `g1` `letter(L1)` with `"reuse-id-0001"` → 201; Bob `g1` `letter(L2)` with that id → 422 `client_command_id_reused`; Bob `g1` `letter(L2)`, new id → 409 `already_answered`; Bob `g2` `letter(L1)` → 422 `{"letter": "repeated"}`; Bob `g3` `letter(L2)` → 422 `{"roundKey": "unknown"}`; Alice `word` `word_pick(0)`, new id → 409 `already_answered`; Bob `g2` `letter("a")` → 422 `validation_failed`; Bob `g2` `{"type": "move", "at": 0}` → 422 `{"answer": "wrong_type"}`. (`L1`, `L2` are two letters not in the word, so the game stays open.)
- `test_petals_seven_wrong_letters_end_it_for_the_setter`: Bob guesses the first seven letters of A–Z not in the word → Bob `status == "completed"`, `winner == "them"`, `wrong == 7`, `word` shown, `turn is None`; Alice `winner == "me"`; outcome `{"winner": <alice>, "found": False, "wrong": 7}`; one moment; outbox `["started", "answered" × 8, "completed"]`; Bob `g8` → 409 `run_closed`.
- `test_petals_every_letter_found_wins_for_the_guesser`: Bob guesses `sorted(set(word))` → Bob `winner == "me"`, every guess `hit`, `pattern == list(word)`, `wrong == 0`; outcome `{"winner": <bob>, "found": True, "wrong": 0}`; Bob's `last == {"winner": "me", "summary": None, "score": None, "at": …}`.
- `test_petals_retry_of_the_last_letter_after_the_end_is_a_retry` (R-15): the winning letter sent with `"last-letter-0001"`; resend → 200, the same `version`.
- `test_petals_an_ended_run_shows_the_word_and_no_turn`: after the pick, Bob ends it → Bob `turn is None`, `winner is None`, `word == offers[1]["word"]`; the two unpicked offers absent from Bob's response text.
- `test_petals_ended_before_the_pick_shows_no_word`: Bob ends before the pick → Bob's `word`, `hint`, `pattern`, `offers` all `None`; Alice's `offers is None`, `word is None`.
- `test_petals_an_ended_runs_offers_are_not_offered_again` (AD-1): run 1's offers `O1` (from Alice's view); Bob ends it; Alice starts again → run 2's offers `O2` with `{o["word"] for o in O1}.isdisjoint({o["word"] for o in O2})`.
- `test_petals_words_reach_only_whom_they_should` (AD-3): §5.3.

**Done when** §7.5's rules-task row holds. Commit `feat(activities): Petals`.

### 4.5 Rough Sketch (W2-10)

**Purpose.** The shared one: one draws a campus thing in sixty seconds, the other watches it come together and has three guesses. Nobody wins.

**Rules.**
- Roles (Ruling 25): the starter is the **drawer**, the other the **guesser**. Roles swap when the other person starts the next game.
- Keys: the drawer answers `sketch` once (draw, then send: one answer holds every stroke, Ruling 24); then the guesser answers `g1`–`g3` (`word_guess`), next key `g{len(guesses) + 1}`, at most `CONTENT.sketch_guesses`.
- A guess is right when `matches(text, word)`: both folded (NFKD, combining marks dropped, casefolded, `a`–`z` only), then equal, or one is the other plus `s` or `es`, or one ends in `y` and the other is it without the `y` plus `ies` (FR-S3, [02 §10.2](02-architecture.md#102-validation)). An empty fold never matches. This `fold` is deliberately not `npat.fold` (NFD, keeps everything but marks).
- End: a right guess, or the third guess.
- Mover: the drawer until the drawing is sent; then the guesser until finished; then `None`.
- No clock on the server (AD-15): the 60 s is the app's. The server accepts a drawing whenever it arrives within the 14-day idle window.
- Outcome (Ruling 26): `{"guessed": bool, "tries": len(guesses)}`. **No `winner` key.** Summary: played only (§2.9).

**Content and new content** (AD-1). `new_content(match, viewer, earlier, *, rand)` → `{"drawer": str(viewer), "guesser": str(partner_of(match, viewer)), "word": w}`. `drawn = {key(c["word"]) for c in earlier if "word" in c}` with `key(s) = s.casefold().replace(" ", "")` (the uniqueness key of §2.4); `pool = [s for s in PRIVATE.sketch_words if key(s) not in drawn]`, or the whole list if empty; `w = pool[rand(len(pool))]`. Drawn once at start.

**The drawing's limits** (`SketchLimits.from_content(CONTENT)` = `SketchLimits(max_points=600, max_coordinate=1000, draw_ms=60_000, max_bytes=24_576)`). `check_strokes` checks, in this order, on field `strokes`, and returns the strokes as plain `list[list[list[int]]]`:

| # | Refusal | When |
|---|---|---|
| 1 | `too_many_points` | the total of points across all strokes is over `max_points` (601+) |
| 2 | `out_of_bounds` | any `x` or `y` outside `0…max_coordinate` |
| 3 | `time` | any `t < 0`; any `t` lower than the one before it, through the whole drawing in stroke order (equal is fine); any `t > draw_ms` |
| 4 | `too_large` | `len(json.dumps(strokes, separators=(",", ":")))` over `max_bytes` |

At the cap the compact JSON is at most 12,001 bytes (600 one-point strokes `[1000,1000,60000]`), so `too_large` is unreachable through the API and stays as AD-15's guard; it is tested pure.

**`clean` order:**

| # | Check | Fails with / returns |
|---|---|---|
| 1 | `viewer` is the drawer or the guesser | 409 `not_your_part` |
| 2 | `answer` is a `SketchAnswer` or a `WordGuessAnswer` | 422 `answer_invalid` `{"answer": "wrong_type"}` |
| 3 | `(viewer, round_key)` stored (a retried command) | returns what this body would store: `{"strokes": check_strokes(…)}` or `{"text": clean_text(…)}` (either may refuse as in its own rows below) |
| 4 | a `SketchAnswer` from the guesser, or a `WordGuessAnswer` from the drawer | 409 `not_your_part` |
| 5 | drawing: `round_key != "sketch"` | 422 `answer_invalid` `{"roundKey": "unknown"}` |
| 6 | drawing: `check_strokes([s.points for s in answer.strokes], LIMITS)` | 422 `answer_invalid` `{"strokes": <reason>}`; else returns `{"strokes": …}` |
| 7 | guess: no drawing yet (`(drawer, "sketch")` not stored) | 425 `not_ready` |
| 8 | guess: `round_key != f"g{len(guesses) + 1}"` | 422 `answer_invalid` `{"roundKey": "unknown"}` |
| 9 | guess: `clean_text(answer.text, minimum=1, maximum=40, field="text", lines=False)` (`common.py:101-110`) | 422 `answer_invalid` `{"text": "too_short"}` when empty after trimming (incl. only invisible characters); `{"text": "invalid"}` for a control character; else returns `{"text": cleaned}` |

Nothing is stored on any refusal. Schema refusals (a two-number point, `strokes: []`, 601 points in one stroke, 601 strokes, `text` over 40) are 422 `validation_failed`. A body over 1 MiB is 413 `payload_too_large` before any of this (`core/config.py:110`, `main.py:157`).

**View** (`SketchRunOut`):

| Field | Drawer | Guesser |
|---|---|---|
| `drawer` | `"me"` | `"them"` |
| `word` | always | once COMPLETED (finished or ended, even before a drawing); else `None` |
| `has_drawing` | `(drawer, "sketch") in answers` (presence only) | the same |
| `strokes` | the stored strokes as `[StrokeOut(points=…)]` once sent, **unless `listed`**; else `None` | the same |
| `guesses` | `[SketchGuessOut(text, right=matches(text, word))]` in order | the same |
| `turn` | `side_of(mover, viewer)` while OPEN; `None` once completed | the same |
| `guessed` | `None` until completed and on an ended run; else whether a guess was right | the same |

**Listed mode** (AD-5, §2.11). With `listed=True` the drawer's `sketch` row is the placeholder `{}`: the view emits `strokes: None` and `has_drawing` from the key's presence, and never reads the payload. `mover`, `finished`, `outcome` and `status_of`'s use read only the key's presence, so the placeholder is enough. Single-run paths (start, get, answer, end) are non-listed and carry the strokes once sent.

**Moment:** one, `MomentKind.ROUGH_SKETCH`, on a finished game; the summary shows "Played N times".

**Security.** The word follows AD-3 (§5.3). The timestamps are the phone's; the server checks only their shape (R-23, accepted). Strokes are never logged and never in an event.

**Performance.** The stored plaintext at the cap is 13,813 bytes (the service's `json.dumps` default separators, `service.py:73-78`); the single-run DTO's strokes are 18,601 bytes; the listed item is < 2 KB (tested). Listed mode skips the drawing's decrypt, `json.loads` and 600 `StrokeOut` models per run.

**Public functions.**

```python
SKETCH_KEY: Final = "sketch"

@dataclass(frozen=True, slots=True)
class SketchLimits:
    max_points: int
    max_coordinate: int
    draw_ms: int
    max_bytes: int

    @classmethod
    def from_content(cls, content: Content) -> SketchLimits: ...

LIMITS: Final = SketchLimits.from_content(CONTENT)

def check_strokes(
    strokes: Sequence[Sequence[Sequence[int]]], limits: SketchLimits
) -> list[list[list[int]]]: ...
def fold(text: str) -> str: ...
def matches(guess: str, word: str) -> bool: ...
def roles_of(run: ActivityRun) -> tuple[uuid.UUID, uuid.UUID]: ...   # (drawer, guesser)
def guesses_of(run: ActivityRun, answers: Answers) -> list[str]: ...
# + the six dispatch functions; new_content takes *, rand: Rand; view takes *, listed: bool
```

**Tests** (`tests/activities/test_sketch.py`; Alice starts, so Alice draws):

Pure:
- `test_sketch_limits_come_from_content`: `SketchLimits.from_content(CONTENT) == SketchLimits(600, 1000, 60000, 24576)`.
- `test_sketch_bytes_limit`: `check_strokes([[[1, 1, 1]] * 10], SketchLimits(600, 1000, 60000, 50))` raises `answer_invalid` `{"strokes": "too_large"}` (83 bytes compact).
- `test_sketch_checks_run_in_order`: a drawing of 601 points that also has `x = 1001` → `too_many_points`; one point `[1001, 5, -1]` → `out_of_bounds` (not `time`).
- `test_sketch_guess_matching`: true for `("samosas", "Samosa")`, `(" SAMOSA! ", "Samosa")`, `("water-bottle", "Water bottle")`, `("libraries", "Library")`, `("benches", "Bench")`, `("glass", "Glasses")`, `("Café", "Cafe")`; false for `("samos", "Samosa")`, `("chai", "Samosa")`, `("", "Samosa")`.
- `test_sketch_words_do_not_repeat_in_a_duo` (in-memory `Match`): `earlier = [{"word": w} for w in PRIVATE.sketch_words[1:]]` → `word == PRIVATE.sketch_words[0]` for `rand` in `(lambda n: 0, lambda n: n - 1)`; with every word in `earlier` → a word in the list.

API:
- `test_sketch_word_is_the_drawers_alone`: Alice `word in PRIVATE.sketch_words`, `turn == "me"`, `has_drawing is False`; the same word on a second `GET` and after Bob's start resumes the run; Bob `word is None`, `strokes is None`, `hasDrawing is False`, `turn == "them"`; Bob's response text, casefolded, has no `'"' + word.casefold() + '"'`.
- `test_sketch_strokes_reach_the_guesser_once_sent`: Alice sends `[[[0, 0, 0], [500, 500, 400]], [[10, 990, 900]]]` → Bob's `GET` `strokes == [{"points": [[0, 0, 0], [500, 500, 400]]}, {"points": [[10, 990, 900]]}]`, `hasDrawing is True`, `turn == "me"`; Alice's answer response carries the same strokes and `turn == "them"`.
- `test_sketch_strokes_stay_out_of_the_run_list` (Ruling 32): before sending, Bob's item in `GET /v1/duos/{id}/activity-runs` has `hasDrawing False`, `strokes None`; after sending, both members' items have `strokes is None`, `hasDrawing is True`; `GET …/activity-runs/{run}` and Alice's answer response carry the strokes.
- `test_sketch_listed_view_of_a_full_drawing_is_under_2_kb` (AD-5): Alice sends 600 one-point strokes `[[1000, 1000, 60000]]` → 201; Bob's list item `len(json.dumps(item, separators=(",", ":"))) < 2048`, `strokes is None`; Bob's `GET` of the run carries 600 strokes.
- `test_sketch_list_never_decrypts_the_drawing` (AD-5, FR-F6): after Alice sends a drawing, monkeypatch `service._decrypt` with a wrapper that records each `row.round_key` and calls the real one; Bob's `GET …/activity-runs` records no `"sketch"`; Bob's `GET …/activity-runs/{run}` records `"sketch"` once.
- `test_sketch_strokes_stay_out_of_every_event` (AD-5): with both sockets ready, Alice sends a drawing, Bob guesses three wrong words; after `deliver(auth)`, every `activity:*` event either has no `run` key (`answered`) or has `run.strokes is None` and `run.hasDrawing is True` (`completed`, for both members).
- `test_sketch_refuses_a_drawing_over_the_limits` (Review Focus 5, parametrized; each case asserts zero `ActivityAnswer` rows for the run afterwards):
  - two strokes of 300 and 301 points (`[[i % 1000, 5, i] …]`) → 422 `{"strokes": "too_many_points"}`;
  - `[[1001, 5, 0]]` → `{"strokes": "out_of_bounds"}`; `[[-1, 5, 0]]` → `out_of_bounds`; `[[5, 1001, 0]]` → `out_of_bounds`;
  - `[[0, 0, 500], [1, 1, 400]]` → `{"strokes": "time"}`; two strokes `[[0, 0, 900]]` then `[[1, 1, 800]]` → `time`; `[[0, 0, 60001]]` → `time`; `[[0, 0, -1]]` → `time`;
  - schema: a point `[0, 0]`, `strokes: []`, one stroke of 601 points → 422 `validation_failed`.
- `test_sketch_right_guess_ends_it`: Bob `g1` `word_guess("zzz")`, `g2` the word → Bob `guessed is True`, `guesses == [{"text": "zzz", "right": False}, {"text": <word>, "right": True}]`, `turn is None`, `word` shown; outcome `{"guessed": True, "tries": 2}`; one moment; outbox `["started", "answered" × 3, "completed"]`; Alice's `games["rough_sketch"] == {"played": 1, "last": {"winner": None, "summary": None, "score": None, "at": …}}`.
- `test_sketch_three_misses_end_it`: Bob guesses `"zzz"`, `"qqq"`, `"xxx"` → `guessed is False`, Bob sees `word`, `turn is None`; outcome `{"guessed": False, "tries": 3}`; Bob `g4` → 409 `run_closed`.
- `test_sketch_refusals`: Bob `sketch` → 409 `not_your_part`; Alice `g1` `word_guess("x")` → 409 `not_your_part`; Bob `g1` before the drawing → 425 `not_ready`; Alice sends a drawing with `"reuse-id-0001"` → 201, then other strokes with that id → 422 `client_command_id_reused`; Alice `sketch` again, new id → 409 `already_answered`; Bob `g2` first → 422 `{"roundKey": "unknown"}`; Bob `g1` `"   "` → 422 `{"text": "too_short"}`; Bob `g1` `"a\u0007b"` → 422 `{"text": "invalid"}`; Bob `g1` `{"type": "letter", "letter": "A"}` → 422 `{"answer": "wrong_type"}`.
- `test_sketch_retry_of_the_last_guess_after_the_end_is_a_retry` (R-15): the third guess sent with `"last-guess-0001"`; resend → 200, the same `version`.
- `test_sketch_an_ended_run_shows_the_word_and_no_turn`: Bob ends the run before the drawing → Bob `turn is None`, `guessed is None`, `word` shown, `hasDrawing is False`.
- `test_sketch_an_ended_runs_word_is_not_drawn_again` (AD-1): run 1's word `W1` (Alice's view); Bob ends it; Alice starts again → run 2's word `!= W1`.
- `test_sketch_word_reaches_only_whom_it_should` (AD-3): §5.3.

**Done when** §7.5's rules-task row holds. Commit `feat(activities): Rough Sketch`.

---

## 5. Security

### 5.1 Authorization

- **Members only.** Every call goes through `member_duo` (`duos/service.py:53-69`): 404 `duo_not_found` for a non-member, 410 `duo_ended` once the Duo ended. `_locked_run` (`service.py:172-180`) requires the run to belong to that Duo, else 404 `run_not_found`. Nothing in Wave 2 adds a path around them.
- **Turn and role ownership** is checked in each game's `clean`, under the run's row lock (`SELECT … FOR UPDATE`), so two members and two devices are serialized ([02 §10.1](02-architecture.md#101-authorization)):
  - board games: `viewer in order_of(run)`, then `mover == viewer` (§3.3);
  - Petals: `word_pick` only by `content["setter"]`, `letter` only by `content["guesser"]` (§4.4);
  - Rough Sketch: `sketch` only by `content["drawer"]`, `word_guess` only by `content["guesser"]` (§4.5).
- **Nothing acts for the other person.** A move is stored under the caller's id only. The server stamps `madeAt`. The app never sends a move, letter or guess for the partner.
- **End game** is open to either member at any time (Wave 1, `service.py:639-654`); no Wave 2 change.

### 5.2 Input validation

| Input | Bound | Where | Refusal |
|---|---|---|---|
| Request body | ≤ 1,048,576 bytes | `BodySizeLimitMiddleware` (`main.py:157`, `core/config.py:110`) | 413 `payload_too_large` |
| `clientCommandId` | `^[A-Za-z0-9_-]{8,64}$` | schema (`schemas.py:24`) | 422 `validation_failed` |
| `roundKey` | `^[a-z0-9-]{1,40}$` | schema (`:25`) | 422 `validation_failed` |
| Unknown field anywhere | forbidden | `ApiModel` `extra="forbid"` | 422 `validation_failed` |
| `move.at` | 0–39 (schema); 0–8 / 0–39 / 0–6 by board | schema; each game's `problem` | `validation_failed`; `answer_invalid {"at": "out_of_range"}` |
| `word_pick.choice` | 0–2 | schema | `validation_failed` |
| `letter.letter` | `^[A-Z]$` | schema | `validation_failed` |
| `sketch.strokes` | 1–600 strokes, each 1–600 points, each point exactly 3 integers | schema (`SKETCH_SHAPE_MAX`, PD-2) | `validation_failed` |
| Drawing | ≤ 600 points total; `x`, `y` in 0–1000; `t` ≥ 0, non-decreasing, ≤ 60,000; compact JSON ≤ 24,576 bytes (**the 24 KB guard**, AD-15) | `sketch.check_strokes` (**the 600-point cap**) | `answer_invalid {"strokes": …}` in that order |
| `word_guess.text` | ≤ 40 (schema); 1–40 after NFC, invisible-strip and trim; one line, no control characters | schema; `clean_text` | `validation_failed`; `answer_invalid {"text": "too_short" \| "invalid"}` |

The schema allows a `SketchAnswer` of up to 600 × 600 points; the body cap limits what pydantic parses to roughly 58,000 points (≈ 18 bytes each) before `check_strokes` refuses anything over 600 (R-24, accepted).

### 5.3 Secrecy (AD-3) and its tests

**The rules.** [02 §10.3](02-architecture.md#103-secrecy)'s table is the contract: the Petals offers reach only the setter, only while OPEN and before the pick; the picked word reaches the guesser only once COMPLETED; the unpicked offers never reach the guesser; the Rough Sketch word reaches the guesser only once COMPLETED; strokes ride only in single-run responses.

**How it holds in code.**
- `views.view` is the only DTO builder. `run.content` is never serialized directly; no endpoint returns it.
- Outbox payloads are ids only (`_changed`, `service.py:157-169`). `activity:answered` / `activity:ready` carry ids; the other events carry each member's own listed view (§2.11).
- The `games` summary reads only `winner` / `score`. No new outcome stores a word (Petals: `winner`, `found`, `wrong`; Rough Sketch: `guessed`, `tries`). Moments store `kind` and `source_key = "run:<id>"` only.
- The list guard logs the exception **type** only (`service.py:136-143`).
- No rule or view raises with a word, answer or user text in its message; never index a dict by a word (a `KeyError`'s message is its key). Outside `APP_ENV=local` a 500 is logged as the exception's type and frames only (`core/middleware.py:83`; `core/logging.py` `render_exceptions`, `:328`), which closes OOS-1, but a message still reaches a local log and a test's failure text, so the rule stands.
- SQL parameters (which would include `run.content`) are not logged: SQLAlchemy's echo is off, and `database_echo` is refused outside `APP_ENV` `local` and `test` (`core/config.py:399-414`, `LOG_RELAXED_ENVIRONMENTS` at `:60`); every other environment hides parameters in error text (`db/database.py:32-37`). A database fault is logged by its SQLSTATE and frames (`core/errors.py:346-354`).

**The tests** (W2-08 `test_petals_words_reach_only_whom_they_should`, W2-10 `test_sketch_word_reaches_only_whom_it_should`) mirror `tests/activities/test_sealed.py:37-159` (the `Seen` collector, `open_harness(db_engine, log_level="DEBUG")`, `capsys`, `subscribed`, a `ready` socket for Bob) and `tests/activities/test_activities.py:502-522` (the outbox scan). Shape:

1. **Distinctive words.** `monkeypatch.setattr(petals, "PRIVATE", PrivateContent(petals_words=(PetalsWord("QUOKKAJAM", "campus slang"), PetalsWord("ZEPHYRWICK", "everyday word"), PetalsWord("JUXTAFLOP", "campus slang")), sketch_words=PRIVATE.sketch_words))` (exactly three words, so all three are offered), and `monkeypatch.setattr(sketch, "PRIVATE", PrivateContent(petals_words=PRIVATE.petals_words, sketch_words=("Quokka jamboree",)))`. Real words like "chai" or "proxy" can appear legitimately in logs or text; these can't, so any find is a leak.
2. **Before the secret may be seen** (Petals: before the pick and after it; Rough Sketch: before and after the drawing), collect everything Bob's app receives: Bob's start (resume) response, `GET` of the run, `GET …/activity-runs`, every refused call (Petals: `word_pick` 409, `g1` before the pick 425; Rough Sketch: `sketch` 409, `g1` before the drawing 425), `GET /v1/duos/{id}`, `GET /v1/matches`, every socket event (`activity:started` carries Bob's view), and the run `GET` after each `activity:answered` (what the app does). Assert none of that test's sentinel words (the three offers; the sketch word) appears, casefolded.
3. **After completion** (Bob finds the word, or Bob guesses three times): the picked word / the sketch word may appear for Bob; the two unpicked Petals offers must still appear **nowhere** in anything Bob received, from the first call to the last, including `activity:completed`.
4. **Outbox:** `str(payloads).casefold()` of every `activity.changed` row contains none of the words and no `"strokes"` key.
5. **Logs:** the captured DEBUG output (stdout and stderr) contains none of the words at any point, nor a sentinel guess text Bob sends (`"velvet otter"`).

Also asserted in the per-game tests (§4.4, §4.5): the quoted-word checks on responses, and the ended-run views.

### 5.4 Private content

`private_content.json` is the server-only list of Petals and Rough Sketch words (spec "Resolved after the builder check"). Format, loader and validation are in §2.4. Its security properties:
- It never reaches the app: no file under `frontend/src` names it (tested), and the public package has no `words` key (tested).
- It is read only at start; a run's own content carries what it needs after that (PD-1).
- `load_private`'s errors name a list and an index, never a word, so a bad file never prints a word into boot or CI logs.
- Changing a word only affects future runs; stored runs keep theirs.

### 5.5 Rate limits

No new limit. Moves, picks, letters, drawings and guesses go through `POST …/answers` (`ANSWER_LIMIT`, 120 per 60 s per student, `service.py:57`, applied at `router.py:118`); starts through `START_LIMIT` (60 per 60 s, `:56`, `router.py:80`); End game through `ANSWER_LIMIT` (`router.py:211`). Over a limit: 429 `rate_limited` with `retryAfter`. The heaviest game is 40 moves in total across both students, so a game can't trip the limit; the app's two retries per action stay inside it. The socket's 60 frames per 10 s (`realtime/protocol.py:47-48`) isn't used by moves. Tests run with the limiter's clock frozen (`tests/conftest.py:150-163`) and a new pair per test.

### 5.6 What is never logged

**The log and error policy is binding for every line of Wave 2's backend code and tests.** It is `docs/04-operations/SECURITY.md`, "Logging and error reporting", enforced in `app/core/logging.py`'s processor chain rather than at each call. Read it before W2-01. What it means for Wave 2:

- **Never logged, whatever the key:**
  - any Petals offer, picked word, hint-with-word pairing, or Rough Sketch word;
  - any answer payload: a move's cell, a letter, a guess's text, a drawing's strokes;
  - an exception message built from any of the above (§5.3);
  - `run.content` or `run.outcome` as a whole.

  The policy can't save you here. It masks keys by name, and `word`, `letter`, `strokes`, `offers`, `hint` and `pattern` are not on its lists, so `log.info("x", word=w)` would print the word. Simply never pass them.
- **What may be logged:** ids (`run_id`, `duo_id`), `kind`, `status`, counts, a stable error code (`error_code`), the exception type (`error_type`, or pass the exception as `error=exc`). `activity_run_view_failed` (`service.py:138-143`: `run_id`, `kind`, `error_type`) and `activity_answer_unreadable` (`:88`: `run_id`) are the models.
- **Keys the policy masks** become `[REDACTED]`, so a log call that passes one says nothing and is refused by a test:
  - in every environment, a key containing a secret part (`token`, `secret`, `password`, `otp` as a whole word, …), or exactly `code`, `pin`, `sign_in_code` and the other `SECRET_KEYS`;
  - outside `APP_ENV=local`, a key whose last word is personal, among them `answer`, `answers`, `text`, `guess`, `guesses`, `choice`, `choices`, `content`, `payload`, `data`, `key`, `keys`, `message`, `body`, `note`, `prompt`, `query`, `url`; or exactly `name`, `to`, `ip` and the other `PERSONAL_KEYS`.

  The lists are `SECRET_KEY_PARTS`, `SECRET_KEYS`, `PERSONAL_WORDS` and `PERSONAL_KEYS` in `core/logging.py` (`:76-108`), quoted in SECURITY.md; `tests/security/test_policy_docs.py::test_the_documented_lists_are_the_codes` keeps the two the same. Words split on case and `_ - . space`, so `roundKey` and `round_key` both end in `key` and are masked. **Never log `answer=`, `text=`, `guess=`, `code=`, `choice=`, `round_key=`.** A round key is never needed in a log line; if a reviewer insists, `round=` survives.
- **The scan test.** `tests/security/test_policy_docs.py::test_no_log_call_passes_a_value_the_policy_throws_away` walks every `log.<level>(…)` / `logger.<level>(…)` call under `backend/app/` and fails on any keyword the strict policy masks. It runs in the full suite, so a Wave 2 log call with a masked key turns CI red. The rules modules never log at all (05 §5.1's `git grep`).
- **Exceptions** are logged as `error_type` plus a traceback of frames and exception types: no message, no source line, no locals, everywhere except `APP_ENV=local`. Use `log.exception("…", run_id=…)` or `error=exc`, never `str(exc)` and never an f-string event name.
- **A 422 never echoes what was sent** (§2.5; `core/errors.py:270-288`). Wave 2's secrecy tests (§5.3) still pass with it: they look for the sentinel words in everything Bob receives, and a refused body now carries even less. An `answer_invalid` 422 is an `AppError`, whose `fields` pass through as written, so its values are always fixed codes (`"taken"`, `"out_of_range"`, `"too_short"`), never anything the student sent.
- **`APP_ENV` allowlist.** Only `local` and `test` may run with `LOG_LEVEL=DEBUG`, `EMAIL_TRANSPORT=outbox` or `DATABASE_ECHO=true` (`core/config.py:59-60`, `:399-414`); every other name, `development` and a misspelling included, refuses to start. Lane test environments need nothing set: `tests/conftest.py` deletes `APP_ENV` from the environment and `make_settings` pins `app_env="test"`, so `open_harness(db_engine, log_level="DEBUG")` works in every lane. Never export `APP_ENV` in a lane shell, and never pass `app_env=` to `open_harness` together with `log_level="DEBUG"`. Under `test`, personal keys are masked and exceptions use the strict form, exactly as on a server, so a secrecy test sees what production would log.

---

## 6. Performance and scalability

| Item | Fact at the baseline, or the Wave 2 design | Budget | Checked by |
|---|---|---|---|
| The run list | The app loads `limit=100` on open and every reconnect (`AppProvider.tsx:1116`, `PAGE_MAX` `service.py:63`). `list_runs` runs 3 SELECTs after `member_duo` (the runs, `_answers`, `_moments`), whatever the number of runs: no N+1 (`service.py:129-130`). | 3 SELECTs after `member_duo`, constant in N | code review |
| Decrypts per list call | One AES-GCM decrypt and `json.loads` per answer row (precomputed `AESGCM` keys, `core/crypto.py:57-58`). Rows per run: Tic-tac-toe ≤ 9, Dots & Boxes ≤ 40, Drop Four ≤ 42, Petals ≤ 17, Rough Sketch ≤ 4 of which the drawing is **not** decrypted in listed mode (≤ 3). Worst case: 100 finished Drop Four runs = 4,200 decrypts. | ≤ 4,200 decrypts per list call | arithmetic |
| List latency | 100 finished Drop Four runs (4,200 rows). | ≤ 500 ms server time on the dev machine (a target: no baseline has been measured, UNKNOWN until W2-12 measures it; 07 U-5) | W2-12 (§7.5) |
| Replays per view | Two per run (`status_of` → `mover`, then the view); ≤ 42 integer moves; Drop Four's line check walks ≤ 4 directions × 6 cells. | — (pure, microseconds) | — |
| Payload sizes | Tic-tac-toe ≤ 1.5 KB; Dots & Boxes and Drop Four ≤ 5 KB at a full board; Petals ≤ 2 KB; Rough Sketch single run ≤ 20 KB (strokes 18,601 bytes at the cap); Rough Sketch listed < 2 KB. | as stated | `test_sketch_listed_view_of_a_full_drawing_is_under_2_kb`; the rest by construction |
| Stored drawing | Plaintext ≤ 13,813 bytes before encryption at the cap; compact JSON ≤ 12,001 bytes (the 24,576-byte guard is unreachable). A listed call still reads the encrypted bytes from Postgres (≈ 1.4 MB for 100 drawings at the cap) but never decrypts or parses them. | — | arithmetic |
| Request size | ≤ 1 MiB (413 above). | — | middleware |
| Per move, realtime | One `activity:answered` (ids) to each member, then one `GET` of the run from each app; on completion one `activity:completed` (listed view) each. A 40-move Dots & Boxes game is 80 small events and 80 GETs. No new frame. | — | — |
| Per event | `view_for` per member: `db.get(Match)` + `_answers` + `_moments`. | 3 queries per member per event | code review |
| Start | `member_duo`, `_open_run`, `allowances.spend`, `_earlier_of_kind` (one query; the five branches sit above the shared `earlier` query), insert, re-read, `views` (2). | one `earlier` query per Wave 2 start | code review |

**Scalability.** All state is per Duo and per run; one open run per Duo and kind (`uq_activity_runs_open_kind`); no global locks; the only lock is the run's row lock, held for one answer. `_earlier_of_kind` reads one Duo's runs of one kind through the `(match_id, …)` index prefix (`models/activities.py:51`). The 14-day sweep (`end_idle`, `IDLE_BATCH` 200, `SKIP LOCKED`) is unchanged.

---

## 7. Running and verifying

### 7.1 Before anything

- Read `docs/04-operations/SECURITY.md`, "Logging and error reporting": it binds every Wave 2 log call (§5.6).
- Leave `APP_ENV` unset in your shell. The suite removes it and pins `test` itself; the `alembic` commands (§7.3) read `APP_ENV=local` from `backend/.env`, which may use the outbox. Any other value refuses to start with this machine's `.env` (§5.6).
- Docker Desktop running, `docker info` answers, `docker compose up -d` in `backend/` (00 §7).
- `git merge-base --is-ancestor f68d92d HEAD` exits 0.
- Never run two pytest sessions against one database (00 §5, R-40). The full suite takes 15–30 minutes and prints nothing until the end with `-q`; never interrupt it (00 §7).

### 7.2 The lane's database and Redis

The coordinator creates each lane's database once, from the main checkout's `backend/`:

```bash
docker compose exec -T postgres createdb -U campus_crush campus_crush_test_ttt
# … campus_crush_test_dots, campus_crush_test_four, campus_crush_test_petals, campus_crush_test_sketch
```

| Lane | Worktree | `TEST_DATABASE_URL` database | `TEST_REDIS_URL` |
|---|---|---|---|
| Tic-tac-toe | `C:/Users/abhay/Desktop/AI/cc-w2-ttt` | `campus_crush_test_ttt` | `redis://localhost:6379/6` |
| Dots & Boxes | `…/cc-w2-dots` | `campus_crush_test_dots` | `redis://localhost:6379/7` |
| Drop Four | `…/cc-w2-four` | `campus_crush_test_four` | `redis://localhost:6379/8` |
| Petals | `…/cc-w2-petals` | `campus_crush_test_petals` | `redis://localhost:6379/9` |
| Rough Sketch | `…/cc-w2-sketch` | `campus_crush_test_sketch` | `redis://localhost:6379/10` |

The full URL is `postgresql+asyncpg://campus_crush:campus_crush_local_only@localhost:5432/<database>`. `tests/conftest.py:32-36` reads both variables; the session fixture rebuilds that database from migrations (`:166-175`) and each harness flushes that Redis index. Indexes 11–15 are left alone (15 pytest's default, 14 e2e, 13 the QA rig, 12 a Wave 1 sweep). The main checkout (W2-01, W2-12, merges) uses the defaults: `campus_crush_test`, Redis 15.

### 7.3 Commands

A worktree has no `.venv`: lanes run the main checkout's interpreter, which imports the worktree's own `app/` (`tool.uv.package = false`, `pyproject.toml:38-39`). Never `uv run` in a lane.

**A lane (Git Bash), from the lane's `backend/`:**

```bash
export TEST_DATABASE_URL=postgresql+asyncpg://campus_crush:campus_crush_local_only@localhost:5432/campus_crush_test_ttt
export TEST_REDIS_URL=redis://localhost:6379/6
PY="C:/Users/abhay/Desktop/AI/Campus Crush/backend/.venv/Scripts/python.exe"
"$PY" -m pytest tests/activities/test_ttt.py -q   # the game's own file
"$PY" -m pytest tests/activities -q               # the lane's slice (shared dispatch included)
"$PY" -m pytest tests/security/test_policy_docs.py -q   # the log-call scan (§5.6): pure, no database, under a second
"$PY" -m mypy app tests scripts migrations
"$PY" -m ruff check .
"$PY" -m ruff format --check .
```

The same in PowerShell:

```powershell
$env:TEST_DATABASE_URL = "postgresql+asyncpg://campus_crush:campus_crush_local_only@localhost:5432/campus_crush_test_ttt"
$env:TEST_REDIS_URL = "redis://localhost:6379/6"
$py = "C:\Users\abhay\Desktop\AI\Campus Crush\backend\.venv\Scripts\python.exe"
& $py -m pytest tests/activities/test_ttt.py -q
```

**The main checkout (W2-01, W2-12), from `backend/`:**

```bash
.venv/Scripts/python.exe -m pytest tests/activities tests/rooms tests/realtime tests/db/test_migrations.py -q   # Gate 1 slice
.venv/Scripts/python.exe -m pytest -q                                   # the full suite (Gate 1, each Gate 2b, Gate 3; C-5; background, never interrupted)
.venv/Scripts/python.exe -m mypy app tests scripts migrations
.venv/Scripts/python.exe -m ruff check .
.venv/Scripts/python.exe -m ruff format --check .
.venv/Scripts/python.exe scripts/export_openapi.py && git diff --exit-code -- openapi/openapi.json
```

**Migrations up, down, up** (Gate 1). The `alembic` CLI reads `DATABASE_URL` from `backend/.env`, which is the development database `campus_crush`. Point it at the test database instead; never the development one:

```bash
export DATABASE_URL=postgresql+asyncpg://campus_crush:campus_crush_local_only@localhost:5432/campus_crush_test
.venv/Scripts/python.exe -m alembic upgrade head
.venv/Scripts/python.exe -m alembic downgrade -1   # 0036 → 0035
.venv/Scripts/python.exe -m alembic upgrade head   # → 0036
unset DATABASE_URL
```

(An environment variable overrides `.env` in the settings loader; the rest of `.env` still applies.)

Run it when no pytest session is using that database. (`tests/db/test_migrations.py` also runs head → base → head every session.)

**OpenAPI and app types** (W2-01 only): `scripts/export_openapi.py` from `backend/`, then `npm run api:types` from `frontend/`.

### 7.4 CI

`.github/workflows/ci.yml`, job `backend` (`:33-118`), on every push and pull request, with `TEST_DATABASE_URL` `…/campus_crush_test` and `TEST_REDIS_URL` `/15` (`:63-66`):

| Step | Line | Command |
|---|---|---|
| Lint | `:107-108` | `uv run ruff check .` |
| Format | `:109-110` | `uv run ruff format --check .` |
| Type check | `:111-112` | `uv run mypy app tests scripts migrations` (strict, pydantic plugin, `pyproject.toml:60-74`) |
| Tests | `:113-114` | `uv run pytest -q` |
| OpenAPI contract | `:115-118` | `export_openapi.py`, then `git diff --exit-code -- openapi/openapi.json` |

The `frontend` job's "API types match the OpenAPI contract" (`:169-172`) depends on W2-01's regeneration too. Wave 2 keeps every step green and changes none (`00-ground-rules.md` §2.3).

### 7.5 Done, per task

| Task | Done when (each with command output in the task report) |
|---|---|
| **W2-01 (backend part)** | §2.14's tests written first and seen failing for the right reason. The Gate 1 slice green on `campus_crush_test`, except `test_each_activitys_room_is_the_apps` until the app commit (§2.15). mypy, ruff check, ruff format clean. Migrations up/down/up on the test database. `cmp` of the two content files silent. `openapi.json` regenerated and committed. After the app commit: the Gate 1 slice all green, then the full suite green (C-5), `git diff --exit-code` clean on `openapi.json` and `schema.gen.ts`. |
| **W2-02 Tic-tac-toe rules** | Every test of §4.1 written first and seen failing with `NotImplementedError`, then passing. The lane's `pytest tests/activities -q` green on `campus_crush_test_ttt` / Redis 6, and `tests/security/test_policy_docs.py` green (§5.6). mypy, ruff check, ruff format clean. `git diff duo-wave2 --stat` shows only `app/modules/activities/rules/ttt.py` and `tests/activities/test_ttt.py`. Committed `feat(activities): Tic-tac-toe`. |
| **W2-04 Dots & Boxes rules** | The same, for §4.2, `dots.py` / `test_dots.py`, `campus_crush_test_dots` / Redis 7. `feat(activities): Dots & Boxes`. |
| **W2-06 Drop Four rules** | The same, for §4.3, `drop_four.py` / `test_drop_four.py`, `campus_crush_test_four` / Redis 8. `feat(activities): Drop Four`. |
| **W2-08 Petals rules** | The same, for §4.4, `petals.py` / `test_petals.py`, `campus_crush_test_petals` / Redis 9; the secrecy scan (§5.3) passes. `feat(activities): Petals`. |
| **W2-10 Rough Sketch rules** | The same, for §4.5, `sketch.py` / `test_sketch.py`, `campus_crush_test_sketch` / Redis 10; the listed size test and the secrecy scan pass. `feat(activities): Rough Sketch`. |
| **W2-12 (backend part)** | After each lane merge (Gate 2b): `pytest tests/activities -q` in the main checkout, then the full suite (C-5), finished before the next merge. At the end: the full suite green (run in the background, never interrupted), mypy and ruff clean, the OpenAPI export diff clean. The list measured: 100 completed `drop_four` runs (the 42-move draw, answers inserted with `service._encrypt`) in one Duo, `GET …/activity-runs?limit=100` timed five times; report the p50 and the max against §6's 500 ms budget. |

---

## 8. Where this guide corrects the old plan

Each correction comes from an AD, a PD, 02, or the code at the baseline.

| Old plan | Now | Why |
|---|---|---|
| Petals `new_content` stores three word strings; "hints are looked up in `PRIVATE` by word, never stored" | Offers stored as `{"word", "hint"}`; views never read `PRIVATE` | PD-1, R-22 |
| Petals pure test `earlier = [{"offers": <words>}]` as strings | `earlier` holds `{"word", "hint"}` offers, split across two runs | PD-1 |
| `_new_content`'s `earlier` "ordered oldest first" with the shared filter | A separate `_earlier_of_kind`, ended runs included; the shared query unchanged | AD-1, PD-5, R-21 |
| "`at: 40` → 422", "`letter: "a"` → 422", schema cases unnamed | 422 `validation_failed` | R-18 |
| Petals `clean`: role check before the stored key | Stored key before the role checks | [02 §5.5](02-architecture.md#55-errors) |
| `listed` flag "added" by Task 1 | The existing `views(..., listed=True)` flag; `view_for` returns `None` and the publisher skips that member | AD-2 (EXISTING), PD-3 |
| `_answers` decrypts every drawing for the list | `unread` placeholder: no decrypt in listed mode | AD-5 |
| `activity:completed` carries the single-run view (≈ 19 KB of strokes) | Every non-`answered` event carries the listed view | AD-5, PD-3 |
| `test_an_unknown_kind_is_refused_by_the_check` (new) | Not written; `test_the_database_refuses_a_kind_it_does_not_know` covers all three CHECKs | the code (`test_kinds.py:83`) |
| `test_games_summary` "as `test_a_game_without_a_result_has_a_date_only` does" | Direct inserts (that test starts through the API) | the code (`test_games_summary.py:74-88`) |
| Secrecy tests read response text only | Every channel: responses, refused calls, list, Duo, events, the run fetched after an event, outbox, DEBUG logs; sentinel words | AD-3, R-19 |
| No retry-after-the-end test | One per game | R-15 |
| No ended-run X swap / ended-word repeat tests | `test_ttt_an_ended_game_still_swaps_x`, `test_petals_an_ended_runs_offers_are_not_offered_again`, `test_sketch_an_ended_runs_word_is_not_drawn_again` | AD-1 |
| `load_private` error "names the bad entry" | Names the list and index, never the word | 02 §10.3 policy |
| Branch `duo-last-page`; `uv run` in the main checkout | `duo-wave2`; `.venv/Scripts/python.exe -m …` | AD-16, 00 §7 |
| `test_run_list.py` untouched | `_broken` forwards keyword arguments | `rules.view` gains `listed` |
