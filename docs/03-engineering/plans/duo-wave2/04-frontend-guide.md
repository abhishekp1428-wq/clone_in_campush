# 04 — Frontend guide

How to build the app side of Wave 2: where every file goes, what W2-01 changes in the shared machinery, the design system as it is built, and each of the five screens state by state. With [02-architecture.md](02-architecture.md) it is everything a screen needs.

Read [00-ground-rules.md](00-ground-rules.md), [01-blueprint.md](01-blueprint.md) and [02-architecture.md](02-architecture.md) first. Open questions and their defaults are in [07-risks-and-open-questions.md](07-risks-and-open-questions.md). The test checklist SC1–SC15 is defined in `05-testing-and-qa.md`; this guide gives each screen's values for it.

**Conventions.**
- Paths are under `frontend/src/` unless written in full, as in 02. Every `path:line` is at the baseline `f68d92d`.
- "Prototype" is [`docs/02-product-and-design/specs/2026-11-20-duo-last-page-prototype.html`](../../../02-product-and-design/specs/2026-11-20-duo-last-page-prototype.html); "spec" is [`docs/02-product-and-design/specs/2026-11-20-duo-last-page-design.md`](../../../02-product-and-design/specs/2026-11-20-duo-last-page-design.md); "the old plan" is [`docs/03-engineering/plans/2026-11-21-duo-last-page-wave2.md`](../2026-11-21-duo-last-page-wave2.md).
- "Kavya" stands for `partner.name` in every example. Screens always use the real name.
- ` ` is a no-break space. Where a test compares a stub line, it computes the day with `formatShortDate` (AD-11).
- **FD-n** marks a decision this guide makes where the spec, the prototype, the ADs and the old plan are silent. All are safe and reversible; §12 lists them, with the gaps found in the other documents.

---

## 1. Orientation

### 1.1 The layers

A run travels one way. Nothing skips a layer (`00-ground-rules.md` §3.2).

| Layer | File | What it does for Wave 2 |
|---|---|---|
| DTO | `services/api/schema.gen.ts` | Generated from the backend's OpenAPI. Never edited by hand. |
| Mapping | `services/activities/HttpActivityService.ts` `runOf` (`:49-230`), `toRun` (`:233-237`) | DTO → domain run. An unknown kind is skipped with one warning (`unknownKind`, `:36-42`). |
| Types | `types/duo.ts` | `ActivityKind` (`:30`), `RunBase` (`:128`), `DuoActivityRun` (`:395`), `ActivityAnswer` (`:413`). |
| State | `state/duo/activities.ts` `withServerRun` (`:143-185`) | Merges each copy by `version`. Words the moment once. AD-6 keeps a loaded drawing. |
| App calls | `state/AppProvider.tsx` (`startActivity`, `answerActivity`, `endActivity`, `refreshActivity` `:1154`) | Calls through `activityCall`. Applies realtime events. `refreshActivity` is on `state/app-context.ts:149`. |
| Run hook | `components/duo/activities/useRun.ts` | One run for one screen: `run`, `error`, `limit`, `busy`, `answer`, `act`, `end`, `refresh`, `restart`, `begin` (`RunHandle`, `:17-38`). |
| Screen | `components/duo/activities/<Game>.tsx` | Phases, motion, the live region. Words come from `lib/games/<game>.ts`. |
| Board | `components/duo/games/boards/<Board>.tsx` | A drawing plus its targets. Props in, `onActivate(index)` out. No server state, no `useRun`. |
| Shell | `components/duo/games/GameShell.tsx` | ×, title, mor dot, ⋯ End game, `aside` (`:20-33`). |
| Pure words | `lib/games/<game>.ts` | Names, move lines, turn lines, finish words, moment words, geometry. Unit-tested. |

A screen reads its run only from `useRun`. It never calls `fetch`, never keeps its own copy of server state, and never derives a result: winners, lines, hits, box owners and words all come from the run.

### 1.2 Where every Wave 2 file goes

Ownership is 01 §8. This table adds what each file holds.

| Task | File | Holds |
|---|---|---|
| W2-01 | `types/duo.ts` | The five kinds, five run interfaces, `TurnMove`, `TttMark`, `DotsMove`, `PetalsOffer`, `PetalsGuess`, `SketchPoint`, `SketchStroke`, `SketchGuess`, five answer shapes ([02 §5.2–5.3](02-architecture.md#53-runs-responses)) |
| W2-01 | `services/activities/HttpActivityService.ts` | Five `RunDto` members and five `runOf` cases |
| W2-01 | `data/duoActivities.json` / `.ts` | The `petals` and `roughSketch` numbers; six constants (§2.2) |
| W2-01 | `config/activities.ts`, `config/games.ts` | Five catalogue entries (`available: false`) and the play order (§2.3) |
| W2-01 | `components/duo/games/tilt.ts`, `components/duo/icons.ts`, `components/duo/games/marks/index.ts` + `marks/{TicTacToe,DotsAndBoxes,DropFour,Petals,RoughSketch}.tsx` | Tilts, icons, five marks (§2.3) |
| W2-01 | `lib/games/moves.ts`, `lib/games/results.ts`, `lib/games/turns.ts` (NEW) | `partnerMoved` cases (§2.5); `Finish`, `scoredFinish` (§2.8); `turnLine`, `initialsOf` (§2.9) |
| W2-01 | `lib/games/{ttt,dots,dropFour,petals,sketch}.ts` (NEW) | Moment placeholders only (§2.10). Each lane owns its file from Gate 1. |
| W2-01 | `state/duo/activities.ts` | `momentText` / `starterFor` cases; the AD-6 stroke rule (§2.6) |
| W2-01 | `components/duo/activities/useRun.ts` | PD-4 only (§2.7) |
| W2-01 | `components/duo/activities/gameParts.tsx` + `StonePaperScissors.tsx`, `NameGame.tsx`, `BookCricket.tsx`, `SealedRoundsGame.tsx` | The `finish` prop and its four call sites (§2.8) |
| W2-01 | `components/duo/activities/answered.ts`, `finishSeen.ts` | Five `answered` cases; five kinds in `FINISHING` (§2.4) |
| W2-01 | `components/duo/activities/useTurnMove.ts` (NEW), `components/duo/games/boards/rovingFocus.ts` (NEW) | `useTurnMove`, `useSteppedAway`; `gridStep`, `useRovingFocus` (§2.9) |
| W2-01 | `components/duo/activities/{TicTacToe,DotsAndBoxes,DropFour,Petals,RoughSketch}.tsx` (NEW) | Stub screens (§2.11) |
| W2-01 | `pages/duo/DuoActivity.tsx` | Five `LOADERS` entries (§2.11) |
| W2-01 | `components/duo/games/marks/papers.tsx` | `GraphPaper`'s `size` prop (§2.12, G-1) |
| W2-01 | `lib/motion.ts` | `FINISH_HOLD_MS`; `LAST_BALL_HOLD_MS = FINISH_HOLD_MS` (§3.4, G-4) |
| W2-01 | `lib/palette.test.ts` | Three new rows (§2.13, G-3) |
| W2-03 | `components/duo/activities/TicTacToe.tsx`, `components/duo/games/boards/TicTacToeBoard.tsx`, `lib/games/ttt.ts`, `tic_tac_toe.available` | §5 |
| W2-05 | `DotsAndBoxes.tsx`, `boards/DotsBoard.tsx`, `lib/games/dots.ts`, `dots_and_boxes.available` | §6 |
| W2-07 | `DropFour.tsx`, `boards/DropFourBoard.tsx`, `lib/games/dropFour.ts`, `drop_four.available` | §7 |
| W2-09 | `Petals.tsx`, `boards/Daisy.tsx`, `lib/games/petals.ts`, `petals.available` | §8 |
| W2-11 | `RoughSketch.tsx`, `boards/SketchPad.tsx` (`SketchPad`, `SketchView`), `lib/games/sketch.ts`, `rough_sketch.available` | §9 |

Each screen file sits next to its test (`<Game>.test.tsx`), and each `lib/games/<game>.ts` next to `<game>.test.ts`. `SketchPad.test.tsx` sits in `components/duo/games/boards/`.

### 1.3 Wave 1 patterns to copy

Copy these patterns, not the code around them. Stone Paper Scissors (SPS) is `components/duo/activities/StonePaperScissors.tsx`; Book Cricket (BC) is `components/duo/activities/BookCricket.tsx`.

| Pattern | Where | What to copy |
|---|---|---|
| Kind constant and phase union | SPS `:21`, `:23`; BC `:19`, `:21` | `const KIND = "tic_tac_toe"`; a `Phase` string union |
| The run hook | SPS `:51`; BC `:86` | `const { run, error, limit, busy, answer, end, restart } = useRun(duo, KIND, { unseen })`. Rough Sketch also takes `refresh`. |
| Guards | SPS `:64-66`; BC `:98-100` | `useOneAtATime()`, `useLeave(end, onClose)`, `useTalk(duo.id, onTalk)` |
| First sight of a run | SPS `:71-77`; BC `:104-109` | `if (run && run.id !== opened) { setOpened(run.id); … }` in render: everything already in the run is history |
| A change this screen didn't wait for | SPS `:78-85` | Shown as it stands; the local pick goes |
| The shell helper | SPS `:92-104`; BC `:117-128` | `GameShell` with `menu={onEnd ? { onEnd } : undefined}` and `aside` |
| Before the run exists | SPS `:106`; BC `:130` | `if (!run) return shell(<RunOpening error={error} limit={limit} onRetry={restart} />)` |
| Ended versus finished | SPS `:113-124`; BC `:137` | From `run.ended`, never from a null winner |
| Motion only for what was seen live | SPS `:129-130` (`calm`); BC `:132-134` (`turning`/`view`) | Mount every mark undrawn (AD-10, §3.5) |
| Holding the last move before the finish | BC `:111-115`, `:153` | A `holding` flag set when the finish is seen live and cleared after a timer; skipped with reduced motion. BC times it with `LAST_BALL_HOLD_MS`; a Wave 2 screen times it with `FINISH_HOLD_MS`, never the cricket-named constant (§3.4, G-4) |
| One persistent live region | SPS `:213-215`; BC `:172-175` | `<p className="sr-only" aria-live="polite">{announcement}</p>`, the column's first child in every phase |
| Sending once | SPS `:177-183`; BC `:156-163` | `once(async () => { if (!canAct \|\| busy) return; await answer(key, value) })` |
| Error beside the action | SPS `:277-293`; BC `:184-194` | `<div className="mt-auto px-4 pt-6"><Problem error={error} />` then the `PILL` |
| The finish | SPS `:216-233`; BC `:197-212` | `GameFinish` with `top` and `children` |
| End game only while open | SPS `:298`; BC `:215` | `run.status === "completed" ? undefined : leave` |
| A radio group with arrow keys | SPS `:317-357` | `role="radiogroup"`, `moveRadio(event, values, picked, onPick)`, `tabIndex` on the checked one or the first |
| A ring outside a card | SPS `:25-28`, `:376-407` | `RING_REACH = 6`, `useSize`, `scaledRing`, `InkPath` in an `overflow-visible` svg |
| A tally in the two pens | SPS `:303-314` | `font-shout text-[1.25rem]`, yours `text-primary-ink`, the partner's name `truncate` |
| A layout that stacks at 200% text | BC `:226-239` (`Scorecard`) | `const { ref, narrow } = useNarrowerThanText<HTMLDivElement>(17)`; `ref` and `data-narrow={narrow \|\| undefined}` on the deciding element, named `group/card`; the stacked classes as `group-data-[narrow]/card:…`. Never a rem container query (§3.9) |
| Drawing text that stays the drawing's size | `components/duo/games/boards/Book.tsx:46-57` (`TYPE`), `:80`, `:92` | `useTextScale()` on the drawing, `style={{ "--unzoom": 1 / textScale }}`, and each size as `text-[length:calc(27px*var(--unzoom,1))]`, so Android's 200% text can't outgrow the drawing (§3.9) |
| A name fitted to its column, measured as drawn | `components/duo/home/Masthead.tsx:37-70` (`MastName`) | `useMeasured` + `contentWidth`: measure the words after layout, shrink by what the widest overflows (§3.9) |
| A field on paper | `components/duo/activities/NameFields.tsx:50-83` | `field-paper`, `min-h-12`, `text-[1rem]`, `autoComplete="off"`, `autoCorrect="off"`, `spellCheck={false}` |
| Test harness | `StonePaperScissors.test.tsx:10-25` | Hoisted `useReducedMotion` flag; `vi.mock("./useRun", …)` with a mutable `handle` |
| WAAPI spy | `components/motion/motion.test.tsx:50-61`, `:76` | `Object.defineProperty(Element.prototype, "animate", …)`; clean up with `Reflect.deleteProperty` |

### 1.4 Where the words live

- **Game words** (names, move lines, turn lines, finish words, moment words, labels that take the partner's name) are functions in `lib/games/<game>.ts`, tested there. A screen never builds a sentence inline.
- **Fixed button labels** ("Play here", "Draw this line", "Drop it", "Send it", "Clear", "Guess", "Skip", "Watch it again") sit in the component, as Wave 1's do ("Lock in", SPS `:291`; "Open the book", BC `:192`).
- **Word lists** never reach the app. Petals offers and the sketch word arrive only inside a run view (AD-3).
- The partner's name is `partner.name`, which is the full profile name (`pages/duo/DuoLayout.tsx:150`). The viewer's is `me.name`, which falls back to "You" (`components/duo/duoContext.ts:36-38`).

---

## 2. The foundation's frontend steps (W2-01)

W2-01's app commit is `feat(duo): wave 2 types, catalogue, marks and shared turn parts` (01 §5). Everything in this section lands in that commit. Lanes touch none of it, apart from their own `available` line and their own `lib/games/<game>.ts` after Gate 1.

### 2.1 Types and mapping

**Types.** Add exactly the TypeScript of [02 §5.2](02-architecture.md#52-answers-requests) and [§5.3](02-architecture.md#53-runs-responses) to `types/duo.ts`:
- `ActivityKind` (`:30-51`) gains `"tic_tac_toe" | "dots_and_boxes" | "drop_four" | "petals" | "rough_sketch"`. `MomentKind` (`:454`) follows by itself.
- The five run interfaces each `extends RunBase` (`:128-145`; it isn't exported, so declare them in this file). `RunBase` already has `ended` and `version`.
- `DuoActivityRun` (`:395-410`) and `ActivityAnswer` (`:413-427`) gain the five members.

**Mapping.** `RunDto` (`HttpActivityService.ts:14-27`) gains the five generated DTOs. Their names follow the Pydantic classes in 02 §5.3: `TttRunOut`, `DotsRunOut`, `DropFourRunOut`, `PetalsRunOut`, `SketchRunOut`. Confirm them in `schema.gen.ts` after `npm run api:types`, and use the names actually generated (07 U-7). One `runOf` case per kind, spreading `base` (`:52-62`):

| Field | Rule |
|---|---|
| `moves[].madeAt` | `Date.parse(dto.madeAt)`; epoch ms, never null |
| `moves[].closed` (Dots & Boxes) | copied as is (ascending box ids) |
| `line` (Tic-tac-toe `number[]`, Drop Four `{column,row}[]`) | copied; `null` kept |
| `columns` (Drop Four) | copied; seven lists, bottom first |
| `offers`, `word`, `hint`, `pattern` (Petals) | copied; `null` kept, never replaced with `[]` or `""` |
| `hasDrawing` (Rough Sketch) | from `dto.hasDrawing` |
| `strokes` (Rough Sketch) | `null` stays `null`. Otherwise each point `number[]` becomes the tuple `[x, y, t]` (PD-2). The schema guarantees three numbers; with `noUncheckedIndexedAccess` read them as `p[0] ?? 0`, `p[1] ?? 0`, `p[2] ?? 0`. |
| `winner`, `turn`, `guessed`, `mark`, `setter`, `drawer` | copied |

**The unknown-kind skip stays.** `runOf`'s `default` (`:227-228`) still calls `unknownKind`, which warns once per kind (`:34-42`). The list drops a null (`list`, `:260`); `toRun` throws for a run the app asked for by id. Its fixtures already use `"not_a_real_game"` (EXISTING, AD-8). Once W2-01 is in, the five map instead of being skipped. Realtime events go through the same `runOf` (`AppProvider.tsx:1504`).

**Test** (`services/activities/HttpActivityService.test.ts`, "maps each wave 2 run"): one DTO fixture per kind, taken from 02 §5.7 → the domain object with `madeAt` as epoch ms, nulls kept, `hasDrawing` mapped, and strokes `[{points: [[0,0,0],[500,500,400]]}, {points: [[10,990,900]]}]` as tuples.

### 2.2 Content constants

`data/duoActivities.json` gains `"petals": {"wrongLetters": 7, "offers": 3}` and `"roughSketch": {"guesses": 3, "maxPoints": 600, "maxBytes": 24576, "maxCoordinate": 1000, "drawSeconds": 60}`, byte-identical with the backend copy (02 §2.3). `data/duoActivities.ts` exports, in the pattern of `BOOK_CRICKET_LEGAL_BALLS` (`:163`):

| Constant | Value | Used by |
|---|---|---|
| `PETALS_WRONG_LETTERS` | 7 | `petalsLeftLine`, the daisy |
| `PETALS_OFFERS` | 3 | the offer group |
| `ROUGH_SKETCH_GUESSES` | 3 | `guessesLeftLine` |
| `ROUGH_SKETCH_MAX_POINTS` | 600 | the pad's ink limit |
| `ROUGH_SKETCH_MAX_COORDINATE` | 1000 | the pad's board units, every sheet's `viewBox` |
| `ROUGH_SKETCH_DRAW_SECONDS` | 60 | the pad's clock, the header's seconds |

No screen or board writes 7, 3, 600, 1000 or 60 as a literal.

### 2.3 Catalogue, marks, tilts and icons

**`config/activities.ts`** gains five entries, all `room: "games"`, `group: "play"`, `available: false` (old plan Task 1):

| Kind | `title` | `tagline` | `length` | `plays` | `rules` (three lines; `{name}` is the other person) |
|---|---|---|---|---|---|
| `tic_tac_toe` | Tic-tac-toe | The free-period classic | 1 min | `both` | "Three in a line wins: across, down or corner to corner." / "**X** goes first: whoever starts your first game, then you swap every game." / "Play it live with {name}, or one move at a time." |
| `dots_and_boxes` | Dots & Boxes | Close a box, go again | 5 min | `both` | "Take turns drawing a line between two dots." / "Close a box and it's yours, your initial inside. Then **go again**." / "When all sixteen boxes are closed, more boxes wins." |
| `drop_four` | Drop Four | Four in a line wins | 3 min | `both` | "Drop a disc into a column. It falls to the lowest free spot." / "Four of yours in a line wins: across, down or slanting." / "Fill the board with no line and it's a draw." |
| `petals` | Petals | Guess their word before the flower's bare | 3 min | `turns` | "You pick a word for {name}, one of three on offer." / "{name} guesses a letter at a time. Each wrong letter pulls a **petal**." / "{name} has to find every letter before all **seven** petals fall." |
| `rough_sketch` | Rough Sketch | Draw it, they guess it | 3 min | `turns` | "You get a word and **sixty seconds** to draw it." / "{name} watches it come together, then has **three guesses**." / "Plurals count. The spelling has to be right." |

`purpose` is the implementer's, one line on what the game helps two people do. Taglines and purposes print raw: only `rules` substitute `{name}` (`GameCover.tsx:34-40`). The cover then shows "About 1 min · live or later" or "About 3 min · turn by turn" (`PLAYS`, `lib/games/catalogue.ts:22-26`).

**`config/games.ts`** (`:17-21`): the play group becomes `["stone_paper_scissors", "name_place_animal_thing", "book_cricket", "dots_and_boxes", "tic_tac_toe", "drop_four", "petals", "rough_sketch"]`. Keeping the five after `book_cricket` keeps `duoRecommendations.test.ts` "skips turn-only games…" green (R-10).

**`components/duo/games/tilt.ts`** (`:9-25`): `dots_and_boxes: -2`, `tic_tac_toe: 1.5`, `drop_four: -1`, `petals: 2`, `rough_sketch: -1.5` (the file's alternating rule after Book Cricket's 2).

**`components/duo/icons.ts`** `ACTIVITY_ICONS` (`:37-53`), from lucide-react: `tic_tac_toe: Hash`, `dots_and_boxes: Grip`, `drop_four: CircleDot`, `petals: Flower2`, `rough_sketch: Brush`. `MOMENT_ICONS` spreads `ACTIVITY_ICONS`, so moments follow.

**Marks.** Five components in `components/duo/games/marks/`, registered in `GAME_MARKS` (`marks/index.ts:25-41`), ported from the prototype symbols: `mk-ttt` 567–572, `mk-dots` 574–583, `mk-four` 585–592, `mk-petals` 594–608, `mk-sketch` 610–618. Build each as `marks/NameGame.tsx` is: `MarkFrame`, a `useId` pattern id, the `papers.tsx` pens.

| Prototype paint | Pen (`marks/papers.tsx`) |
|---|---|
| `#ff197c` strokes and fills | `YOU` (`:15`) |
| `#ff197c` letters ("S" in `mk-dots`, "chai?" in `mk-sketch`) | `YOU_LETTERS` (`:21`), the Wave 1 convention |
| `#21071c` | `THEM` (`:17`) for the other's marks, `INK` (`:19`) for print |
| `#ffefeb` | `PAPER` (`:25`) |
| `#fdb721` | `GOLD` (`:27`) |
| `url(#pt-graph)` | `GraphPaper` (`:81-93`) |
| `font-family="Anek Latin" font-weight="800" style="font-stretch:75%"` | `className="font-shout"` |
| `font-family="Shrikhand"` | `className="font-display"` |

`marks.test.tsx` checks every key of `ACTIVITIES`: one 64-unit svg, `role="img"`, hidden without a title, both pens present, `useId` ids. It stays unchanged and must pass. `palette.test.ts:74-82` bans any `hsl(<digit>` literal under `components/duo/games/`.

### 2.4 The per-kind tables a new kind joins

`00-ground-rules.md` §2.2 points here. TypeScript forces the starred rows (an exhaustive switch or a `Record<ActivityKind, …>`).

| Table | File:line | Entry for each new kind |
|---|---|---|
| `ActivityKind`\* | `types/duo.ts:30-51` | the five values |
| `DuoActivityRun`\*, `ActivityAnswer` | `types/duo.ts:395-410`, `:413-427` | the five runs and five answers |
| `RunDto` + `runOf` | `services/activities/HttpActivityService.ts:14-27`, `:49-230` | §2.1 |
| `ACTIVITIES`\* | `config/activities.ts:30` | §2.3 |
| `GAME_GROUPS` | `config/games.ts:17-21` | §2.3 |
| `GAME_TILT`\*, `GAME_MARKS`\*, `ACTIVITY_ICONS`\* | `tilt.ts:9-25`, `marks/index.ts:25-41`, `icons.ts:37-53` | §2.3 |
| `partnerMoved`\* | `lib/games/moves.ts:4-27` | §2.5 |
| `catalogue.gameState` | `lib/games/catalogue.ts:78-89` | **nothing**: it reads `partnerMoved` |
| `catalogue.theirsNext` | `lib/games/catalogue.ts:59-70` | **nothing**: `default: false` is right, since a new-kind run `inProgress` is always the viewer's move |
| `lib/duo.ts` `yourMoves` | `lib/duo.ts:384-423` | **nothing**: it reads `partnerMoved` (`:404`, `:418`). `OWED` / `READY` (`:356-375`) stay sealed-only |
| `momentText`\*, `starterFor`\* | `state/duo/activities.ts:47-93`, `:96-131` | §2.10 |
| `withServerRun` | `state/duo/activities.ts:143-185` | the AD-6 rule, `rough_sketch` only (§2.6) |
| `answered`\* | `components/duo/activities/answered.ts:15-58` | moves: `m<n>` → `run.moves.length >= n`. Petals: `word` → `run.pattern !== null \|\| run.word !== null`; `g<n>` → `run.guesses.length >= n`. Rough Sketch: `sketch` → `run.hasDrawing`; `g<n>` → `run.guesses.length >= n`. Any other key → `false`. A completed run is already `true` (`:17`). |
| `FINISHING` | `components/duo/activities/finishSeen.ts:28-34` | add all five (Ruling 31) |
| `LOADERS` | `pages/duo/DuoActivity.tsx:32-54` | §2.11. `SCREENS` is derived (`:57-59`); don't touch it. |
| Content constants | `data/duoActivities.ts` | §2.2 |
| Covers | `components/duo/games/GameCover.tsx` | **nothing**: rules, length and seat words come from config and presence |
| `config/rooms.ts` | `:53` | **nothing**: Wave 1 games aren't listed there either |

### 2.5 Whose move it is outside the game (AD-14, PD-6)

`partnerMoved(run)` gains five cases, all one rule ([02 §8.4](02-architecture.md#84-whose-move-it-is-outside-the-game)):

```ts
run.turn === "me" && (acted(run) || run.startedBy === "them")
// acted, per PD-6:
//   tic_tac_toe, dots_and_boxes, drop_four: run.moves.length > 0
//   petals:       run.pattern !== null || run.guesses.length > 0
//   rough_sketch: run.hasDrawing || run.guesses.length > 0
```

This alone drives the Games row ("Your turn" / "Your move" / "Kavya's turn", `catalogue.ts:80-86`) and the Duo home ("Your turn in Tic-tac-toe" / "Tic-tac-toe · in progress", `lib/duo.ts:415`, `:420`). Those shared words stay Wave 1's ([07 OQ-2](07-risks-and-open-questions.md#oq-2--your-turn-on-the-games-row-and-the-duo-home), default A). A Dots & Boxes extra turn counts as yours ([07 OQ-5](07-risks-and-open-questions.md#oq-5--the-duo-homes-item-during-your-own-dots--boxes-extra-turn), default A). **Game screens never say "Your turn".**

**Tests.** In `lib/games/catalogue.test.ts` and `lib/duo.test.ts`, for each of the five kinds:

| `turn` | acted | `startedBy` | `partnerMoved` | Games row label | Duo home item |
|---|---|---|---|---|---|
| `"me"` | yes | `"me"` | true | "Your turn" | "Your turn in <Title>" |
| `"me"` | no | `"them"` | true | "Your turn" | "Your turn in <Title>" |
| `"me"` | yes | `"them"` | true | "Your turn" | "Your turn in <Title>" |
| `"me"` | no | `"me"` | false | "Your move" | "<Title> · in progress" |
| `"them"` | any | any | false | "Kavya's turn" (status `waitingForPartner`) | none |
| `null` | any | any | false | the game's length (completed) | none |

### 2.6 The merge rule (AD-6)

In `withServerRun` (`state/duo/activities.ts:143-185`), for `rough_sketch` only, before the version comparison's outcome is applied ([02 §8.2](02-architecture.md#82-the-merge-rule-withserverrun)):

1. **Carry-over.** The incoming copy has `strokes === null`, the held copy of the same id has `strokes !== null`, and the incoming version is not older → merge `strokes: held.strokes` into the incoming copy. A sent drawing never changes.
2. **Equal-version upgrade.** Same version, the incoming copy has strokes, the held copy doesn't → the incoming copy **replaces** the held one in `duo.runs`. It still counts as `again` for the first-hangout, moment and starter logic below (`:157-183`), so nothing fires twice.
3. Everything else follows today's rules: older is ignored (`:145`), equal keeps the held copy (`:149-151`), newer replaces.

**Tests** (`state/duo/activities.test.ts`), with strokes `S`:
- held V3 with `S` + incoming V3 `strokes: null, hasDrawing: true` → `S` kept;
- held V3 with `S` + incoming V4 `strokes: null` carrying a new guess → `S` **and** the guess;
- held V3 `strokes: null` + incoming V3 with `S` → `S` taken;
- held V3 with `S` + incoming V4 with `S` → `S`;
- incoming V2 when V3 is held → ignored.

### 2.7 `useRun().refresh()` clears its own failure (PD-4)

`refresh` (`useRun.ts:188-197`) is the EXISTING quiet read. Add one rule: when `refresh` itself set the error (its catch at `:194`), its next success clears that error. It never clears a failed answer's error (`lost` set), and it still sets no `busy`. Nothing else in `useRun` changes.

**Tests** (`useRun.test.tsx`): the EXISTING "useRun refresh" block (`:325-385`) stays green unchanged. Add: "clears its own failure when it next succeeds": `refreshActivity` rejects → `error` is that failure's words; `refreshActivity` resolves → `error` is `null`.

### 2.8 The finish (AD-7)

`lib/games/results.ts` gains `Finish` and `scoredFinish(kind, winner, score, partnerName)`, exactly as [02 §6](02-architecture.md#6-the-finish). There is **no `at` argument** ([07 §6](07-risks-and-open-questions.md#6-where-this-package-refines-an-ad) note 3).

```ts
export interface Finish { heading: string; stubTitle: string; stubLine: string }
export function scoredFinish(
  kind: ActivityKind,
  winner: Participant | "draw",
  score: { mine: number; theirs: number } | null,
  partnerName: string,
): Finish;
// heading:   finishHeading(winner, partnerName)               (results.ts:14-17)
// stubTitle: "A draw" | "You won" | `${partnerName} won`
// stubLine:  ACTIVITIES[kind].title, plus " · " + scoreFor(kind, score, winner).replace(/ /g, " ") when score !== null
```

`GameFinish` (`gameParts.tsx:160-225`) takes the props of [02 §6](02-architecture.md#6-the-finish): `kind`, `winner`, `score` and `partnerName` are replaced by `finish: Finish | null`. `runId`, `at`, `error`, `reduce`, `onAgain`, `onTalk`, `onDone`, `top` and `children` stay.
- `finish === null`: `GAME_ENDED` in `<p aria-hidden className="m-auto px-8 text-center">` (the screen's live region says it), then `FinishActions`. No stub, no `KEPT`, and `markFinishSeen` doesn't fire.
- Otherwise, in order: `top`; the `motion.h1` keyed by `finish.heading`, with today's classes (`:207-210`) and `INK`; `children`; one render later through `startTransition`, `FinishStub({title: finish.stubTitle, line: finish.stubLine, at})`, which appends `" · " + day`; then `FinishActions`.
- `markFinishSeen(runId)` fires only when `finish !== null`.

**The four call sites** (words on screen identical):

| File | After |
|---|---|
| `StonePaperScissors.tsx:216-233` | `finish={phase === "ended" \|\| run.winner === null ? null : scoredFinish(KIND, run.winner, run.score, partner.name)}` |
| `NameGame.tsx:233-248` | the same pattern, with the score it passes today |
| `BookCricket.tsx:197-212` | the same pattern, with `score` (`:165-168`) and `view.winner` |
| `SealedRoundsGame.tsx:126-138` | `finish={null}` |

**Tests.**
- `lib/games/results.test.ts`:
  - `scoredFinish("dots_and_boxes", "me", {mine: 9, theirs: 7}, "Kavya")` → `{heading: "You take it.", stubTitle: "You won", stubLine: "Dots & Boxes · 9 to 7"}`
  - `scoredFinish("tic_tac_toe", "them", null, "Kavya")` → `{heading: "Kavya takes it.", stubTitle: "Kavya won", stubLine: "Tic-tac-toe"}`
  - `scoredFinish("drop_four", "draw", null, "Kavya")` → `{heading: "Nobody takes it.", stubTitle: "A draw", stubLine: "Drop Four"}`
  - `scoredFinish("dots_and_boxes", "draw", {mine: 8, theirs: 8}, "Kavya").stubLine` → `"Dots & Boxes · 8 to 8"` (OQ-1, default A)
  - `scoredFinish("stone_paper_scissors", "me", {mine: 3, theirs: 1}, "Kavya").stubLine` → `"Stone Paper Scissors · 3–1"`
- `components/duo/activities/GameFinish.test.tsx` (NEW), with `COMPLETED_AT = Date.parse("2026-11-21T18:00:00Z")`:
  - a `Finish` → the h1, the stub title, the line `"Tic-tac-toe · " + formatShortDate(COMPLETED_AT).replace(/ /g, " ")` (found with `findByText`, since the stub comes a render later), and "Kept in your Duo.";
  - `markFinishSeen` is called with the run id;
  - `finish={null}` → "This game was ended. It won't count.", no stub, no "Kept in your Duo.", `markFinishSeen` not called;
  - Rematch → `onAgain`; Talk about it → `onTalk`; Back to games → `onDone`.
- These pass **unchanged**: the SPS, NPAT (`NameGame.test.tsx:877`, `100 to 80`) and Book Cricket finish tests, `SealedRoundsGame.test.tsx`, and `DuoActivity.test.tsx` "(Ruling 31)" (`:388`).

### 2.9 The shared turn-screen parts

These are the contracts of [02 §8.5](02-architecture.md#85-shared-turn-screen-parts). The old plan's `sending` field and `radioStep` are dropped: screens render from `useRun().busy`, and radio groups use `moveRadio`.

```ts
// components/duo/activities/useTurnMove.ts
export function useTurnMove<K extends ActivityKind>(
  run: { id: string; moves: readonly TurnMove[]; turn: Participant | null } | undefined,
  answer: RunHandle<K>["answer"],
): {
  picked: number | null;            // shown only while key `${run.id}:${run.moves.length}` is current and turn === "me"
  pick(at: number): void;           // marks a target; off your move, nothing
  tap(at: number): Promise<boolean>; // Ruling 27: off your move, nothing (false); a new target → pick, false; the picked one → play()
  play(): Promise<boolean>;         // sends `m${moves.length + 1}` {type: "move", at: picked} through useOneAtATime; true if a run came back
  latest: TurnMove | null;          // the newest move that arrived while mounted; null on first render and for a new run.id
};
export function useSteppedAway(live: boolean, runId: string | undefined): boolean;
// true after `live` goes true → false; false again when `live` returns or `runId` changes
```

`latest` covers a jump of several moves (a reconnect) by naming the last one. `tap` doesn't know the board: the screen drops a tap on a taken cell, a drawn line or a full column before calling it (§4.3).

```ts
// lib/games/turns.ts
export function turnLine(
  run: { moves: readonly TurnMove[]; turn: Participant | null },
  opts: { partnerName: string; live: boolean; left: boolean; now: number },
): { heading: string; detail: string };
export function initialsOf(myName: string, partnerName: string): { mine: string; theirs: string };
```

`turnLine` (old plan Task 1, partner "Kavya"). "Her last move" is the newest move with `by === "them"`; "you've moved" is any move with `by === "me"`.

| `turn` | Condition | `heading` | `detail` |
|---|---|---|---|
| `null` | — | `""` | `""` |
| `"me"` | `live` | "Your move." | `""` |
| `"me"` | away, she has moved | "Your move." | "Kavya played 4m ago. They'll see your move next time they're here." |
| `"me"` | away, she hasn't moved | "Your move." | "You go first. Kavya sees your move next time they're here." |
| `"them"` | `left` | "Kavya stepped away." | "The game is saved." |
| `"them"` | `live` | "Kavya's move." | "Kavya is choosing…" |
| `"them"` | away, you've moved | "Your move is in." | "Kavya plays theirs whenever they're next here." |
| `"them"` | away, you haven't moved | "Kavya's move." | "Kavya hasn't played yet. They go first." |

- The time phrase comes from `formatTimeAgo(madeAt, now)` (`lib/date.ts:62`): "Just now" → "played just now"; "4m" / "3h" / "2d" → "played 4m ago"; at 7 days or more (`Math.floor((now − madeAt) / 86_400_000) >= 7`) → "played on " + `formatShortDate(madeAt)`. A test computes the date with `formatShortDate` (AD-11).
- **FD-12:** with `turn === "me"`, `left` reads as away (it only changes the lines for their turn).
- `now` is `useApp().clock`, which refreshes every 60 s (`state/app-context.ts:102-104`).

`initialsOf`: the first code point of each trimmed name, upper-cased. If the two are equal, the first two code points of each (the first upper-cased, the second lower-cased). If those are equal too, or either name has one character, `{mine: "You", theirs: <their first, upper-cased>}`. The two are never equal.

| Input | Result |
|---|---|
| `("Shashank", "Kavya")` | `{mine: "S", theirs: "K"}` |
| `("Shashank", "Sana")` | `{mine: "Sh", theirs: "Sa"}` |
| `("Shashank", "Shanaya")` | `{mine: "You", theirs: "S"}` |
| `("Yash", "Yashika")` | `{mine: "You", theirs: "Y"}` |
| `("Al", "A")` | `{mine: "You", theirs: "A"}` |
| `("You", "Kavya")` (no user, R-32) | `{mine: "Y", theirs: "K"}` |
| `("You", "Yash")` | `{mine: "Yo", theirs: "Ya"}` |
| `("Alice Rao", "Bob Kapoor")` (full names) | `{mine: "A", theirs: "B"}` |

```ts
// components/duo/games/boards/rovingFocus.ts
export type Step = (index: number, key: string) => number | null;
export function gridStep(columns: number, count: number): Step;
export function useRovingFocus(count: number, step: Step, initial: number): {
  tabIndex(i: number): 0 | -1;
  onKeyDown(i: number): (event: KeyboardEvent) => void;
  ref(i: number): (el: HTMLElement | SVGElement | null) => void;
};
```

- `gridStep`: ArrowLeft / ArrowRight move ±1 within a row; ArrowUp / ArrowDown move ±`columns`. Past a row's end, past the grid, or at or past `count` → `null`. It never wraps.
- `useRovingFocus`, **FD-8**. This is the definition of its return shape (the TypeScript above) and its edge behaviour; 02 §8.5 links here (G-5):
  - Exactly one target has `tabIndex` 0.
  - On a key the step maps to an index, it calls `preventDefault`, focuses that target and moves the tab stop there.
  - The four arrow keys always `preventDefault` inside the group, even at an edge, so the page never scrolls.
  - A keydown with Ctrl, Meta or Alt held is ignored entirely.
  - The tab stop follows focus: a target focused by a click or by script becomes the tab stop. Attach that listener in `ref(i)`.

**Tests.**
- `lib/games/turns.test.ts`: the turnLine table, plus "just now", a date at 8 days (computed with `formatShortDate`), and `left` with `turn: "me"`; the initialsOf table.
- `components/duo/activities/useTurnMove.test.tsx`:
  - `pick` and `tap` do nothing while `turn !== "me"`;
  - with two moves made, `tap(4)` picks 4 and resolves `false`, and `tap(4)` again sends `("m3", {type: "move", at: 4})`;
  - `tap(0)` after `tap(4)` moves the pick to 0;
  - three quick `tap(4)` send once; `play()` twice before the first resolves sends once;
  - the pick clears when `moves.length` or `run.id` changes;
  - `latest` is `null` on the first render, and the new move after a rerender with one more;
  - `useSteppedAway`: `false` → live `true` then `false` gives `true`; live again gives `false`; a new `runId` resets it.
- `components/duo/games/boards/rovingFocus.test.tsx`:
  - `gridStep(3, 9)`: `(0, "ArrowRight") === 1`, `(2, "ArrowRight") === null`, `(1, "ArrowDown") === 4`, `(7, "ArrowDown") === null`;
  - `gridStep(9, 26)`: `(25, "ArrowRight") === null`, `(17, "ArrowDown") === null`;
  - `gridStep(7, 7)`: `(3, "ArrowDown") === null`, `(6, "ArrowRight") === null`;
  - the hook gives one `tabIndex` 0; ArrowRight moves both focus and the tab stop; Ctrl+ArrowRight does nothing; clicking target 4 makes it the tab stop; ArrowDown on the last row calls `preventDefault` and keeps focus.

### 2.10 Moments and starters (Ruling 33)

- `momentText` gains `case "tic_tac_toe": return tttMoment(run, partnerName);` and the same for `dotsMoment`, `dropFourMoment`, `petalsMoment`, `sketchMoment`.
- `starterFor` returns `null` for all five, so Talk about it simply opens the chat, and Wave 2 adds no opener (Ruling 33 holds).
- W2-01's placeholder in each `lib/games/<game>.ts` returns `{title: "You played <Title> together.", detail: "Played together"}`, the Wave 1 fallback (`lib/games/sps.ts:36`).
- Each lane replaces its own placeholder with the real words (§5–§9). `state/duo/activities.ts` is never touched by a lane.

### 2.11 Stub screens and `LOADERS`

- Each of `TicTacToe.tsx`, `DotsAndBoxes.tsx`, `DropFour.tsx`, `Petals.tsx`, `RoughSketch.tsx` exports its component (`ActivityScreenProps`). It renders `<GameShell title={ACTIVITIES[KIND].title} kind={KIND} partner={partner} presence={presence} onClose={onClose}>` around `<p className="m-auto px-8 text-center">This game isn't open yet.</p>`.
- A stub has no menu, **never calls `useRun`**, and starts nothing. Check it from `frontend/` in Git Bash with `git grep -n "useRun" -- src/components/duo/activities/{TicTacToe,DotsAndBoxes,DropFour,Petals,RoughSketch}.tsx` (the shell expands the braces; `rg` isn't installed here, C-3), which must print nothing and exit 1.
- `LOADERS` (`DuoActivity.tsx:32-54`) gains five entries in the Wave 1 form, e.g. `tic_tac_toe: () => import("@/components/duo/activities/TicTacToe").then((m) => ({ default: m.TicTacToe }))`.
- `DuoActivity.test.tsx` gains "opens an unseen finished Tic-tac-toe run on its screen, not the cover" (Ruling 31): a completed, not-ended `tic_tac_toe` run nobody marked seen → "This game isn't open yet." shows, and no Start button.

### 2.12 Graph paper for the boards (G-1)

Tic-tac-toe (W2-03) and Dots & Boxes (W2-05) both draw on graph paper over a 300-unit board. `GraphPaper` (`marks/papers.tsx:81-93`) fills only 64 × 64 at the baseline.

**Required, W2-01 (G-1).** W2-01 owns `components/duo/games/marks/papers.tsx` and gives `GraphPaper` an optional `size` prop, default `64` (today's size), used for the filled rect's `width` and `height` only. The pattern (8-unit grid, `RULE` at 0.7) is unchanged, so every Wave 1 mark's output stays byte-identical and `marks.test.tsx` passes unchanged. Both boards render `<GraphPaper id={…} size={300} />`. No lane edits `papers.tsx` or copies the pattern.

### 2.13 Palette pairs (AD-13)

`lib/palette.test.ts` already reads the real `@utility on-paper` (`:22`), measures the games' paper pairs (`gamesOnPaper`, `:163-172`) and rani's pen on paper at 3:1 (`:176-178`), pins **rani on muted paper as never-use** (`:184-186`), and guards `bg-paper` against drift (`:191-201`). All of that is EXISTING.

W2-01 adds a named list of three rows (G-3), each measured with its surface's map as the existing lists are (`paper` for the first two, like `gamesOnPaper`; the board's for the third):

| Row name | Text / pen | Surface | Ratio | Floor |
|---|---|---|---|---|
| "ink initials on a rani disc: your Drop Four discs" | `ink` | `primary` | 5.10 | 4.5 |
| "paper initials on an ink disc: their Drop Four discs" | `paper` | `ink` | 16.85 | 4.5 |
| "rani's pen on the Duo's board: the ring round a Petals offer, a fallen petal" (G-3) | `primary` | the Duo's board, as the test already reads it (`duoBoard`, `palette.test.ts:131`) | 4.91 | 3 |

All three are W2-01's ([02 §9](02-architecture.md#9-integration-with-wave-1), G-3). The third is there because Petals draws rani on the board (the offer ring, a fallen petal), as SPS's ring already does unmeasured. A lane that needs any other pair stops and reports (02 §9).

### 2.14 W2-01 test pins (AD-8, the rest)

- `lib/games/catalogue.test.ts` "keeps the config's groups and only available games" (`:13-17`): mock `@/config/activities` with `drop_four` unavailable and every other game available. Assert that the play group equals `GAME_GROUPS`' play list without `drop_four`. No lane's `available` flip can then break it.
- `lib/duoRecommendations.test.ts` "still offers something once everything is played" (`:94-101`): mark `GAME_GROUPS.flatMap((group) => group.kinds)` played. It then holds whichever games are open.
- Already EXISTING (don't redo): `not_a_real_game` fixtures (`HttpActivityService.test.ts:271`, `AppProvider.games.test.tsx:267`); `GamesIndex.test.tsx:137-144` scoped to its region; `useRun.test.tsx:445` (already-answered fetches the run).

---

## 3. The design system as built, for Wave 2

### 3.1 Tokens and the two pens

Values are `src/index.css`: the board at `:593-643`, `.on-paper` at `:316-341`, `[class~="bg-paper"]` at `:387-397`, `duo-atmosphere` at `:404-407`.

| Token | Board | On paper | Wave 2 job |
|---|---|---|---|
| `--primary` (rani) | `334 100% 55%` | same | **Your pen.** X, your lines, discs and strokes, your rings, every picked target |
| `--primary-ink` | `341 100% 77%` | `333 98% 36%` | Your letters: box initials, hit-key letters, found blanks, "Your move." |
| `--ink` | `311 63% 8%` | same | **Their pen on paper**: O, their lines, discs and strokes; also print (dots, grid lines) |
| `--foreground` | `6 100% 97%` | `311 63% 8%` | Their words on the board. `.on-paper` turns it into ink, so `text-foreground` is "their pen" anywhere |
| `--muted-foreground` | `316 20% 79%` | `313 20% 32%` | Quiet words; Drop Four's printed holes (`MUTED`) |
| `--paper` | `13 100% 96%` | — | Every sheet, key and offer card |
| `--muted` | `312 38% 17%` | `12 65% 90%` | On paper: a missed key's ground. **Never under rani.** |
| `--gold` (marigold) | `41 98% 56%` | same | Shared and kept: the finish stub, the daisy's centre |
| `--success` (the mor dot) | `180 65% 60%` | `180 100% 20%` | The live dot only (`bg-success`; there is no `--color-mor`) |
| `--border` | `313 27% 22%` | `12 42% 83%` | Graph-paper lines (`RULE` at opacity 0.7) |
| Duo board | `318 54% 10%` (`duo-atmosphere`) | — | Under every screen |

- **Pens in SVG** come from `components/duo/games/marks/papers.tsx`: `YOU` (`:15`), `THEM` (`:17`), `INK` (`:19`), `YOU_LETTERS` (`:21`), `MUTED` (`:23`), `PAPER` (`:25`), `GOLD` (`:27`), `RULE` (`:29`). `PEN_MINE` (`gameParts.tsx:20`) equals `YOU`.
- A bare `var(--primary)` draws nothing (`InkPath.tsx:10-16`).
- Every board svg or its frame carries `on-paper`, so `RULE`, `YOU_LETTERS` and `MUTED` resolve to their paper values.
- **Ink on the dark board is invisible.** On the board, "their pen" is `text-foreground` for words; for drawings, put the mark on paper.
- **Marigold means shared or kept, mor means live.** Wave 2 uses marigold only for the finish stub (`GameFinish`) and the daisy's centre. It uses mor only for the live dot.
- **Shape backs colour**: X/O; initials in boxes and on discs; ring versus strike on keys; a petal on the flower versus on the ground; words naming whose drawing it is.

### 3.2 Type, and the caps that hold at 200%

Utilities are at `index.css:245-268`. `h1, h2, h3, .font-display, .font-shout, .font-title` break a word only as a last resort (`:674`). Display lines add `WRAP_WORDS` (`gameParts.tsx:32`).

"200%" means two things, and both must hold (§3.9): Edge with the root at 200% (rem grows, px and `cqw` don't), and Android's text size at 200% (the WebView's text zoom doubles **every** HTML font size, px, `vw` and `cqw` included, but not the rem a container query reads; SVG `<text>` in user units is not grown).

| Role | Classes | At 200% text |
|---|---|---|
| Finish heading | `GameFinish`'s `font-display text-[clamp(28px,10vw,2.3rem)] leading-[1.05]` | Edge: `10vw` caps it (32 px at 320). Android: drawn at twice that; it wraps between words (`WRAP_WORDS`). A name longer than the line can hold at that size is R-42 |
| Screen heading (Petals picking, Rough Sketch's word) | `mx-5 mt-[26px] text-balance text-center font-display text-[clamp(28px,10vw,2.3rem)] leading-[1.05]` + `WRAP_WORDS` | as the finish heading |
| Turn line heading | `font-title text-[1.0625rem] leading-snug` | grows; the line wraps (`text-balance`) |
| Turn line detail, waiting lines | `text-[0.875rem] text-muted-foreground` | grows and wraps |
| Legend / tally (Tic-tac-toe, Drop Four) | `font-shout text-[1.25rem]`, mark letter `text-[1.9rem] leading-none` (SPS `:305-311`) | name `truncate` |
| Dots & Boxes counts | `font-shout text-[1.6rem] leading-none`; label `text-[0.8125rem]` | photos hide when the `vs` block is narrower than 17rem of text as drawn (`useNarrowerThanText(17)`, §6) |
| Board text | SVG `<text>` in user units (initials 30 units on a 300 board; disc initials 20 units on 336) | fixed with the drawing at both kinds of 200%: Android's text zoom doesn't grow SVG text (the emulator check: the game drawings don't scale) |
| Petals key letters | `font-title text-[length:calc(15px*var(--unzoom,1))]`, with `useTextScale()` on the key group | the drawing's own size at both (§3.9) |
| Petals blanks | `font-shout text-[length:calc(min(32px,8cqw)*var(--unzoom,1))]`, with `useTextScale()` on the blanks | the drawing's own size at both (§3.9) |
| Guess field | `text-[1rem]` | 16 px minimum, grows |

Nothing is under 12 px. The smallest Wave 2 text is `text-[0.8125rem]` (13 px). The smallest SVG text is a Drop Four disc initial, 20 units on a 336-unit board at 288 px, which is 17 px.

### 3.3 Spacing and paper surfaces

- **Gutters:** 16 px for sheets, boards and pills (`mx-4`, `px-4`); 20 px for lines of text (`mx-5`). The shell is `max-w-md` (448 px), `GameShell.tsx:45`.
- **Vertical rhythm** (prototype `.vs`, `.board`, `.turnline`, 342–354):
  - legend or `vs` block: `mt-1.5` (6 px) under the header;
  - board: `mt-5` (20 px);
  - turn line: `mt-[18px]`;
  - action block: `mt-auto px-4 pt-6`.
- **Surfaces:**
  - `.on-paper` (`index.css:316`) for a whole subtree on paper: board frames, keys, offer cards, sheets;
  - `bg-paper` for a sheet (it re-scopes the word tokens only, `:387-397`);
  - ruled paper as `Book.tsx`'s `LEAF`;
  - `field-paper` (`:343-379`) for the guess field;
  - graph paper for boards (§2.12).
- **Shadows:** `card-shadow` (`:303`, the prototype's `--lift`) for boards and sheets; `soft-shadow` (`:310`, `--lift-s`) for offer cards and keys.
- **Radii:** a board frame `rounded-[6px]` (prototype `.board`); offer cards `rounded-[0.5rem]`; keys `rounded-[5px]`; fields `rounded-full`.
- **Paper sits a little crooked:** boards and views `-rotate-[0.6deg]`; offer cards −2°, 1°, −1° (SPS `THROW_TILTS`, `:31`). The drawing pad stays straight (FD-6).

### 3.4 Motion constants

All are in `lib/motion.ts`. **W2-01 adds one constant (G-4):** `export const FINISH_HOLD_MS = 1000;`, commented "the pause before a finish seen live", and makes `LAST_BALL_HOLD_MS = FINISH_HOLD_MS`. That keeps one source of truth and Book Cricket's behaviour unchanged (BC keeps importing `LAST_BALL_HOLD_MS`). Wave 2 screens use `FINISH_HOLD_MS`, never the cricket-named constant. The only other timing is Rough Sketch's replay, timed by the drawing's own timestamps (`REPLAY_GAP_MS` in `lib/games/sketch.ts`). Line numbers are at the baseline.

| Name | Value | Line | Wave 2 use |
|---|---|---|---|
| `FINISH_HOLD_MS` | 1000 | NEW (W2-01) | the final board held before the finish, when the finish is seen live (FD-1) |
| `INK_MS` | 160 | `:30` | every mark, line, ring, strike (through `InkPath`) |
| `INK_EASE` | `[0.3, 0.7, 0.2, 1]` | `:32` | `InkPath`'s pen |
| `INK` | `{duration: 0.16, ease: INK_EASE}` | `:38` | box initials, disc fills and found letters fading in; a petal's pen changing; `GameFinish`'s heading |
| `SPRING.soft` | spring 180 / 25 | `:21` | a petal falling (transform) |
| `SPRING.card` | spring 320 / 34 | `:17` | Petals offer cards dealt in |
| `DEAL_STAGGER` | 0.06 s | `:67` | the three offers, 60 ms apart |
| `LAST_BALL_HOLD_MS` | `= FINISH_HOLD_MS` after W2-01 (1000 at the baseline) | `:79` | Book Cricket only; never used by a Wave 2 screen |
| `MENU_IN` | 0.14 s | `:82` | `GameShell`'s menu (EXISTING) |
| `GAME_IN` | 0.22 s / reduced 0.15 s | `:85` | `DuoActivity` fading a game in over its cover (EXISTING) |
| `LIFT`, `COVER` | spring 350 / 37; ms table | `:60`, `:92-102` | row → cover (EXISTING, generic) |

Rules:
- Animate transform, opacity and stroke-dashoffset only.
- No CSS `transition` on a framer-animated element. The `tap` class transitions transform, so it goes on a child button, as SPS `:381-395` does.
- No framer `layout` or `drag`.
- Every animation has a `useReducedMotion()` path (`const reduce = useReducedMotion() === true`). That is framer's hook, and it reads the app's one reduced-motion switch (§3.9): never read `matchMedia("(prefers-reduced-motion…)")` yourself.
- With reduced motion, things are simply in their end state. The global CSS rules (`index.css:821-826`) collapse CSS animations. A CSS rule of your own uses the `motion-reduce:` variant (`index.css:25-34`), never a raw `@media (prefers-reduced-motion)`.
- WAAPI motion (`InkPath`, Rough Sketch's replay) checks the same `reduce` before calling `animate()`.

### 3.5 `InkPath` and AD-10

`InkPath({d, drawn, stroke, width, delay = 0})` (`components/motion/InkPath.tsx:36`):
- It draws only when `drawn` turns false → true **while mounted** (`wasDrawn`, `:41-59`), with WAAPI `strokeDashoffset 1 → 0` over `INK_MS` and `fill: "backwards"`.
- A path that mounts drawn shows drawn, with no motion. Reduced motion skips the animation (`:47`).
- An undrawn path is `visibility="hidden"` (`:73`). `delay` is in seconds and read when the stroke starts.

**AD-10, for every board:**
- Mount every possible mark from the first render, undrawn, and flip `drawn`:
  - Tic-tac-toe: an X and an O in each of 9 cells;
  - Dots & Boxes: 40 lines;
  - Drop Four: 42 disc rings;
  - Petals: a ring and a strike on each of 26 keys;
  - one winning line per board.
- Never mount a mark already drawn, except on first sight (reload, unseen finish), where everything is drawn and nothing moves.
- `InkPath` sets its own `strokeDasharray="1 2"`, so a dashed pick is a separate plain `<path>`, never an `InkPath`.
- `InkPath` has a fixed 160 ms, so Rough Sketch's replay doesn't use it (§9).

A winning line is one `InkPath` mounted from the start, with `d={line ? pathOf(line) : "M0 0"}` and `drawn={line !== null}`. When the line arrives, `d` and `drawn` change in the same render while it's mounted, so it inks. Its `delay` is `INK.duration` (0.16 s): it starts as the last mark finishes.

### 3.6 The countdown band (Ruling 21)

No Wave 2 screen has a countdown or a stamp. Rough Sketch's seconds are words in the header's `aside`, never a stamp. A screen that ever adds one lands it in its own band that clips: SPS `relative mt-4 min-h-40 flex-1 overflow-hidden` (`:263`). It then tests that nothing paints over a label.

### 3.7 The ink ring

`RING_REACH = 6` px: the ring around a picked card sits 6 px outside it, in an svg of `width + 12` by `height + 12` at `left/top: -6`, `overflow-visible` (SPS `:28`, `:376-407`). The path is refitted with `scaledRing(RING, w, h, RING_BOARD)` and measured with `useSize` (`components/duo/activities/inkRing.ts:10-39`), so the pen never stretches. Wave 2 uses it for the three Petals offers only. Define `RING_REACH` in `Petals.tsx`, as SPS and `SealedRoundsGame.tsx:56` each do (`inkRing.ts` is shared and doesn't export it).

### 3.8 Targets, sizes and contrast

- **Targets:** 44 px where the layout allows, 24 px minimum (`AGENTS.md:131-132`). Fields are 16 px or more. Pinch-zoom always works.

| Target | Size at 390 px | Size at 320 px |
|---|---|---|
| Header ×, ⋯ | 44 × 44 (`HEADER_BUTTON`) | 44 × 44 |
| Pills | `min-h-12` (48 px), full width | 48 px |
| Tic-tac-toe cells | 100 × 100 | 96 × 96 |
| Dots & Boxes line diamonds | 54 units each way = 54 px | 51.8 px (≥ 51, tested) |
| Drop Four columns | 48.6 × 340 | 41.1 × 291 |
| Petals keys | 36 × 44 | 28.4 × 44 (≥ 24, R-26) |
| Petals offer cards | full width × ≥ 72 | full width × ≥ 72 |
| Skip / Watch it again | `min-h-11` (44) | 44 |

- **Contrast** (computed with `palette.test.ts`'s own maths):

| Pair | Ratio | Rule | Where |
|---|---|---|---|
| ink on paper | 16.85 | text 4.5 | O, their lines, print, their letters |
| `primary-ink` (paper) on paper | 6.03 | text 4.5 | your box initials, hit-key letters, focus strokes |
| `muted-foreground` (paper) on paper `muted` | 6.61 | text 4.5 | a missed key's letter |
| ink on paper `muted` | 14.41 | graphic 3 | a miss strike |
| rani on paper | 3.30 | graphic 3 | X, your lines, discs, strokes, rings, picks |
| ink on rani | 5.10 | text 4.5 | your disc initials |
| paper on ink | 16.85 | text 4.5 | their disc initials |
| rani on the Duo board | 4.91 | graphic 3 | an offer ring, a fallen petal's outline (§2.13) |
| `primary-ink` (board) on the Duo board | 8.19 | text 4.5 | "Your move.", found blanks, your count |
| `foreground` on the Duo board | 16.50 | text 4.5 | their words |
| `muted-foreground` (board) on the Duo board | 10.47 | text 4.5 | details |

- **Adding a pair:** append `[text, surface]` (or a named row) to the right list in `palette.test.ts` (`onTheBoard` `:98`, `onPaper` `:144`, `gamesOnPaper` `:163`) **in W2-01, before any board uses it**. A lane that needs a new pair stops and reports.
- **Never use:**
  - rani's pen on muted paper (2.82, pinned at `:184-186`);
  - rani at reduced opacity on paper (the prototype's picked line at 0.6, R-25);
  - rani or marigold as small text on paper (3.30 and 1.57: use `text-primary-ink` / `text-gold-ink`);
  - white words on rani (3.5; rani carries `text-ink`);
  - ink on the dark board;
  - any `hsl(<digit>` literal under `components/duo/games/` (`:74-82`).

### 3.9 200% text, reduced motion and the Android shell

Android's own settings reach the app through its shell (`android/app/src/main/java/com/campuscrush/app/MainActivity.java`, `MotionSetting.java`), and the WebView reads two of them differently from a browser. Wave 1's screens were fixed for both after an emulator check (`.superpowers/sdd/2026-11-20-duo-last-page/android-check-report.md`). Every Wave 2 screen is built this way from the start.

**200% text is measured as drawn, never with a rem container query.**
- **Why.** Android's text size is the WebView's text zoom. At 200% it draws every HTML font twice as large (px, `vw` and `cqw` sizes too), and the root's computed font size follows it (32 px), but the rem a container query measures with does not change. So `@max-[17rem]:`, `@min-[19rem]/shell:` and the like still read a 411 px phone as wide at 200%, and columns split words mid-word. That is what the emulator found on the NPAT sheet, the masthead and Hang out. Width-only container sizing (`cqw` widths, a px query such as Hang out's `@max-[84px]`) is still fine; only a breakpoint in rem is banned.
- **The pattern** (`hooks/useNarrowerThanText.ts`):
  - **Stacking or hiding by width:** `const { ref, narrow } = useNarrowerThanText<HTMLDivElement>(17)`. Put `ref` and `data-narrow={narrow || undefined}` on the element whose width decides, name it with a group (`group/vs`), and write the narrow layout as `group-data-[narrow]/vs:…`. `narrow` is "this element's content box is narrower than 17rem of text as this phone draws it", the test a `@max-[17rem]` query meant. References: Book Cricket's `Scorecard` (`BookCricket.tsx:226-239`), `NameSheet` (`NameSheet.tsx:16`, `:37-42`), `GameRow` (`GameRow.tsx:41`, `:52`), `PlaySection`, `HangOut` (`HangOut.tsx:65-79`), and `GameShell`'s header, which inverts it as `data-wide` (`GameShell.tsx:43-49`).
  - **Words that belong to a drawing:** `const { ref, textScale } = useTextScale<HTMLDivElement>()` on the drawing, `style={{ "--unzoom": 1 / textScale } as CSSProperties}`, and each size as `text-[length:calc(<size>*var(--unzoom,1))]`, so Android's zoom is undone and the words stay the drawing's size. A ring or box sized in `em` round such a word is grown back with `/var(--unzoom,1)`. References: `Book.tsx:46-57`, `:80`, `:92`, and Hang out's ticket and note (`HangOut.tsx:79`, `:109-127`). Wave 2 uses it for the Petals keys, blanks and finish word strip (§8.2).
  - **A fit measured from the words themselves:** `useMeasured(measure)` with `contentWidth(el)`, as `MastName` (`home/Masthead.tsx:37-70`) fits the partner's name. Reach for it only where a stack or `--unzoom` can't do (R-42).
- **The text-zoom event.** When the phone's font size changes with the app open, the activity is kept (the manifest's `configChanges` includes `fontScale`), `MainActivity.onConfigurationChanged` (`:65-72`) sets the new text zoom and dispatches `campuscrush:textzoom` (`TEXT_ZOOM_EVENT`). Every `useMeasured` measurer measures again on it, on a window resize, and when a hidden 1rem probe changes size, because a larger text size doesn't resize the boxes they watch. Nothing to wire: the hooks listen. Never add a ResizeObserver of your own for this.
- **Tests.** `layOut(width, rootPx)` and `afterLayout()` from `test/layout.ts` give every element `width` px of content box and the root `rootPx` (32 for Android's 200%). Model: `GameShell.test.tsx` "has room beside the name on a 360px phone at normal text, and not at Android's 200% text" (`layOut(332)` vs `layOut(332, 32)`); `BookCricket.test.tsx` "at large text"; `Masthead.test.tsx` (the `TEXT_ZOOM_EVENT` refit). `test/setup.ts` resets the root font size after every test.

**Reduced motion goes through one switch.** `lib/reducedMotion.ts` (`followReducedMotion`, called once in `main.tsx` before the first render) is the only writer of framer's `prefersReducedMotion` and of `data-reduced-motion` on `<html>`. In the app it reads Android's "Remove animations" from the shell (`window.CampusCrushMotion.reduceMotion()`, `MotionSetting.java`), because the WebView's media query only reads it as the app starts, and re-reads it on `campuscrush:motion`; elsewhere it follows `prefers-reduced-motion`. So a screen reads it only through framer's `useReducedMotion()` (and `MotionConfig`), and CSS only through the `motion-reduce:` variant (§3.4). A screen keeps what it read when it appeared; the next one follows a change. Tests keep mocking `useReducedMotion` as `StonePaperScissors.test.tsx:10-25` does.

**Full-screen game screens and the status bar.** The app draws edge to edge under a see-through status bar. `StatusBarScrim` (`components/layout/StatusBarScrim.tsx`, `z-34`, `env(safe-area-inset-top)` tall) keeps a strip of the page's board behind it: `MobileFrame` lays one for every screen and `DuoLayout` lays one in the Duo's colour (`pages/duo/DuoLayout.tsx:167`). A Wave 2 screen renders inside `DuoLayout` under `GameShell`, whose header already pads `pt-[max(0.25rem,env(safe-area-inset-top))]` (`GameShell.tsx:49`). So it adds no scrim and no top inset of its own, and nothing of its own goes above `z-30` at the top of the page.

**Android Back.** Back (the button or the edge swipe) is offered to the page first as a cancelable `campuscrush:back` event (`hooks/useAppBack.ts`, `MainActivity` `BackThroughTheApp`). A screen that leaves with its own motion takes it with `useAppBack`, as `GameCover` does to fly its drawing home (`GameCover.tsx:248-253`). Nobody takes it, and it is history Back, which lands where the × would (`useBackNavigation`). Wave 2's game screens take nothing: Back from a game is the ×. That includes Rough Sketch's pad, where an unsent drawing is lost as it is on × (OQ-4, default A).

---

## 4. The game screen anatomy (all five)

The five screens share one skeleton. §5–§9 give each one's values.

### 4.1 Skeleton

```tsx
export function TicTacToe({ duo, partner, me, presence, live, onClose, onTalk, unseen }: ActivityScreenProps) {
  const reduce = useReducedMotion() === true;
  const { clock } = useApp();
  const { run, error, limit, busy, answer, end, restart } = useRun(duo, KIND, { unseen });
  const turn = useTurnMove(run, answer);           // board games only
  const left = useSteppedAway(live, run?.id);
  const once = useOneAtATime();                    // Petals and Rough Sketch sends
  const leave = useLeave(end, onClose);
  const talk = useTalk(duo.id, onTalk);
  // first sight of a run, the hold (§4.2) …
  if (!run) return shell(<RunOpening error={error} limit={limit} onRetry={restart} />);
  // phase from the server's run …
  return shell(
    <div className="flex flex-1 flex-col">
      <p className="sr-only" aria-live="polite">{announcement}</p>
      {/* play: legend, board, turn line, action block — or GameFinish */}
    </div>,
    { onEnd: run.status === "completed" ? undefined : leave, aside },
  );
}
```

### 4.2 Phases, first sight and the hold

- **Phases** come from the run: `run.status === "completed"` → `run.ended ? "ended" : "finish"`; otherwise from `turn`, roles and presence. Never from a null winner.
- **First sight.** `if (run && run.id !== opened)` resets local state in render: `opened`, `wasOpen = run.status !== "completed"`, `holding = false`.
- **The hold (FD-1).** When a run this screen saw open becomes completed and not ended, with motion on, the play layout stays for `FINISH_HOLD_MS` (1000 ms, G-4) before the finish, as BC does with its own constant (`:110-114`, `:152`). The last mark and the winning line ink during it. With reduced motion, or on first sight of a completed run (reload, unseen finish), the finish shows at once. During the hold: no ⋯ menu (the run is completed), the turn line is empty (`turn: null`), the pill is disabled, and the live region holds the last move line. The hold applies to Tic-tac-toe, Dots & Boxes, Drop Four and Petals. Rough Sketch goes straight to its finish (nothing on its sheet moves at the end).
- **Stale picks.** A pick is keyed to the run and the move count (`useTurnMove`), so a move from another device or a lost response clears it (SC8). Petals' offer pick, Rough Sketch's draft guess and its unsent drawing have their own keys (§8, §9).

### 4.3 Board frame and targets

- **Frame** (the prototype's `.board`, 342):

  ```
  on-paper relative mx-auto mt-5 aspect-square w-[min(300px,calc(100%-2rem))] -rotate-[0.6deg] overflow-hidden rounded-[6px] bg-paper card-shadow
  ```

  Drop Four uses `w-[min(340px,calc(100%-2rem))] aspect-[336/344]`.
- **The drawing** is one `<svg viewBox="…">` filling the frame, with the default `preserveAspectRatio` (SC14).
- **Targets** are real buttons, or SVG `role="button"` where a target isn't a rectangle (Dots & Boxes). Each is named and focusable, with `aria-pressed` for the pick. A target that can't take a move (taken, drawn, full, or not your move) is `aria-disabled="true"`, stays focusable (roving), and its activation does nothing. While `busy`, activations are dropped without changing `aria-disabled`, so nothing flickers.
- **Activation** is one stable function, `onActivate(index)`, made with `useCallback` or `useStableCallback` (`hooks/useStableCallback.ts:8`): if the target can take a move and nothing is in flight, `turn.tap(index)`.
- **Focus.** HTML targets use `outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring`. Inside `.on-paper`, `--ring` is `333 98% 36%` (6.03:1 on paper). SVG targets draw their own focus stroke (§6).
- **The group** is `role="group" aria-label="The board"`.

### 4.4 The turn line

Under the board, from the prototype's `.turnline` (344–346):

```tsx
<p className="mx-5 mt-[18px] min-h-[3.25rem] text-balance text-center">
  <span className={cn("block font-title text-[1.0625rem] leading-snug", run.turn === "me" && "text-primary-ink")}>{heading}</span>
  {detail && (
    <span className="mt-1.5 flex items-center justify-center gap-[7px] text-[0.875rem] text-muted-foreground">
      <i aria-hidden className={cn("h-2 w-2 shrink-0 rounded-full", live ? "bg-success" : "bg-muted-foreground")} />
      {detail}
    </span>
  )}
</p>
```

`min-h-[3.25rem]` keeps two lines' room, so nothing below jumps when the detail comes and goes. The dot is mor only while the partner is in this game (`live`).

### 4.5 The action block

`<div className="mt-auto px-4 pt-6"><Problem error={error} />{pill}</div>`, as SPS `:277-293`.
- The board games' confirm pill (FD-11) shows in every play phase, the Wave 1 precedent (SPS's Lock in, BC's Open the book): `cn(PILL, "bg-primary text-ink tap disabled:opacity-45")`, `disabled={run.turn !== "me" || turn.picked === null || busy}`.
- `Problem` renders in every phase, so a failed send, End game or refresh is always plain centred text (SC2, SC3). It is never inside a ring or border box.

### 4.6 The live region

- One `<p className="sr-only" aria-live="polite">`, the first child of the column, from the first render, empty until something lands (SC9).
- It holds, in priority:
  1. the ended line (`GAME_ENDED`);
  2. in the finish, the finish heading, prefixed by the last move line when there was no hold (reduced motion);
  3. the newest move line this screen saw arrive (`turn.latest`, or the newest guess);
  4. otherwise `""`.
- Every sentence is unique within a game, so a repeat is still read (BC's rule, `ballSaid`, `lib/games/cricket.ts:50`).

### 4.7 Finish and ended

- **Finished** (`!run.ended`): `GameFinish` with `runId={run.id}`, `finish={<builder>}`, `at={run.completedAt ?? run.updatedAt}`, `error`, `reduce`, `onAgain={restart}`, `onTalk={() => talk(starterFor(run, partner.name))}`, `onDone={onClose}`, `top`, `children` (per screen).
- **Ended**: the same with `finish={null}`. "This game was ended. It won't count.", no stub, no menu, no pick, no "Your move." (Rulings 22, 34).
- Compact finish drawings (`children`) are `aria-hidden`: the heading and the stub say the result, and the live region said the moves.
- **Unseen finish (Ruling 31):** with `unseen` set, `useRun` starts nothing and shows that run. The screen lands on the finish with no hold; `GameFinish` marks it seen; Rematch (`restart`) goes to the cover.
- **Ended as you moved** (every screen, FD-13): your send resolves `null` with "This activity has finished." (`backend/app/modules/activities/service.py:413`, 409 `run_closed`); then the run arrives completed and ended → the ended finish. The error clears by itself (`answered` is true for a completed run, `useRun.ts:103-110`).

### 4.8 Keyboard

- Grids use `useRovingFocus` with `gridStep` or a game's own `Step`.
- Enter and Space on a native `<button>` fire `click`, which is `onActivate`. Ruling 27 then follows from `tap`: the first press picks, the second on the picked target confirms.
- SVG targets handle `keydown` for Enter and Space themselves, with `preventDefault` on Space (R-28).
- Radio groups (the Petals offers) use `moveRadio` (`gameHooks.ts:67-82`).
- One tab stop per group.

### 4.9 Responsive checks

Each screen is checked at 390 × 844, 320 × 568 and 200% text: the root at 200% in Edge, and Android's text size where a device is available (§3.9, §11). Nothing overlaps, nothing splits mid-word, and nothing scrolls sideways. Vertical scrolling is allowed, and expected at 320 × 568 on the finish and on Rough Sketch's guess screen.

| Mechanism | Where |
|---|---|
| `useNarrowerThanText(19)` → `data-wide` on the header (`group-data-[wide]/shell:`) | `GameShell` moves the `aside` under the title when the header is narrower than 19rem of text as drawn (EXISTING, `:43-49`, `:56-62`, `:82-86`) |
| `useNarrowerThanText(17)` → `data-narrow`, `group-data-[narrow]/vs:hidden` | Dots & Boxes `vs` photos (§6) |
| `cqw` widths, with sizes `calc(…*var(--unzoom,1))` under `useTextScale()` | Petals keys, blanks and the finish word strip (§8) |
| `flex flex-wrap` with `flex-auto whitespace-nowrap` | Rough Sketch's Clear / Send it row (the `GameShell` confirm pattern, `:16-18`) |
| `clamp()` / `min()` in px, vw or cqw | display type, boards, keys |

No breakpoint is a rem container query. Measured against text as drawn, 17rem is 272 px at 100% and 544 px at 200%, in Edge and on Android alike; a rem container query would read 272 px on Android at any text size (§3.9).

### 4.10 Performance (R-30, R-31; [02 §11](02-architecture.md#11-performance))

- Every move re-renders the Duo subtree: `useRun` reads `duo.runs`, and `DuoLayout`'s `activityKey` marks seen on each status flip (`DuoLayout.tsx:86-91`). So:
  - Boards are `memo`. Each cell, line, hole or key is its own `memo` component with primitive props (owner, picked, tab stop, disabled) and the one stable `onActivate`. A move re-renders 1–3 of them.
  - Derived arrays (`board`, `boxes`, `columns` by owner) are made with `useMemo` on the run.
- No `useSize` or `ResizeObserver` per cell: boards are fixed `viewBox`es. Only the three Petals offers measure (`useSize`), as SPS's throws do.
- No framer element around each `InkPath`. Fades on a few dozen elements (initials, disc fills) use `motion.text` / `motion.circle` with `initial={false}`. They animate only on a change while mounted, so a reload paints at once.
- Keep `FinishStub`'s deferred render (`gameParts.tsx:180-182`).
- Payloads: a single run is ≤ 5 KB for the boards and ≤ 20 KB for a drawing. A screen never refetches a run it holds. Rough Sketch refreshes only `hasDrawing && strokes === null`, once per run id (AD-6, §9).

### 4.11 The screen test harness

- Mock `./useRun` as `StonePaperScissors.test.tsx:16-25` does, with `refresh` added: `vi.mock("./useRun", () => ({ useRun: () => ({ ...handle, answer, end, restart, refresh }) }))`.
- Mock `@/state/useApp` as `useApp: () => ({ setStarter, clock: NOW })`.
- Hoist the `useReducedMotion` flag: `true` by default, `false` for SC5 and SC6.
- Count ink by spying `Element.prototype.animate` and keeping only calls whose keyframes contain `strokeDashoffset` (R-29). If framer's opacity tweens reach the spy (U-1), that filter leaves them out; don't weaken the assertion.
- `COMPLETED_AT = Date.parse("2026-11-21T18:00:00Z")`. Every stub line is computed: `` `${stubLine} · ${formatShortDate(COMPLETED_AT).replace(/ /g, " ")}` ``.
- `NOW = Date.parse("2026-11-21T20:00:00Z")`. A move "4 minutes ago" is `NOW − 240_000`.

---

## 5. W2-03 — Tic-tac-toe

### 5.1 Purpose and layout

A minute-long game, live across a table or one move at a time across a night (01 §4.2). There is no prototype screen. It follows the Dots & Boxes screen (prototype 1103–1118, CSS 341–354) with the `mk-ttt` drawing (567–572).

From the top:
1. Header: "Tic-tac-toe"; `aside` "You're X" / "You're O" (`markLine(run.mark)`); ⋯ while open.
2. The legend, SPS's `Tally` markup (`:303-314`) with marks instead of numbers: `You` + `<b>X</b>` in `text-primary-ink`, then the partner's name (`truncate`) + `<b>O</b>` in `text-foreground` (letters per `run.mark`).
3. The board (§4.3 frame, 300 px).
4. The turn line: `turnLine(run, {partnerName: partner.name, live, left, now: clock})`.
5. The action block: "Play here".

### 5.2 The board (`boards/TicTacToeBoard.tsx`), FD-7

| Element | Spec (viewBox `0 0 300 300`) |
|---|---|
| Paper | `GraphPaper` at `size={300}` (8-unit grid, `RULE` at 0.7) |
| Grid | Four hand-drawn `INK` strokes, width 4, round caps. They follow `mk-ttt` 569's gentle bows, scaled: verticals near x = 100 and 200, horizontals near y = 100 and 200, each from 16 to 284, bowing ≤ 6 units mid-span. Drawn, never animated. |
| Cell `c` | Column `c % 3`, row `⌊c / 3⌋`, centre `(50 + 100·col, 50 + 100·row)` |
| X | One `InkPath`: two strokes ±26 units from the centre on both diagonals, width 8, the X player's pen |
| O | One `InkPath`: a ring of radius 27 that stops ~20° short of closing (as `mk-ttt` 571), width 7, the O player's pen |
| Pens | Your mark in `YOU`, theirs in `THEM`, whichever letter you are |
| Pick | The viewer's mark, dashed (`strokeDasharray="8 9"`), width 5, `YOU` at full opacity, plain `<path>`. Shown only on the picked empty cell. |
| Winning line | One `InkPath`, the winner's pen, width 9, from the first cell centre to the last, extended 30 units past each end; `delay` 0.16 s |
| Targets | Nine `<button>`s in a `grid grid-cols-3` laid `absolute inset-0` over the svg, each 1/3 × 1/3 of the frame |

Each cell button has `aria-label={cellName(c, run.board[c], run.mark, partner.name)}`, `aria-pressed={turn.picked === c}` and `aria-disabled` when taken or not your move. It is named; the svg is `aria-hidden`.

### 5.3 States

| State | What shows | Words (Kavya) | Motion | Reduced |
|---|---|---|---|---|
| Opening | `RunOpening` | "Opening the game…"; error + Try again | ruled lines (`GameLoading`) | static lines |
| Fresh, you're X | empty board | "Your move." / "You go first. Kavya sees your move next time they're here." (away) | — | — |
| Fresh, you're O | empty board, pill disabled | "Kavya's move." / "Kavya hasn't played yet. They go first." (away), "Kavya is choosing…" (live) | — | — |
| Your move | targets live | "Your move." + detail per §2.9 | — | — |
| Picked | dashed mark on the cell; pill enabled | — | none (a pick is instant) | — |
| Sending | the dashed mark stays; pill disabled (`busy`) | — | — | — |
| Your move landed | your mark inks; the pick goes | "You took the top left corner." (live region) | `InkPath` 160 ms | drawn at once |
| Their move, live | targets `aria-disabled` | "Kavya's move." / "Kavya is choosing…" | — | — |
| Their move, away | as above | "Your move is in." / "Kavya plays theirs whenever they're next here." | — | — |
| Stepped away | as above | "Kavya stepped away." / "The game is saved." | — | — |
| Their move landed (live) | their mark inks | "Kavya took the middle." | `InkPath` 160 ms | drawn |
| Reload | everything drawn | as the phase says | none | none |
| Error | `Problem` above the pill | the server's words | — | — |
| Win seen live | last mark inks, then the line; held 1000 ms | the last move line | mark 0–160 ms, line 160–320 ms | straight to the finish |
| Finished | `GameFinish`, `top` = legend, `children` = the final board at `w-[min(200px,calc(100%-2rem))]`, drawn, `aria-hidden` | `scoredFinish("tic_tac_toe", run.winner, null, partner.name)`: "You take it." / "Kavya takes it." / "Nobody takes it."; stub "You won" / "Kavya won" / "A draw"; line "Tic-tac-toe · <day>" | heading `INK` | no motion |
| Ended | `GameFinish finish={null}` | "This game was ended. It won't count." | — | — |

### 5.4 Words (`lib/games/ttt.ts`)

| Function | Values |
|---|---|
| `TTT_PLACES` | "the top left corner", "the top middle", "the top right corner", "the middle left", "the middle", "the middle right", "the bottom left corner", "the bottom middle", "the bottom right corner" |
| `cellName(cell, owner, mark, partnerName)` | `(4, null, "x", "Kavya")` → "Row 2, column 2, empty"; `(0, "me", "x", …)` → "Row 1, column 1, your X"; `(2, "them", "x", "Kavya")` → "Row 1, column 3, Kavya's O" |
| `tttMoveLine(move, mark, partnerName)` | `({by: "them", at: 4, madeAt: 0}, "x", "Kavya")` → "Kavya took the middle."; `({by: "me", at: 0, …}, "x", …)` → "You took the top left corner." |
| `markLine(mark)` (FD-2) | `"x"` → "You're X"; `"o"` → "You're O" |
| `tttMoment(run, partnerName)` | winner me → `{title: "You took it, three in a line", detail: "You played X"}`; them → `{title: "Kavya took it, three in a line", detail: "You played X"}`; draw → `{title: "A draw, every square taken", detail: "You played X"}` (detail is the viewer's mark); winner null → the placeholder |

### 5.5 Accessibility, responsive, performance

- **Roles:** `role="group" aria-label="The board"`; nine named buttons; the aside and legend are plain text.
- **Keyboard:** `useRovingFocus(9, gridStep(3, 9), turn.picked ?? 0)`; Enter or Space picks, again confirms.
- **Live region:** `tttMoveLine(turn.latest, run.mark, partner.name)`, then the finish heading.
- **Responsive:**
  - At 320 the board is 288 px (cells 96 px).
  - At 200% the aside moves under the title; the legend's name truncates; the turn line wraps.
  - Board text: none.
- **Performance:** nine `memo` cells, each with two `InkPath`s, plus one winning line.

### 5.6 Tests

`lib/games/ttt.test.ts`: the §5.4 table.

`TicTacToe.test.tsx`:

| SC | Values |
|---|---|
| SC1 | no run, no error → "Opening the game…"; no run + error "Couldn't connect." → `role="alert"` with it; Try again → `restart` |
| SC2 | phase "your move": cell 4, Play here, `answer` resolves `null` with `error` set → the alert is a `<p>` with `text-center`, inside no `ring-*` / `border` box |
| SC3 | phases "your move", "their move": `end` resolves `null` with an error → alert, screen stays; `end` resolves a run → `onClose` |
| SC4 | completed run → no "Game menu" button; the finish heading shows |
| SC5 | moves `[me 0, them 4]`, `mark: "x"` → cell 1 "Row 1, column 1, your X", cell 5 "Row 2, column 2, Kavya's O"; no cell `aria-pressed`; no `strokeDashoffset` animate call (reduce off) |
| SC6 | rerender with one more move (them at 8) → exactly one `strokeDashoffset` call |
| SC7 | after picking 4: two quick Play here clicks → `answer` once; three quick taps on cell 4 → `answer` once |
| SC8 | two moves, pick cell 0; rerender with three moves (the third yours at 8, from another device) → no cell pressed, Play here disabled, `answer` not called |
| SC9 | live region present and empty at first render; after Kavya's move at 4 → "Kavya took the middle."; after the finish (`winner: "them"`) → "Kavya takes it." |
| SC10 | focus cell 0, ArrowRight → cell 1, ArrowDown → cell 4, one `tabIndex=0`; Enter → cell 4 `aria-pressed="true"`; Enter again → `answer("m3", {type: "move", at: 4})` with two moves made |
| SC11 | the §2.9 turnLine rows, rendered |
| SC12 | your marks on 0, 1, 2, server `winner: "them"`, `line: [3, 4, 5]` → "Kavya takes it." |
| SC13 | win → "You take it.", stub "You won", line `"Tic-tac-toe · " + day`; draw → "Nobody takes it.", "A draw"; Rematch → `restart`; Talk about it → `onTalk` (`setStarter` not called, starter `null`); Back to games → `onClose`; ended → "This game was ended. It won't count.", no stub, no "Your move." |
| SC14 | no element has `preserveAspectRatio="none"` |
| SC15 | tap 4 → 4 pressed; tap 0 → 0 pressed, 4 not; tap 0 → `answer("m3", {type: "move", at: 0})` |
| Ended as you moved | Play here → `answer` resolves `null`, error "This activity has finished."; the run arrives completed, `ended: true`, `winner: null`, `turn: null` → "This game was ended. It won't count.", no cell pressed, no Play here, no ⋯, no "Your move." |
| Hold | fake timers, reduce off: the run goes completed with a win → the board stays and the line inks; after `FINISH_HOLD_MS` (1000 ms) the finish heading shows. Reduce on → the finish at once. |
| Aside | `mark: "o"` → "You're O" in the header |

---

## 6. W2-05 — Dots & Boxes

### 6.1 Purpose and layout

A slow, sly desk game: close a box and go again (01 §4.3). The prototype screen is 1103–1118, CSS 341–354, board `bd-dots` 661–679, states 1187–1223.

From the top:
1. Header: "Dots & Boxes", no `aside` (FD-2: the `vs` block carries the score); ⋯ while open.
2. **`vs` block** (`.vs` 347–354), `group/vs mx-5 mt-1.5 flex items-center justify-between`, with `const vs = useNarrowerThanText<HTMLDivElement>(17)`, `ref={vs.ref}` and `data-narrow={vs.narrow || undefined}` on it (§3.9):
   - Your side: a 34 px round `Photo` of `me.photo` (`frameClassName="h-full w-full rounded-full"`, wrapped in a 34 px span with `outline outline-[1.5px] outline-offset-2 outline-border`), then `run.score.mine` in `font-shout text-[1.6rem] leading-none text-primary-ink` over "You" (`text-[0.8125rem] font-semibold text-muted-foreground`).
   - Their side, mirrored (`flex-row-reverse text-right`): `partner.photo`, `run.score.theirs` in `text-foreground`, and the name `truncate`.
   - Photos hide with `group-data-[narrow]/vs:hidden`, never a `@max-[17rem]` container query.
   - Don't reuse `Portrait` (`ActivityShell.tsx:122-141`): its `ring-white` isn't the board's.
3. The board (§4.3 frame, 300 px).
4. The turn line: `dotsTurnLine(run, opts)`.
5. The action block: "Draw this line".

### 6.2 The board (`boards/DotsBoard.tsx`), prototype 661–679

| Element | Spec (viewBox `0 0 300 300`) |
|---|---|
| Paper | `GraphPaper` `size={300}` (§2.12) |
| Dots | 25 circles r 5, `INK`, at `(42 + 54c, 42 + 54r)`, c and r 0–4 |
| Lines | 40 `InkPath`s, width 5, round caps, owner's pen; `d = linePath(line)`: across `h(r,c) = 4r + c` → `M(42+54c) (42+54r)H(96+54c)`; down `v(r,c) = 20 + 5r + c` → `M(42+54c) (42+54r)V(96+54r)` |
| Box initials | 16 `motion.text`, `className="font-shout"`, `fontSize={30}`, `textAnchor="middle"` at `(69 + 54c, 80 + 54r)`. Mine `YOU_LETTERS`, theirs `INK`, from `initialsOf(me.name, partner.name)`. `initial={false}`, `animate={{opacity: owner ? 1 : 0}}`, `transition={reduce ? {duration: 0} : {...INK, delay: INK.duration}}` |
| Pick | Plain `<path>` along the picked line, `YOU`, width 3, `strokeDasharray="6 8"`, round caps, **opacity 1** (R-25: 3.30:1; the prototype's 0.6 is below 3:1) |
| Targets | 40 `<polygon role="button">` diamonds, `points={lineTarget(line)}`, `fill="transparent"` (so they take pointer events), `stroke="none"` |
| Focus stroke | On `:focus-visible`, the diamond's outline: `outline-hidden focus-visible:[stroke:hsl(var(--ring))] focus-visible:[stroke-width:2]` (6.03:1 on paper; R-28) |

Each diamond:
- `tabIndex={roving.tabIndex(line)}`, `aria-label={lineName(line, run.lines[line], partner.name)}`, `aria-pressed={turn.picked === line}`;
- `aria-disabled` when drawn or not your move;
- `onClick={() => onActivate(line)}`;
- `onKeyDown`: Enter or Space → `preventDefault()` then `onActivate(line)`; arrows → `roving.onKeyDown(line)`.

The diamonds tile the board without overlapping: each reaches the two neighbouring box centres, 27 units either side.

### 6.3 States

As §5.3, with these differences:

| State | Words | Motion |
|---|---|---|
| Your move | `dotsTurnLine`: me + live → "Your move." / "Close a box and you go again."; me + away → turnLine's away lines | — |
| Your extra turn | "Go again." / "You closed a box." | the line inks 0–160 ms, its initial fades in 160–320 ms; your count updates at once |
| Their extra turn | live: "Kavya goes again." / "Kavya closed a box."; away: "Kavya goes again." / "Kavya closed a box. They go again whenever they're next here." | as above, in their pen |
| Picked | the dashed rani line; "Draw this line" enabled | none |
| A line landed | "Kavya drew the line between dot 6 and dot 7." | line 160 ms |
| Last box seen live | the line inks, the initial fades in, held 1000 ms | as above |
| Finished | `scoredFinish("dots_and_boxes", run.winner, run.score, partner.name)`: "You take it." + "Dots & Boxes · 9 to 7 · <day>"; 8–8 → "Nobody takes it." / "A draw" / "Dots & Boxes · 8 to 8" (OQ-1). `top` = the `vs` block; `children` = the final board at 200 px, `aria-hidden`. | heading `INK` |

### 6.4 Words (`lib/games/dots.ts`)

| Function | Values |
|---|---|
| `lineDots(line)` | 1-based dot numbers, row by row of five: `lineDots(4)` → `[6, 7]`; `lineDots(20)` → `[1, 6]` |
| `linePath(line)` | `linePath(0)` → `"M42 42H96"`; `linePath(20)` → `"M42 42V96"` |
| `lineName(line, owner, partnerName)` | `(4, null, "Kavya")` → "Line between dot 6 and dot 7"; `"me"` → "…, yours"; `"them"` → "…, Kavya's" |
| `lineTarget(line)` | `lineTarget(0)` → `"42,42 69,15 96,42 69,69"`; `lineTarget(20)` → `"42,42 69,69 42,96 15,69"` |
| `dotsStep(line, key)` | `(0, "ArrowRight")` → 1; `(3, "ArrowRight")` → null; `(0, "ArrowDown")` → 20; `(20, "ArrowRight")` → 21; `(24, "ArrowDown")` → 7; `(4, "ArrowUp")` → 20; `(20, "ArrowUp")` → 0; `(19, "ArrowDown")` → null |
| `dotsMoveLine(move, partnerName, last)` | "Kavya drew the line between dot 6 and dot 7." / "You drew the line between dot 6 and dot 7."; one box → "Kavya closed a box and goes again." / "You closed a box and go again."; two → "You closed two boxes and go again." / "Kavya closed two boxes and goes again."; the last move → "Kavya closed the last box." / "You closed the last two boxes." |
| `dotsTurnLine(run, opts)` | your move after your box → `{heading: "Go again.", detail: "You closed a box."}`; your move otherwise → `turnLine`, with an empty detail replaced by "Close a box and you go again."; theirs after their box, live → `{"Kavya goes again.", "Kavya closed a box."}`, away → `{"Kavya goes again.", "Kavya closed a box. They go again whenever they're next here."}`; turn `null` → `{"", ""}` |
| `dotsMoment(run, partnerName)` | `{title: "You took it, 9 to 7", detail: "All sixteen boxes closed"}`; them → "Kavya took it, 9 to 7"; draw → "A draw, 8 to 8"; winner null → the placeholder |

`dotsStep` keys: Left and Right move along the same row of lines. Down from an across line goes to the down line at its left dot; from a down line, to the across line leaving its lower dot (the row's last across line for the rightmost column). Up mirrors Down. Off the board → `null`.

### 6.5 Accessibility, responsive, performance

- **Roles:** the svg is `role="group" aria-label="The board"`, holding 40 named SVG buttons. Dots, lines and initials are `aria-hidden`; the button names carry ownership.
- **Keyboard:** `useRovingFocus(40, dotsStep, turn.picked ?? 0)`.
- **Live region:** `dotsMoveLine(turn.latest, partner.name, run.status === "completed")`, then the finish heading.
- **Responsive:**
  - At 320 the board is 288 px and each diamond spans 51.8 px.
  - When the `vs` block is narrower than 17rem of text as drawn (200% in Edge or on Android, or a narrow phone) the photos hide and the counts stay. Test it with `layOut(…, 32)` (§3.9).
  - Initials are 30 units at any text size.
- **Performance:** 40 `memo` lines and 40 `memo` targets keyed on (owner, picked, tab stop); 16 `motion.text` initials.

### 6.6 Tests

`lib/games/dots.test.ts`: the §6.4 table.

`DotsAndBoxes.test.tsx`:

| SC | Values |
|---|---|
| SC1, SC4, SC14 | as §5.6 |
| SC2 | "your move", including an extra turn |
| SC3 | "your move", "their move" |
| SC5 | drawn lines' names ("…, yours", "…, Kavya's") and box initials restored; no `strokeDashoffset` call |
| SC6 | one new line that closes a box → exactly one `strokeDashoffset` call |
| SC7 | the pill, and a triple tap on line 4 → `answer` once |
| SC8 | pick line 4; rerender where your extra turn was played from another device → no line pressed, "Draw this line" disabled |
| SC9 | "Kavya closed a box and goes again.", then "You take it." |
| SC10 | lines via `dotsStep`; Enter picks, Enter again sends; Space doesn't scroll (`defaultPrevented`) |
| SC11 | §2.9's lines plus the `dotsTurnLine` ones |
| SC12 | boxes drawn yours but server `winner: "them"` → "Kavya takes it." |
| SC13 | "You take it." / "You won" / `"Dots & Boxes · 9 to 7 · " + day` |
| SC15 | lines 4 then 20 |
| Ended as you moved, hold | as §5.6 |
| "gives every line a padded target" | each of the 40 diamonds spans 54 units along and across its line (≥ 51 px at 288 px); every box's four quarter points (halfway from its centre to each side) fall in exactly one diamond |
| "draws the pick dashed at full opacity" | the pick path has `stroke-dasharray="6 8"` and no `opacity` below 1 |

---

## 7. W2-07 — Drop Four

### 7.1 Purpose and layout

Four in a line, the quick competitive one (01 §4.4). There is no prototype screen. It follows the Dots & Boxes screen (1103–1118) with the `mk-four` drawing (585–592).

From the top:
1. Header: "Drop Four", no `aside` (FD-2); ⋯ while open.
2. The legend (as §5.1):
   - `You` + `<b>{initials.mine}</b>` in `text-primary-ink`, then the partner's name (`truncate`) + `<b>{initials.theirs}</b>` in `text-foreground`;
   - when `initials.mine === "You"`, your side shows "You" once.
3. The board: frame `w-[min(340px,calc(100%-2rem))] aspect-[336/344]`, so columns reach 48.6 px at 390.
4. The turn line: `turnLine`.
5. The action block: "Drop it".

### 7.2 The board (`boards/DropFourBoard.tsx`), FD-7

`FOUR_BOARD = {width: 336, height: 344, pitch: 48, hole: 19, disc: 17, strip: 56}`, named in the board file.

| Element | Spec (viewBox `0 0 336 344`) |
|---|---|
| Paper | plain `PAPER` (`mk-four` is plain blush) |
| Holes | 42 printed rings, `MUTED`, width 2, r 19, centre `(24 + 48c, 320 − 48r)`, row 0 at the bottom |
| Disc ring | 42 `InkPath`s, r 19 circle path, width 3, owner's pen (`THEM` while empty); `drawn` when owned |
| Disc fill | 42 `motion.circle` r 17, `fill` the owner's pen, `initial={false}`, `animate={{opacity: owner ? 1 : 0}}`, `transition={reduce ? {duration: 0} : INK}` |
| Disc initial | 42 `motion.text`, `className="font-shout"`, `fontSize={20}`, centred, baseline `y + 7`; `INK` on your rani disc (5.10), `PAPER` on their ink disc (16.85); fades with the fill (Ruling 29) |
| Ghost | over the picked column in the strip: a `YOU` disc r 17 at `(24 + 48c, 36)`, full opacity, plus `mk-four` 591's three ticks (`YOU`, width 3, round caps) at x −12, 0, +12 from y 4 to 12; plain shapes |
| Winning line | one `InkPath`, the winner's pen, width 8, through the line's first and last disc centres, extended 14 units past each end; `delay` 0.16 s |
| Targets | seven `<button>`s, `absolute inset-0 grid grid-cols-7`, each a full-height column |

Each column button has `aria-label={columnName(c, run.columns[c].length)}`, `aria-pressed={turn.picked === c}`, and `aria-disabled` when full or not your move.

### 7.3 States

As §5.3, with these values:

| State | Words | Motion |
|---|---|---|
| Picked | the ghost over the column; "Drop it" enabled | none |
| A disc landed | "Kavya dropped into column 4." / "You dropped into column 1." | ring 0–160 ms (`InkPath`); fill and initial 0–160 ms on `INK`; no fall (Ruling 29: discs ink in) |
| Four seen live | the disc inks, then the line; held 1000 ms | line 160–320 ms |
| Finished | `scoredFinish("drop_four", run.winner, null, partner.name)`: "You take it." / "Kavya takes it." / "Nobody takes it."; line "Drop Four · <day>". `top` = legend; `children` = the final board at 220 px, `aria-hidden`. | heading `INK` |

### 7.4 Words (`lib/games/dropFour.ts`)

| Function | Values |
|---|---|
| `columnName(column, height)` | `(3, 3)` → "Column 4, 3 free"; `(0, 6)` → "Column 1, full" |
| `dropMoveLine(move, partnerName)` | `({by: "them", at: 3, …}, "Kavya")` → "Kavya dropped into column 4."; yours at 0 → "You dropped into column 1." |
| `dropFourMoment(run, partnerName)` | them, 11 moves → `{title: "Kavya took it, four in a line", detail: "11 discs"}`; me → "You took it, four in a line"; draw → `{title: "A draw, the board full", detail: "42 discs"}`; winner null → the placeholder |

### 7.5 Accessibility, responsive, performance

- **Roles:** `role="group" aria-label="The board"`; seven named column buttons. Discs are `aria-hidden`; the move line and column names carry state.
- **Keyboard:** `useRovingFocus(7, gridStep(7, 7), turn.picked ?? 3)`. Space picks, Space again sends.
- **Responsive:**
  - At 320 the board is 288 px (columns 41.1 px, ≥ 24).
  - Disc initials stay 20 units; "You" fits in a 34-unit disc at 20 units.
  - The legend truncates the name.
- **Performance:** 42 `memo` holes keyed on (owner); a column button's props are (picked, tab stop, disabled).

### 7.6 Tests

`lib/games/dropFour.test.ts`: the §7.4 table.

`DropFour.test.tsx`:

| SC | Values |
|---|---|
| SC1–SC4, SC14 | as §5.6 |
| SC5 | column names and disc initials restored; no `strokeDashoffset` call |
| SC6 | one new disc → exactly one `strokeDashoffset` call |
| SC7 | the pill, and a triple tap on column 3 → `answer` once |
| SC8 | pick column 3; rerender with your move played from another device → nothing picked, "Drop it" disabled |
| SC9 | "Kavya dropped into column 4.", then "Kavya takes it." |
| SC10 | columns via `gridStep(7, 7)`; Space picks, Space again sends |
| SC11 | §2.9's lines |
| SC12 | four of yours across, server `winner: "them"` → "Kavya takes it." |
| SC13 | "You take it." / "You won" / `"Drop Four · " + day`; draw → "Nobody takes it." |
| SC15 | columns 3 then 5 |
| Ended as you moved, hold | as §5.6 |
| "puts an initial on every disc" | each disc's text is its owner's initial from `initialsOf("Shashank", "Kavya")` |

---

## 8. W2-09 — Petals

### 8.1 Purpose and layout

A word game with a daisy (01 §4.5). One of you picks a word, and the other guesses a letter at a time before the petals fall. The guesser's screen is the prototype's 1120–1138 (CSS 356–368, daisy `dz` 687–700). The setter's screens aren't in the prototype; this section specifies them (FD-3, FD-5). Header: "Petals", no `aside`; ⋯ while open.

| Phase | Who | Layout, top to bottom |
|---|---|---|
| Picking a word | setter, `offers !== null` | heading "Pick a word for Kavya."; sub "They'll guess it a letter at a time." (`mx-5 mt-1.5 text-center text-[0.906rem] text-muted-foreground`); three offer cards; action block "Give Kavya this word" |
| Waiting for the word | guesser, `pattern === null` | the daisy with seven petals; the wait line (§4.4 style) |
| Guessing | guesser | the hint line; the daisy; the blanks; the 26 keys; the petals-left line; the action block (`Problem` only) |
| Watching | setter, after the pick | the hint line; the daisy; the blanks (setter form); the keys (read-only); the petals-left line; the wait line |

### 8.2 The parts

**Hint line** (`.hint` 357): `mt-1 text-center text-[0.906rem] text-muted-foreground`. The part after the first " · " is `font-semibold text-foreground`.

**Daisy** (`boards/Daisy.tsx`, prototype `dz` 687–700), viewBox `0 0 190 190`, `w-[min(190px,48vw)] aspect-square mx-auto mt-1`, on the board (not on paper):

| Element | Spec |
|---|---|
| Stem and leaf | prototype 688–689, `hsl(var(--foreground))`, widths 3 and 2.6 |
| Seven petal slots | slot `i` (0–6) on the flower: an ellipse rx 13 ry 25 at `(95, 38)`, rotated `51.4·i` about `(95, 64)`; `PAPER` fill, `INK` stroke 2.6 |
| Centre | circle r 15 at `(95, 64)`, `GOLD`, `INK` stroke 2.6 (prototype 697) |
| Falling | `FALL_ORDER = [3, 6, 1, 5, 2, 4, 0]`: the `n`-th wrong letter takes slot `FALL_ORDER[n−1]` to ground spot `n` |
| Ground spots (cx, cy, rotate) | 1 `(34, 168, 72°)`, 2 `(156, 172, −56°)` (prototype 698–699); 3 `(60, 174, 82°)`, 4 `(130, 174, −80°)`, 5 `(12, 170, 64°)`, 6 `(178, 170, −50°)`, 7 `(96, 176, 88°)`. All stay inside 190 × 190. |
| A fallen petal's pen (FD-9) | the guesser's view: `YOU` outline (the prototype); the setter's view: `INK` (a flower petal lying down) |
| Motion | each slot is a `motion.g` holding two ellipses at the origin, one `INK`-stroked and one with the fallen pen. `animate={{x, y, rotate}}` springs flower pose → ground pose on `SPRING.soft`; the pens cross-fade on `INK`; `initial={false}`; `data-falling` while it moves. Reduced motion: on the ground at once. |

**Blanks** (`.blanks` 360–361):
- `@container mx-4 mt-1.5 flex justify-center gap-[min(10px,1.4cqw)]`, `role="img" aria-label={blanksName(run.pattern)}`. (`@container` is only the `cqw` containment; no breakpoint hangs on it.) It carries `useTextScale()`'s `ref` and `style={{ "--unzoom": 1 / textScale }}` (§3.9).
- Each blank `w-[min(34px,8.4cqw)] h-[42px] border-b-[2.5px] text-center font-shout text-[length:calc(min(32px,8cqw)*var(--unzoom,1))] leading-[1.1]`.
- The guesser's found letters are `text-primary-ink` and fade in on `INK` when seen live. The underline is `border-muted-foreground`.
- A 10-letter word fits a 288 px row: 10 × 24.2 + 9 × 4.0 = 278 px.
- **Setter form (FD-3):** found letters in `text-foreground` (the guesser's pen on the board) with a solid underline. Not-yet-found letters in `text-muted-foreground` with `border-dashed`, so the setter sees their word and watches it fill.

**Keys** (`.keys` 362–367):
- `mx-3 mt-[22px] grid grid-cols-9 gap-[5px]`, `role="group" aria-label="Letters"`; 26 keys, with the 27th cell left empty. The group carries `useTextScale()`'s `ref` and `style={{ "--unzoom": 1 / textScale }}` (§3.9), so Android's 200% text never doubles a 28 px key's letter (R-26).
- Each key is `on-paper bg-paper soft-shadow relative h-11 rounded-[5px] font-title text-[length:calc(15px*var(--unzoom,1))] text-foreground`.
- A hit: the letter `text-primary-ink` (guesser) or `text-foreground` (setter), plus a ring.
- A miss: `bg-muted text-muted-foreground`, plus a strike.
- Each key holds one `aria-hidden` svg, `viewBox="0 0 32 44"`, `pointer-events-none absolute inset-0`, with two `InkPath`s mounted from the start:
  - a ring (an ellipse 20 × 36 centred, width 2): `YOU` in the guesser's view, `THEM` in the setter's. It sits on `--paper`, never on muted (AD-13).
  - a strike: a line across the middle at −24°, `INK`, width 2.
- In the guesser's view the keys are `<button>`s. A key is `aria-disabled` once guessed, outside your turn, and its activation does nothing; letters send on one tap (Ruling 27).
- In the setter's view the keys are non-interactive `<span role="listitem">`s inside `role="list" aria-label="Kavya's letters"`.

**Petals-left line** (`.left` 368): `mt-3.5 text-center text-[0.875rem] text-muted-foreground`, `petalsLeftLine(run.wrong)`.

**Offer cards** (setter):
- `role="radiogroup" aria-label={offersLabel(partner.name)}` ("Words for Kavya"), `mx-4 mt-[22px] flex flex-col gap-3`.
- Each card is a `motion.div` wrapper (dealt on `SPRING.card`, `DEAL_STAGGER` 0.06 s apart, opacity on `INK`; tilts −2°, 1°, −1°). It holds a `<button role="radio" aria-checked tabIndex>`, `relative w-full min-h-[4.5rem] rounded-[0.5rem] bg-paper on-paper px-4 py-3 text-left text-ink soft-shadow tap`.
- Inside: the word in `font-shout text-[clamp(22px,8vw,32px)] leading-none`, then `offerLine(offer)` in `text-[0.8125rem] text-muted-foreground`.
- The checked card gets SPS's ring (§3.7) in `YOU`.
- Arrow keys: `moveRadio(event, offers, picked, setPicked)`.
- Pill `cn(PILL, "bg-primary text-ink tap disabled:opacity-45")`, "Give Kavya this word", sends `answer("word", {type: "word_pick", choice})`.

### 8.3 States

| State | Words (Kavya) | Motion | Reduced |
|---|---|---|---|
| Opening / error | `RunOpening` | ruled lines | static |
| Setter picking | as §8.1; three cards | cards dealt 0–~300 ms; the ring inks 160 ms on a pick | at rest; ring drawn |
| Setter sending | pill disabled (`busy`); the ring stays | — | — |
| Guesser waiting | live: "Kavya is picking your word…"; away: "Kavya hasn't picked your word yet."; stepped away: "Kavya stepped away." / "The game is saved." | — | — |
| The word arrives (guesser, live) | live region "Kavya picked your word." (FD-5); the blanks and keys appear | none (a layout change, no entrance) | — |
| Guessing | hint "Kavya picked a word for you · campus slang, 5 letters"; "All seven petals left" | — | — |
| A hit | "A is in it."; the key's ring inks; the blank's letter fades in | ring 160 ms; letter `INK` | drawn |
| A miss | "No E. Six petals left."; the key strikes and greys; one petal falls | strike 160 ms; petal `SPRING.soft` (~450 ms to rest), pens cross-fade 160 ms | on the ground at once |
| Setter watching | hint "Your word for Kavya · campus slang, 5 letters"; live: "Kavya is guessing…"; away, no guesses: "Kavya hasn't guessed yet." / "They play whenever they're next here."; away after guesses: "Kavya guesses whenever they're next here." | their guesses ink in their pen | drawn |
| Setter sees a guess | "Kavya tried A. It's in your word." / "Kavya tried E. Not in your word." | as hit or miss | — |
| End seen live | the last ring or petal, held 1000 ms | as above | straight to the finish |
| Finished | `petalsFinish(run, partner.name)`; `children` = the word strip | heading `INK` | — |
| Ended | "This game was ended. It won't count." | — | — |

**The finish word strip** (`children`):
- `@container mx-4 mt-5 flex justify-center gap-[min(6px,1.2cqw)]`, `role="img" aria-label={`The word was ${run.word}`}`, with `useTextScale()` as the blanks have it.
- One `on-paper bg-paper soft-shadow` tile per letter, `w-[min(34px,8.4cqw)] h-[42px] rounded-[5px] font-shout text-[length:calc(min(28px,7cqw)*var(--unzoom,1))]`.
- A found letter is ringed in the finder's pen (the guesser: `YOU` if you, `THEM` if Kavya), drawn at mount. An unfound letter is plain `text-muted-foreground`.

### 8.4 Words (`lib/games/petals.ts`)

| Function | Values |
|---|---|
| `petalsLeftLine(wrong)` | 0 "All seven petals left"; 1 "One petal gone, six left"; 2 "Two petals gone, five left"; 3 "Three petals gone, four left"; 4 "Four petals gone, three left"; 5 "Five petals gone, two left"; 6 "Six petals gone, one left"; 7 "No petals left" |
| `hintLine(run, partnerName)` | guesser → "Kavya picked a word for you · campus slang, 5 letters"; setter → "Your word for Kavya · campus slang, 5 letters" |
| `offerLine(offer)` | `{word: "PROXY", hint: "campus slang"}` → "campus slang · 5 letters" |
| `offersLabel(partnerName)` | "Words for Kavya" |
| `pickHeading(partnerName)`, `PICK_DETAIL`, `giveLabel(partnerName)` (FD-5) | "Pick a word for Kavya.", "They'll guess it a letter at a time.", "Give Kavya this word" |
| `wordGivenLine(partnerName)` (FD-5) | "Kavya picked your word." |
| `keyName(letter, guess)` | `("A", {letter: "A", hit: true})` → "A, in the word"; `("E", {…, hit: false})` → "E, not in the word"; `("F", undefined)` → "F" |
| `petalsGuessLine(guess, setter, wrong, partnerName)` | guesser hit → "A is in it."; guesser miss with `wrong` 1 → "No E. Six petals left."; with 6 → "No E. One petal left."; with 7 → "No E. No petals left."; setter hit → "Kavya tried A. It's in your word."; setter miss → "Kavya tried E. Not in your word." |
| `petalsWaitLine(run, {partnerName, live, left})` → `{heading, detail}` | the §8.3 waiting rows, split at the first full stop |
| `daisyName(wrong)` | 0 → "A daisy with all seven petals"; 2 → "A daisy with five petals left and two on the ground"; 7 → "A bare daisy, all seven petals on the ground" |
| `blanksName(pattern)` | `["P", "R", null, "X", null]` → "P R blank X blank" (prototype 1128) |
| `petalsFinish(run, partnerName)` | found, guesser's view → `{heading: "You found it.", stubTitle: "You won", stubLine: "Petals · 3 left"}`; found, setter's view → `{"Kavya found it.", "Kavya won", "Petals · 3 left"}`; petals gone, guesser's view → `{"The petals ran out.", "Kavya won", "Petals"}`; setter's view → `{"Your word held.", "You won", "Petals"}`; ended → `null` |
| `petalsMoment(run, partnerName)` | found → `{title: "Kavya found PROXY", detail: "3 of 7 petals left"}` (the guesser's own view: "You found PROXY"); gone, 9 letters tried → `{title: "The petals ran out on PROXY", detail: "9 letters tried"}` |

"Found" is `run.winner` being the guesser; the server decides (SC12).

### 8.5 Accessibility, responsive, performance

- **Roles:** the offers are `radiogroup` / `radio` with `aria-checked`. The daisy is `role="img"` named by `daisyName`. The blanks are `role="img"` named by `blanksName`. Guesser keys are named buttons; setter keys are list items.
- **Keyboard (guesser), FD-4:** `useRovingFocus(26, petalsStep, 0)`, where `petalsStep(i, key)` returns `key.toUpperCase().charCodeAt(0) − 65` for a single letter A–Z, else `gridStep(9, 26)(i, key)`. Typing E moves focus to E and sends nothing. Enter or Space sends the focused letter (a single action, as a tap is).
- **Live region:** the newest guess line, `wordGivenLine`, then the finish heading.
- **Responsive:**
  - Keys at 320 are 28.4 × 44 px, letters drawn at 15 px at any text size, Android's included (`--unzoom`, R-26).
  - The daisy is 154 px at 320.
  - The blanks and word strip size by `cqw`, drawn at that size on Android too (`--unzoom`).
  - Offer words cap at 32 px in Edge; on Android's 200% they are drawn at up to 64 px and wrap between words inside the full-width card (R-42). `offerLine` wraps at 200%.
  - At 320 × 568 the guessing screen is about 520 px tall; at 200% it scrolls vertically.
- **Performance:**
  - 26 `memo` keys keyed on (guess, tab stop, disabled), each with two `InkPath`s (52 always mounted; R-31).
  - Seven `motion.g` petals.
  - The offer cards use `useSize` (three, as SPS).

### 8.6 Tests

`lib/games/petals.test.ts`: the §8.4 table.

`Petals.test.tsx` (SC15 N/A: letters send on tap):

| SC | Values |
|---|---|
| SC1, SC4, SC14 | as §5.6 |
| SC2 | phases "picking a word" (Give Kavya this word), "guessing" (a key) |
| SC3 | "picking a word", "watching (setter)", "waiting for the word", "guessing" |
| SC5 | setter after the pick: the word shown, no offers; guesser keys read `keyName` values; the daisy shows `7 − wrong` petals on the flower; no `strokeDashoffset` call, no `data-falling` |
| SC6 | a new miss while watching → exactly one `strokeDashoffset` call (that key's strike) and exactly one petal with `data-falling` |
| SC7 | two letters tapped before the first resolves → one `answer`; a double tap on "Give Kavya this word" → one |
| SC8 | offer 1 checked, then the run arrives with the word given from another device → no offers, nothing sent |
| SC9 | guesser: "No E. Six petals left.", then the finish heading; setter: "Kavya tried A. It's in your word." |
| SC10 | offers via `moveRadio` (arrows move focus and the check); letters via `gridStep(9, 26)`, Enter guesses; typing "E" focuses E and calls no `answer` |
| SC11 | setter waiting: live "Kavya is guessing…"; away, no guesses "Kavya hasn't guessed yet. They play whenever they're next here."; away after guesses "Kavya guesses whenever they're next here."; guesser before the word: live "Kavya is picking your word…"; away "Kavya hasn't picked your word yet."; stepped away "Kavya stepped away." / "The game is saved." |
| SC12 | completed with a full `pattern` but server `winner` = the setter (you) → "Your word held." |
| SC13 | `petalsFinish` values, with `" · " + day`; ended → "This game was ended. It won't count." |
| Ended as you moved | a key → `answer` resolves `null`, "This activity has finished."; the run arrives ended → the ended finish, no keys |
| Hold | as §5.6, after the seventh miss |

---

## 9. W2-11 — Rough Sketch

### 9.1 Purpose and layout

A shared drawing game (01 §4.6). One of you draws a campus thing in sixty seconds, and the other watches it come together and guesses. Nobody wins. There is no prototype screen. Its paper and pen come from `mk-sketch` (610–618: a blush sheet, ink line work), the games table's "Strokes are stored and replayed" (1251), the states panel (1187–1223) and the result (1166–1185). Header: "Rough Sketch"; ⋯ while open.

| Phase | Who | Layout, top to bottom |
|---|---|---|
| Drawing | drawer, `!hasDrawing` | `aside` seconds ("60s" before the first touch, then "42s", "0s"); heading: the word (`run.word`, §3.2 screen heading); `DRAW_PROMPT` under it; the pad; the stop line; actions Clear + Send it |
| Sent | drawer, `hasDrawing`, open | the view of your drawing (`YOU`, drawn, still); the guesses list; the wait line |
| Waiting | guesser, `!hasDrawing` | the wait line, centred (`m-auto`) |
| Opening the drawing | guesser, `hasDrawing && strokes === null` | `GameLoading label="Opening the drawing…"` in the sheet's place; on failure, `Problem` + Try again |
| Guessing | guesser, strokes loaded | the view (`THEM`), replaying or drawn; Skip or Watch it again; the guesses list; `guessesLeftLine`; the field; the Guess pill |

**Sheets** (FD-6):
- The pad is `relative mx-4 mt-4 aspect-square on-paper bg-paper rounded-[0.5rem] card-shadow overflow-hidden touch-pinch-zoom select-none`, straight (0°), so a stroke lands under the finger.
- Views (guesser, sent, finish) are the same sheet at `-rotate-[0.6deg]`, `w-[min(358px,calc(100%-2rem))] mx-auto`.
- Every sheet is `<svg viewBox="0 0 1000 1000">` with the default aspect ratio (SC14).
- Strokes are 6 units wide, round caps and joins: `YOU` for your drawing, `THEM` for theirs.

### 9.2 The pad and the view (`boards/SketchPad.tsx`)

```ts
interface SketchPadProps {
  /** After each finished stroke: the whole drawing so far, points as [x, y, t]. */
  onChange(strokes: readonly SketchStroke[]): void;
  /** The first touch (performance.now()), or null after Clear. */
  onStart(at: number | null): void;
  /** Stops taking ink; Send it stays. */
  disabled: boolean;
}
interface SketchViewProps {
  strokes: readonly SketchStroke[];
  pen: string;               // YOU or THEM
  /** Play the replay now (on mount or when it turns true); false shows it drawn. */
  replay: boolean;
  onReplayEnd(): void;
  label: string;             // the accessible name (never the word before the end)
  className?: string;
}
```

**The pad:**
- Pointer events only:
  - on `pointerdown` of the primary pointer, `setPointerCapture`;
  - a second pointer is ignored, so pinch-zoom works;
  - `pointercancel` ends the stroke.
- Point mapping: `x = round((clientX − rect.left) / rect.width × 1000)`, the same for `y`, clamped to 0–`ROUGH_SKETCH_MAX_COORDINATE`. `t = round(performance.now() − firstTouch)`.
- A point is kept only when it's at least 4 units from the last kept point (old plan).
- The live stroke is one `<path>` whose `d` is set with `setAttribute` on each kept point, with no React render per point. On `pointerup` the stroke joins the committed list, which renders as `memo` paths. `getCoalescedEvents()` is used when present.
- The first touch starts the clock (Ruling 19). It's local and needs no skew correction (AD-15: there is no server deadline).
- **Stops:**
  - at `ROUGH_SKETCH_MAX_POINTS` (600) total points: the stroke ends, and the stop line says "That's all the ink.";
  - at `ROUGH_SKETCH_DRAW_SECONDS × 1000` ms after the first touch (a `useTimeouts` timer, and a `t` check per point): "Time's up. Send it when you're ready."
  - Nothing sends by itself (AD-15).
- **Clear** (inside the pad, `cn(PILL, "ring-1 ring-inset ring-border")`, `flex-auto whitespace-nowrap`) empties the sheet, resets the clock (`onStart(null)`) and clears the stop line.
- An unsent drawing is component state: leaving loses it ([07 OQ-4](07-risks-and-open-questions.md#oq-4--a-drawing-that-wasnt-sent), default A).
- The pad is `memo` with stable props, so the screen's once-a-second clock doesn't re-render it (R-30).

**The view:**
- One `<path pathLength={1}>` per stroke, `d = strokePath(points)`.
- **Replay** is chained: stroke `n` starts when stroke `n − 1`'s animation `finished` resolves. Each is one WAAPI `animate([{strokeDashoffset: 1}, {strokeDashoffset: 0}], {duration, delay: gap, easing: "linear", fill: "both"})` from `replayPlan`, so at most one stroke animates at a time, never 600 scheduled at once (R-30).
- **Skip** cancels the chain and shows every stroke drawn. **Watch it again** restarts from blank.
- **Reduced motion:** drawn at once, with no Skip and no Watch it again (FD-6).

### 9.3 States

| State | Words (Kavya; word "Samosa") | Motion | Reduced |
|---|---|---|---|
| Drawing, before the touch | heading "Samosa"; "Draw it. Sixty seconds from your first line."; aside "60s"; Send it disabled (no strokes) | — | — |
| Drawing | aside counts down, one render a second; Send it enabled once a stroke exists | the live stroke follows the finger | the same (input, not animation) |
| 10 seconds left | live region "10 seconds left." ([07 OQ-3](07-risks-and-open-questions.md#oq-3--announcing-rough-sketchs-drawing-clock-to-screen-readers), default A; Wave 1's words, G-2) | — | — |
| Stopped | "Time's up. Send it when you're ready." or "That's all the ink." (shown and announced); aside "0s" on time | — | — |
| Sending | Send it disabled (`busy`) | — | — |
| Sent, waiting | live: "Kavya is guessing…"; away: "Sent. Kavya guesses whenever they're next here."; stepped away: "Kavya stepped away." / "The game is saved." | — | — |
| A guess, drawer's view | "Kavya guessed chai. Not it." (list and live region) | — | — |
| Guesser waiting | live: "Kavya is drawing…"; away: "Kavya hasn't drawn yet." / "You guess once they send it."; stepped away as above | — | — |
| The drawing arrives (guesser) | live region "Kavya sent the drawing." | replay, if no guess yet | drawn |
| Opening the drawing | "Opening the drawing…" | ruled lines | static |
| Guessing | "3 guesses left"; field "Your guess"; Guess | replay until the first guess (Ruling 30), with Skip; then drawn, with Watch it again | drawn, no buttons |
| A miss | "Not it. Two guesses left." (list and live region); the field clears | — | — |
| Finished | `sketchFinish`; `children` = the view (drawn, still, `w-[min(240px,calc(100%-2rem))]`) + the word in `mt-2 text-center font-title text-[1.125rem]` | heading `INK` | — |
| Ended | "This game was ended. It won't count." | — | — |

- **The guesses list** (both sides): `<ol aria-label="Guesses" className="mx-5 mt-3 flex flex-col gap-1 text-center text-[0.9375rem]">`. Each guess is in the guesser's pen on the board (`text-primary-ink` if yours, `text-foreground` if theirs). A miss is struck (`line-through`), so shape backs colour.
- **The field:** `<form>` with `<input aria-label="Your guess" placeholder="Your guess" maxLength={40} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="send" className="field-paper min-h-12 w-full rounded-full px-[18px] text-[1rem] font-semibold">`, then `PILL` "Guess".
  - Guess is disabled when the trimmed text is empty, `busy`, or `turn !== "me"`.
  - Enter submits.
  - It sends `answer(`g${guesses.length + 1}`, {type: "word_guess", text})` through `useOneAtATime`.
  - The draft is keyed `${run.id}:${guesses.length}`, so a guess from another device clears it (SC8).
- **Send it:** `answer("sketch", {type: "sketch", strokes})` through `useOneAtATime`; a retry reuses the command id (`useRun.ts:147-148`).
- **The strokes fetch** ([02 §8.3](02-architecture.md#83-the-single-run-fetch)): when the screen holds `hasDrawing && strokes === null`, it calls `refresh()` once per run id, with its own `opening` flag (no `busy`). On `null` it shows `Problem` and Try again, which calls `refresh()` again; PD-4 clears that error on success. It happens mainly on the unseen-finish path and after a reconnect. AD-6 keeps a loaded drawing through both.

### 9.4 Words (`lib/games/sketch.ts`)

| Name | Values |
|---|---|
| `REPLAY_GAP_MS` | 400 |
| `replayPlan(strokes)` | `[{points: [[0,0,0],[1,1,500]]}, {points: [[2,2,2500],[3,3,2600]]}]` → `[{delay: 0, duration: 500}, {delay: 900, duration: 100}]`; a one-point stroke has duration 80 (the minimum); gaps capped at `REPLAY_GAP_MS` |
| `strokePath(points)` | `[[0,0,0],[10,20,5]]` → `"M0 0L10 20"`; `[[5,5,0]]` → `"M5 5h0.1"` |
| `sentenceWord(word)` | "Samosa" → "samosa"; "Water bottle" → "water bottle"; "ID card" → "ID card" |
| `DRAW_PROMPT`, `INK_OUT`, `TIME_UP`, `TEN_SECONDS` | "Draw it. Sixty seconds from your first line." (FD-6), "That's all the ink.", "Time's up. Send it when you're ready.", "10 seconds left." (OQ-3, G-2: the digit form Name Place Animal Thing uses, `nameClock.test.tsx:193`) |
| `secondsAside(n)` | 42 → "42s" |
| `guessesLeftLine(left)` | 3 → "3 guesses left"; 2 → "2 guesses left"; 1 → "1 guess left" |
| `sentLine(partnerName)` | "Kavya sent the drawing." |
| `sketchWaitLine(run, {partnerName, live, left})` → `{heading, detail}` | the §9.3 waiting rows |
| `drawingName(run, partnerName)` | guesser before the end → "Kavya's drawing"; drawer → "Your drawing"; completed → "Kavya's drawing of samosa" / "Your drawing of samosa" |
| `sketchGuessLine(guess, drawer, left, partnerName)` | guesser miss, 2 left → "Not it. Two guesses left."; 1 left → "Not it. One guess left."; 0 left → "Not it."; guesser right → "You got it."; drawer miss → "Kavya guessed chai. Not it."; drawer right → "Kavya got it." |
| `sketchFinish(run, partnerName)` | guessed in 2, guesser's view → `{heading: "You got it.", stubTitle: "Got it", stubLine: "Rough Sketch · Samosa in 2 guesses"}`; drawer's view heading "Kavya got it."; one guess → "… in 1 guess"; not guessed → `{heading: "The word was samosa.", stubTitle: "Not this time", stubLine: "Rough Sketch · Samosa"}`, and "The word was ID card."; ended → `null` |
| `sketchMoment(run, partnerName)` | guessed → `{title: "Kavya guessed samosa", detail: "In 2 guesses"}` (1 → "First guess"; the guesser's own view: "You guessed samosa"); not → `{title: "Samosa went unguessed", detail: "Three guesses, not this time"}` |

The Games row shows "Played N times" and no last-result line (Ruling 26). That is generic (`lastResultLine` returns `null` for `winner: null`).

### 9.5 Accessibility, responsive, performance

- **The drawer's pad is pointer-only** (R-27, the gap ruling): freehand drawing is exempt under WCAG 2.1.1. The pad is `role="img" aria-label="Your sheet"`; Clear and Send it are real buttons. The clock is announced twice (OQ-3); the ticking `aside` isn't.
- **The guesser's side is fully accessible:**
  - the view is `role="img"` named by `drawingName`, never containing the word before the end (AD-3);
  - Skip and Watch it again are buttons (`min-h-11 rounded-full px-5 ring-1 ring-inset ring-border font-title`) that work with Enter;
  - the field submits with Enter;
  - the list is an `<ol>`.
- **Live region:** `sentLine`, `TEN_SECONDS`, the stop lines, the newest guess line, then the finish heading.
- **Responsive:**
  - At 320 the pad is 288 px; at 320 × 568 the drawing column is about 536 px tall.
  - The guessing column scrolls about 40 px at 320 × 568, and more at 200%. The field stays reachable.
  - The heading caps at `10vw`.
  - Clear and Send it sit side by side and wrap at 200%.
- **Performance:**
  - SVG, not canvas (`00-ground-rules.md` §3.9; ≤ 600 points; SC14).
  - The live `d` is written to the DOM. The pad is `memo`; the seconds state lives in the screen.
  - Replay is chained. A 600-point drawing is about 19 KB in a single run (fine for `useRun`'s command key) and under 2 KB when listed (AD-5).
  - The Gate 3 trace includes a 600-point drawing and its replay, with no frame over 50 ms at 4× CPU.

### 9.6 Tests

`lib/games/sketch.test.ts`: the §9.4 table.

`components/duo/games/boards/SketchPad.test.tsx` (a stubbed `getBoundingClientRect` of 200 × 200, a mocked `performance.now`):
- "turns a drag into one stroke in board units with times": down at (0, 0), move to (100, 100), up → one stroke `[[0,0,0],[500,500,t]]`;
- "stops taking ink at the point limit and says so": "That's all the ink.";
- "stops at sixty seconds after the first touch": "Time's up. Send it when you're ready.";
- "Clear empties the sheet and resets the clock": `onStart(null)`, no strokes.

`RoughSketch.test.tsx` (SC15 N/A):

| SC | Values |
|---|---|
| SC1, SC4 | as §5.6 |
| SC2 | "drawing" (Send it), "guessing" (Guess) |
| SC3 | "drawing", "drawer waiting", "guesser waiting", "guessing" |
| SC5 | the drawer after sending sees the sent drawing and no pad; a guesser with a guess sees the drawing drawn and the guesses restored; no `strokeDashoffset` call |
| SC6 | strokes arriving while the guesser watches, no guesses yet → one `strokeDashoffset` call per stroke (the spy returns `{finished: Promise.resolve(), cancel() {}}`, so the chain runs through); opening with a guess already made → none |
| SC7 | a double tap on Send it → one `answer`; on Guess → one |
| SC8 | a typed "chai" clears when a guess arrives from another device; strokes drawn here are replaced by a drawing sent from another device, and Send it goes |
| SC9 | guesser: "Kavya sent the drawing.", "Not it. Two guesses left.", then the finish heading; drawer: "Kavya guessed chai. Not it." |
| SC10 | N/A for the pad (pointer-only). Instead: "guesses with Enter in the field" and "Watch it again works with Enter" |
| SC11 | drawer waiting: live "Kavya is guessing…", away "Sent. Kavya guesses whenever they're next here."; guesser before the drawing: live "Kavya is drawing…", away "Kavya hasn't drawn yet. You guess once they send it."; stepped away "Kavya stepped away." / "The game is saved." |
| SC12 | completed with `guessed: false` though the last guess text is the word → "The word was samosa." |
| SC13 | `sketchFinish` values, with `" · " + day` |
| SC14 | every sheet has `viewBox="0 0 1000 1000"`, and nothing has `preserveAspectRatio="none"` |
| Ruling 32 / AD-6 | "fetches the run once when it arrives without its drawing": `hasDrawing: true`, `strokes: null` → `refresh` called once, "Opening the drawing…" shown, and rerenders with the same copy don't call it again; "offers Try again when the drawing couldn't load": `refresh` resolves `null` with the error set → the alert and Try again, which calls `refresh` again; "doesn't replay a fetched drawing once a guess exists" |
| Clock | fake timers: the first touch starts "60s"; at 50 s the live region says "10 seconds left."; at 60 s, "Time's up. Send it when you're ready." and `answer` not called |
| Ended as you moved | Send it → `answer` resolves `null`, "This activity has finished."; the run arrives ended → the ended finish, no pad |

---

## 10. Cross-screen interaction rules

| Rule | How |
|---|---|
| One command per action | Every send goes through `useOneAtATime` (`gameHooks.ts:37-48`): `useTurnMove.play`, Petals keys and Give Kavya this word, Send it, Guess. Pills are `disabled` while `busy`. Board activations are dropped while `busy`. |
| A retry never counts twice | `useRun.answer` keeps one command id per `runId:roundKey:JSON(value)` (`useRun.ts:147-148`). `already_answered` re-reads the run (EXISTING, AD-9). |
| End game (Rulings 14, 16) | `menu={{ onEnd: leave }}` with `leave = useLeave(end, onClose)` (`gameHooks.ts:27-31`), only while `run.status !== "completed"`. The ⋯ asks "End this game? It won't count." (`GameShell.tsx:163`). Success closes the way you came (`onClose`, `DuoActivity`'s `back`); failure keeps the screen with `Problem` (SC3). |
| `useHoldSealed` | Not used: turn games have no sealed answer to hold. |
| Talk about it (Ruling 34) | `onTalk={() => talk(starterFor(run, partner.name))}`. `starterFor` is `null` for the five, so the chat simply opens. |
| Covers (Rulings 15, 35) | Generic, nothing per kind: `DuoActivity.opening` (`:73-79`) skips the cover for an open run and shows an unseen finish first; `GameCover`'s `seatOf` (`:53-91`) gives "Play with Kavya" unless Kavya is in another room or game. Check each new cover in QA (§11). |
| Presence | `live` is "Kavya is in this very game" (`DuoActivity.tsx:211`); `useSteppedAway(live, run?.id)` gives "stepped away". The header's mor dot is `GameShell`'s (`:40-41`, `:72`). |
| Stale state | A pick is keyed per run and move count; the offer pick is dropped when `offers` is null; the guess draft is keyed by `guesses.length`; the pad unmounts when `hasDrawing`. |
| Errors in every phase | `RunOpening` before the run; `Problem` in the action block of every phase; `FinishActions` carries it in the finish; the strokes fetch has its own Try again. Never a card. |
| Nothing acts for the other | No optimistic copy of either person's move; your own move shows as a dashed pick until the server's run shows it. |
| Server words for refusals | `describeError` (`services/api/errors.ts:135`; the server's own words at `:154-155`); screens never reword a refusal ([02 §5.5](02-architecture.md#55-errors)). |

---

## 11. Visual QA per screen

**Where it runs (C-1).**
- **Inside a lane (the screen task, Gate 2a):** on the lane's **harness page**. It is a small scratch page under the lane's own scratchpad, never committed, that renders the lane's screen with fixture runs (the run states of §5.3 / §6.3 / §7.3 / §8.3 / §9.3) and a mocked `useRun`, served by Vite on the lane's reserved port: W2-03 5290, W2-05 5291, W2-07 5292, W2-09 5293, W2-11 5294. No API, no database, no e2e. This is how Wave 1's builders checked their screens. Setup: `05-testing-and-qa.md` §7.5.
- **The real app, with two students:** at Gate 2b, after each lane merges, and at Gate 3 (`06-execution-checklist.md` §4.3, §4.4).

The sizes, scrub times and pass rules below are the same in both places.

Use Edge only (`00-ground-rules.md` §7), with a small Playwright script that pauses and seeks animations (`document.getAnimations().forEach(a => { a.pause(); a.currentTime = t; })`). Do every screen at 390 × 844 and 320 × 568, at 100% and with the root at 200% (`document.documentElement.style.fontSize = "200%"`). Edge's 200% grows rem text only, so also check each drawing's words with `--unzoom` set to `0.5` on its measured element (`05-testing-and-qa.md` §7.1); Android's own 200% is the optional device check (`05` §7.4, `00-ground-rules.md` §7). Then repeat with reduced motion emulated. Every frame must pass:
- nothing crosses live text;
- nothing stretches (rings and pens keep their width);
- no horizontal scroll;
- no word splits;
- the picked target and the inked mark never show together after a response;
- with reduced motion, only end states.

| Screen | Look at | Scrub at (ms from the trigger) |
|---|---|---|
| All covers | the Lift from the row, cover words after the drawing lands, "Play with Kavya" vs Start + Invite (Ruling 35) | 0, 100, 200, 280; GAME_IN 0, 110, 220 |
| Tic-tac-toe | a pick (dashed X); your X inking; their O inking; the winning line; the hold; the finish heading; the 200 px finish board | mark 0, 40, 80, 120, 160; line 160, 200, 240, 280, 320; finish 1000, 1080, 1160 |
| Dots & Boxes | the dashed pick at full opacity; a line inking; the box initial after it; the focus stroke on a diamond (Tab); `vs` photos hidden at 200% | line 0, 80, 160; initial 160, 240, 320; finish 1000, 1160 |
| Drop Four | the ghost disc and ticks; a ring inking with the fill and initial fading in; the winning line; column width at 320 | ring and fill 0, 40, 80, 120, 160; line 160–320 in 40 ms steps; finish 1000, 1160 |
| Petals | offers dealt and the ring; a hit ring on a key; a miss strike and the key greying; one petal falling to its ground spot without leaving the 190 box or crossing the blanks; the setter's dashed unfound letters; keys at 320 and 200% (no letter overflow) | offers 0, 60, 120, 300; ring or strike 0, 80, 160; petal 0, 50, 100, 150, 200, 300, 450 |
| Rough Sketch | a live stroke following the finger; the stop lines; the replay of a fixture drawing (three strokes); Skip mid-stroke (all drawn the next frame); Watch it again (blank, then redraws); a reconnect mid-game keeps the drawing; "Opening the drawing…" on the unseen-finish path | replay at each `replayPlan` boundary (`delay`, `delay + duration/2`, `delay + duration`) |

Performance (Gate 3): a trace at 4× CPU throttle with ten Dots & Boxes moves arriving live, ten Petals guesses, and a 600-point drawing and its replay. No main-thread frame over 50 ms.

---

## 12. Decisions this guide makes, gaps and unknowns

**Frontend decisions (FD).** Each fills a silence in the spec, the prototype, the ADs and the old plan. All are reversible; none changes stored data.

| FD | Decision | Where |
|---|---|---|
| FD-1 | A finish seen live is held on the board for `FINISH_HOLD_MS` (1000 ms), the constant W2-01 adds to `lib/motion.ts`; Book Cricket's `LAST_BALL_HOLD_MS` becomes `= FINISH_HOLD_MS` (G-4). Rough Sketch has no hold | §3.4, §4.2 |
| FD-2 | Header `aside`: Tic-tac-toe "You're X" / "You're O"; Rough Sketch's drawer seconds; none for the others | §5–§9 |
| FD-3 | The Petals setter sees their word in the blanks: found letters in the guesser's pen, unfound ones muted with a dashed underline | §8.2 |
| FD-4 | Petals: typing a letter moves focus to its key and never sends; Enter or Space sends | §8.5 |
| FD-5 | Petals setter copy: "Pick a word for Kavya.", "They'll guess it a letter at a time.", "Words for Kavya"; and "Kavya picked your word." for the guesser | §8.4 |
| FD-6 | Rough Sketch: `DRAW_PROMPT`; the pad straight, views at −0.6°; reduced motion shows no Skip or Watch it again | §9 |
| FD-7 | Tic-tac-toe and Drop Four board geometry | §5.2, §7.2 |
| FD-8 | `useRovingFocus` behaviour: arrows always `preventDefault`, modifier keys ignored, the tab stop follows focus | §2.9 |
| FD-9 | A fallen petal is outlined in rani in the guesser's view and in ink in the setter's | §8.2 |
| FD-10 | Finish `children`: compact boards (200 px, Drop Four 220 px), the Petals word strip, the drawing with its word | §5–§9 |
| FD-11 | The board games' confirm pill shows in every play phase, disabled unless your move and picked (Wave 1's precedent; the old plan's SC8 values) | §4.5 |
| FD-12 | `turnLine` with `left` and `turn: "me"` reads as away | §2.9 |
| FD-13 | Every screen has the "ended as you moved" test | §4.7 |

**Gaps found while writing this guide, and the architect's rulings that closed them** ([07 §7.1](07-risks-and-open-questions.md#71-the-frontend-guides-gaps-g)). Every document now applies these.

| ID | Gap | Ruling, as applied here |
|---|---|---|
| G-1 | Tic-tac-toe (W2-03) and Dots & Boxes (W2-05) both need graph paper at board size, `GraphPaper` fills only 64 × 64, and lanes can't share a file | W2-01 owns `marks/papers.tsx` and adds `GraphPaper`'s `size` prop, default 64 (§2.12) |
| G-2 | The Rough Sketch timer warning's words | "10 seconds left.", Wave 1's digit form (`nameClock.test.tsx:193`); `TEN_SECONDS` in `lib/games/sketch.ts` (§9.4) |
| G-3 | Petals draws rani on the Duo board (the offer ring, a fallen petal), unmeasured | W2-01 adds a third palette row, 4.91:1 (§2.13) |
| G-4 | A finish hold for Wave 2 without reusing the cricket-named constant | W2-01 owns `lib/motion.ts` and adds `FINISH_HOLD_MS`; `LAST_BALL_HOLD_MS = FINISH_HOLD_MS` (§3.4, FD-1) |
| G-5 | `useRovingFocus`'s return shape and edge behaviour | FD-8 (§2.9) is the definition; 02 §8.5 links here |

**Unknowns** ([07 §5](07-risks-and-open-questions.md#5-unknowns)).
- U-1: whether framer's opacity tweens reach a test's `animate` spy. Filter by `strokeDashoffset` (§4.11).
- U-7: the generated DTO type names in `schema.gen.ts`. Check them after W2-01's regeneration (§2.1).
- U-8, resolved: `:focus-visible` on an SVG `<polygon role="button" tabindex="0">` draws on TAB in Android System WebView 157, and not on a tap (the emulator probe). So §6.2's `focus-visible:[stroke:…]` stroke is right as written; no `onFocus` / `onBlur` fallback is needed.
- U-9, resolved: `PointerEvent.getCoalescedEvents` exists in WebView 157 (and `getPredictedEvents`). The pad uses it when present (§9.2). The probe also found that a touch drag on a scrollable surface gives one `pointermove` before the browser takes the gesture, so the pad keeps `touch-pinch-zoom` (no panning) as §9.1 says.
- U-9: whether `PointerEvent.getCoalescedEvents` exists in that WebView. The pad works without it (§9.2).
