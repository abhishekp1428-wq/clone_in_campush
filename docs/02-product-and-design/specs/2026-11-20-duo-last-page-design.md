# The Last Page — Duo and games redesign

Status: direction approved by Abhay on 20 Nov 2026 from the proposal page
(https://claude.ai/artifact/JhjjL5i3MS4ji4zGpF5zgz, version 2). This document is
the build contract. Plan: `docs/03-engineering/plans/2026-11-20-duo-last-page.md`.

## Why

A Duo is the private space a match opens. Today it is a stack of identical
rounded cards (resume card, featured card, room grid, conversation card, a
dashed empty box), three competing "next step" cards, rooms that hide what is
inside them, and four games that are all the same mechanic (pick, seal,
reveal). Abhay wants the whole Duo rethought at world-class quality, with a
set of real games inspired by another couples app but made our own.

The anchor, chosen by Abhay: **after their first Duo, a student should feel
"we did something together."** Every decision below serves that.

## The idea

The Duo is **the last page of a notebook two benchmates share**, pinned to the
same after-dark noticeboard as the rest of Campus Crush. Inside a Duo you write
on things, in **two pens: yours is rani, theirs is ink.** Marigold keeps (a
finished game leaves a stub in Kept), mor means they're here now.

## Goals

- A Duo home that leads with the person, then the one thing waiting for you,
  then everything else grouped by what it's for.
- A Games screen that lists every game, readable at a glance, each drawn as it
  looks mid-play.
- Sixteen-plus games across four groups, all real, all server-decided, all
  working live and turn by turn where the game allows.
- An opt-in **After dark** shelf both people must switch on.
- 60 fps on a mid-range Android phone (CPU throttled 4×), every animation with
  a reduced-motion path, WCAG 2.2 AA throughout.
- The landing page, PRODUCT.md, DESIGN.md, AGENTS.md and ARCHITECTURE.md say
  what the Duo now is.

## Non-goals

- A general game engine or a game SDK. Each game is its own rules module.
- Spectators, tournaments, more than two players.
- Push notifications for turns (never nag; the in-app "Your move" is enough).
- Any game outside a Duo, except the Campus feed's existing live This or That.

## Anti-goals (failure even if it "works")

- Anything that reads as a generic game catalogue: identical thumbnail cards,
  3D renders, AI-looking art.
- A score, ranking, streak or win/loss record that outlives a single game.
- A game that lets one phone decide what the other person did.
- Motion that crosses live text, hides content behind timing, or stutters.
- The other app's own games copied (their names, characters, art, levels).

## Decisions made by Abhay (20 Nov 2026)

1. The direction "The Last Page" is approved.
2. Masthead revised: the partner's name alone in Shrikhand, "and you, since
   <date>", two passport photos joined by one staple, presence and the shared
   sentence beside the photos (stacked under the photos below 300px).
3. **Build every wave** (1, 2 and 3), step by step, verified, code-reviewed.
4. Names stay: Petals, Rough Sketch, Drop Four (and the rest as proposed).
5. **Adult games kept**, as our own original versions, on an **After dark**
   shelf that appears only when **both** members switch it on; either can switch
   it off; no countdown teaser.
6. **Games played only**: a game shows how many times the two of you have
   played it and the last result. **No win/loss record** anywhere.
7. **Movie opens from day one.** **Plan a hangout is visible but closed** until
   the Duo has done something together, with a plain line saying so.
8. **After dark, gentle hint**: nobody is pushed, but once one member switches
   it on, the other sees a quiet line in Duo settings ("Kavya turned this on").
   While either has it off, every After dark game, answer and moment is hidden
   from both (kept on the server, not served).
9. **Trust the phone** for Carrom and Pen Fight shot results and Egg Race times,
   after the server's sanity checks (turn, counts, positions, a valid path).

## Resolved after the builder check (20 Nov 2026)

Questions a builder would otherwise guess, answered here (my calls unless
marked as Abhay's):

- **Last result** names the winner of the last finished game of that kind
  ("Last time: Kavya won, 23 to 22") — Abhay chose this preview. Only that one
  game; nothing accumulates.
- **After dark is built now**, as wave 4 of 5 (Abhay: "build everything").
- **Unfinished games**: either member can **End game** from a game's menu; the
  run completes with `outcome.ended = {by}`, keeps no moment and doesn't count
  as played. A run idle for 14 days is ended the same way by the housekeeping
  job. This frees the one-open-run-per-kind slot for a new game.
- **Games played and last result come from the server**: the Duo DTO gains
  `games: {kind: {played, last: {winner: "me"|"them"|"draw"|null, summary, at}}}`
  because the app only loads the latest 100 runs.
- **Presence knows the game**: `room:enter` takes an optional `activity` (the
  kind); `presence:update` carries it. "Kavya is in another game" is a line of
  text, not a server refusal.
- **Content that must stay private** (After dark packs and dares, and the word
  lists for Petals and Rough Sketch, which would give answers away) lives in a
  server-only file `backend/app/modules/activities/private_content.json`. The
  app sees a card or word only inside a run view, when its rules allow. The
  shared package keeps everything else and its parity test is unchanged.
- **Petals words**: the setter chooses one of three words the server offers
  from the private list. No free-typed words (no dictionary or profanity list
  to rely on).
- **Name Place Animal Thing's clock** starts on an explicit write: the app
  calls an `open` answer (round key `r<n>:open`, payload `{}`) when a member
  first shows a round; the server stores the time in that answer row. Views
  ignore `:open` keys.
- **Enum columns** are fixed at VARCHAR(40) in the models (`str_enum(…, length=40)`)
  and the migration, so they agree.
- **Swim Team input budget**: `game:input` has its own per-student budget
  (8 per second) separate from the general 60 per 10 s; the app sends at most
  6 per second and only on change, so a swim can't trip the general limit.
- **Haptics are dropped**: `@capacitor/haptics` isn't installed and the APK
  loads the live site, so they would need a new APK. Revisit with the next APK.
- **Plan a hangout's gate** stays an app-side pacing hint, not an
  authorisation: starting `first_hangout` is not refused by the server, so the
  rule "the server decides" (which is about access and outcomes) isn't broken.
- **Invitations**: still one pending per Duo and room. Inviting to a different
  game replaces your own pending game invitation (the server updates its
  activity); if the other member already invited you, you're told, as today.

## Constraints (from AGENTS.md, PRODUCT.md, DESIGN.md)

- The server decides: what each person may see, every move's legality, turns,
  randomness (pages, letters, dice), results, moments. The app shows what the
  server says and never falls back to local data.
- A Duo's contents never leave the Duo.
- Nothing acts or answers for the other person.
- Never show a compatibility score, relationship level, streak or ranking;
  never nag; reasons are plain and true.
- Mobile only; `h-app` utilities; no `sm:`/`md:` variants in the app.
- Transform/opacity (plus clip-path, stroke-dashoffset) only; no CSS
  transition on framer-transformed elements; no backdrop-filter; no framer
  `drag`/`layout` on re-rendering elements; canvas for physics games.
- Every animation respects `useReducedMotion()`.
- Text AA (`palette.test.ts` gains every new pairing); 44px targets where the
  layout allows, 24px minimum; fields 16px+; pinch-zoom never disabled.
- Strict TypeScript, no `any`; domain types in `src/types/`; services behind
  interfaces; HTTP through `services/api` typed by the generated schema.
- Content package `src/data/duoActivities.json` stays byte-identical with
  `backend/app/modules/activities/content.json` (a backend test checks).

## Visual system additions (DESIGN.md, once built)

- **Two pens**: in any game, your marks are rani, theirs are ink (aubergine on
  paper). Shape always backs colour: X/O, initials in boxes, names on scores.
- **Lilac is the desk** under paper (the fourth sheet, now with a job).
- **Paper types** per game: ruled (margin line in soft pink `#eaa0b4`),
  graph, plain blush, a book page, a folded chit, a marigold carrom board.
- **Game marks**: every game has an authored SVG drawing of itself mid-play
  (`components/duo/games/marks/`), used at 36–150px. No raster thumbnails.
- **Motion verbs** (added to the table):

| Verb | Where | How | Budget |
|---|---|---|---|
| Ink | every move: an X, a line, a circled pick | stroke draws along its path (stroke-dashoffset, pathLength 1) | 160 ms |
| Flip | Book Cricket, opening the book | right page turns on the spine (rotateY), number lands at the end | 320 ms |
| Unfold | Pick a chit | chit opens from its fold (scaleY from 0.08), settles 1° crooked | 420 ms |
| Lift | opening a game from a row | the mark grows from its row into the cover sheet (shared transform, FLIP via measured rects, no framer `layout`) | 280 ms spring |
| Staple | first visit of a new Duo | the staple lands on the two photos (stamp curve, 2.2× → 1) | 300 ms, once |

Stamp (3·2·1, SIX, OUT) and Tear (match only) are unchanged.

## Information architecture

```
Duo home  /duo/:id
  Masthead      partner name, "and you, since <date>", stapled photos,
                presence, shared sentence, profile link
  Your move     only when something waits (see priority); else absent
  Play          tonight's pick (one game, plain reason) + rail of 4 + "See all"
  Hang out      Music · Movie · Plan a hangout (closed until warmed up)
  Talk          latest message, "Write to <name>…", tonight's question
  Kept          moments as stubs (latest 3) + "All N"; empty = plain text
  footer        "Only you two can see this Duo"

Games  /duo/:id/room/games   (replaces the Games Room screen; same route)
  presence line → your turns → tonight's page → groups:
  Get to know each other · Just play · Desk games · After dark (if both on)
  → Pick a chit

Game  /duo/:id/play/:activity
  cover → play → waiting | 3·2·1 → result stub → rematch / talk / back
```

- **Your move priority** (show at most one note and two lines): an incoming
  invitation; a turn-based game where it's your turn; a sealed game where the
  partner answered and you haven't; a run you started that's in progress.
- **Presence-aware order**: when the partner is online or in a room, Play and
  Games list games playable live first. Nothing else moves.
- Questions and Campus Memories render inside Talk (they are activities in the
  `questions`/`campus` rooms on the server; only the app's placement changes).
  Campus Bingo is listed under Games. The Campus room screen and the Questions
  room screen remain reachable by URL (old links keep working) but nothing
  links to them.
- "Invite <name> to something" moves onto each game's cover. "Back to
  Discover" goes.
- The scrolled header (`DuoHeader`) is unchanged in behaviour; it shows the two
  small photos and "<name> & you" once the masthead scrolls away.

## The games

All are Duo activities: a run per play, at most one open run per Duo and kind,
moments kept by the server. `G` = Get to know each other, `P` = Just play,
`D` = Desk games, `A` = After dark (needs both opted in).

| Kind id | Name | Group | Plays | Engine |
|---|---|---|---|---|
| this_or_that | This or That | G | live or turns | sealed rounds (existing) |
| would_you_rather | Would You Rather | G | live or turns | sealed rounds (existing) |
| guess_me | Guess Me | G | turns | existing |
| two_truths | Two Truths | G | turns | existing |
| campus_bingo | Campus Bingo | G | turns | existing |
| who_more_likely | Who's More Likely | G | live or turns | sealed rounds |
| never_have_i_ever | Never Have I Ever | G | live or turns | sealed rounds |
| stone_paper_scissors | Stone Paper Scissors | P | live or turns | sealed open-ended rounds |
| name_place_animal_thing | Name Place Animal Thing | P | live or turns | sealed timed rounds |
| book_cricket | Book Cricket | P | live or turns | server-rolled balls |
| tic_tac_toe | Tic-tac-toe | P | live or turns | turn moves |
| dots_and_boxes | Dots & Boxes | P | live or turns | turn moves |
| drop_four | Drop Four | P | live or turns | turn moves |
| petals | Petals | P | turns | setter + guesses |
| rough_sketch | Rough Sketch | P | turns | drawing + guesses |
| carrom | Carrom | D | live or turns | turn shots (physics) |
| pen_fight | Pen Fight | D | live or turns | turn shots (physics) |
| who_more_likely_after_dark | Who's More Likely: After Dark | A | live or turns | sealed rounds |
| never_have_i_ever_after_dark | Never Have I Ever: After Dark | A | live or turns | sealed rounds |
| truth_or_dare | Truth or Dare | A | turns | alternating turns |
| egg_race | Egg Race | A | turns | same maze, timed solo runs |
| swim_team | Swim Team | A | live only | lockstep co-op (realtime) |

Talk keeps `our_questions` and `campus_memory`; Hang out keeps `song_swap`,
`movie_pick`, `first_hangout`.

### Rules (what the server enforces)

**Who's More Likely** (+ After Dark pack): N=6 questions from content, unplayed
first. Each round each member picks `self` or `other` (stored as the user id
pointed at). A round reveals when both picked. The view words it from the
viewer's side ("You both said you", "You said Kavya, Kavya said you"…).
Completes after the last round. Moment always (BR-44 style).

**Never Have I Ever** (+ After Dark pack): N=6 statements. Each answers
`have: bool`. Round reveals when both answered. Completes after the last.
Moment always. Summary: "You've both <statement>" lines.

**Stone Paper Scissors**: rounds `r1…r9`. Round n opens when n−1 revealed.
Each throws `stone|paper|scissors`, sealed; reveals when both threw. A tie
doesn't count. First to 3 round wins ends it; after r9 the higher count ends
it, equal is a draw. Result shown only for this game. Moment always.

**Name Place Animal Thing**: 3 rounds, each with a server-drawn letter
(`secrets.choice` over A–Z minus Q X Z; no repeats in a run; stored in content
when the round opens). Each answers 4 fields (0–40 chars each; blank allowed),
sealed. Client timer 60 s auto-submits; the server accepts an answer up to 90 s
after that member opened the round (an explicit `r<n>:open` answer that stores
the time) or refuses `round_timed_out`, in which case blanks are recorded.
Scoring per field: blank 0; starts with the letter (case/diacritics folded) and
unique 10; same as the other's (folded, trimmed) 5; wrong letter 0. Round
reveals when both answered. Completes after round 3. Moment always.

**Book Cricket**: the starter bats first. A ball is an answer with no payload;
the server rolls a left-page number `2·secrets.randbelow(199)+2` (even,
2..398) and stores it. Last digit: 0 OUT, 2/4/6 runs, 8 no-ball (+1, doesn't
count as a ball). An innings ends on OUT or 6 legal balls. Then the other
bats; their innings also ends when they pass the target. Result: more runs
wins; equal is a tie. Rounds `b1…b16` per batter (no-balls extend; cap 16 then
the innings ends). Visible to both immediately (nothing to seal). Moment
always.

**Tic-tac-toe**: the starter is X. Moves `m1…m9` alternate; a move is a cell
0–8 not taken; the server checks the turn. Ends on three in a line or a full
board. Rematch swaps who's X.

**Dots & Boxes**: 4×4 boxes (5×5 dots, 40 lines). Starter first. A move is a
line id 0–39 not drawn. Closing a box (or two) gives that box to the mover and
another move. Ends when all 16 boxes are closed; more boxes wins.

**Drop Four**: 7 columns × 6 rows. Starter first. A move is a column with
room. Four in a line (any direction) wins; full board is a draw.

**Petals**: the starter picks one of three words the server offers from its
private list (3–10 letters A–Z). Sealed from the guesser. The guesser sends letters `g1…`; the
server answers with hits. 7 wrong letters ends it (all petals gone); every
letter found wins. The word is revealed to the guesser at the end.

**Rough Sketch**: the server draws a word for the drawer (content list, no
repeats per Duo). The drawer submits strokes (≤ 600 points total, ≤ 24 KB JSON,
coordinates 0–1000 ints, ≤ 60 s of drawing, timestamps for replay). The
guesser gets the strokes, replays them, and has 3 guesses (folded match,
plurals accepted). Right guess or 3 misses ends it. Then roles may swap on
rematch.

**Carrom** (two-player, short): 6 white (starter), 6 black, 1 red queen. Turns
alternate; pocketing your own coin gives another turn; pocketing the striker is
a foul (one of your pocketed coins returns to the centre). The queen must be
"covered" by pocketing one of your own coins in the same or next turn, else it
returns. First to pocket all six plus a covered queen wins; if the queen is
covered by the other player, the player who clears their six first still
wins. A **shot** answer carries the striker position on the baseline (0–1000),
angle, power (0–1000) and the client's simulated result (final positions,
pocketed ids). The server checks it is that player's turn, the counts only
ever decrease, ids are valid and positions are on the board; it accepts the
shot's result as the new state (casual game between two matched people; the
physics is deterministic, so both phones replay the same shot and then snap to
the stored result).

**Pen Fight**: two pens on a desk (top view). Turns alternate; a shot is a
flick (contact point along the pen, angle, power) plus the client's simulated
result (both pens' final pose, which fell off). A pen whose centre leaves the
desk is out; the other wins. Max 20 shots then a draw.

**Truth or Dare** (After dark): 3 turns each, alternating from the starter. A
turn: the player picks truth or dare; the server draws an unplayed card from
the After dark deck. Truth: a written answer (3–200 chars), shown to the other
when sent. Dare: the dare is shown to both; the player marks it `done` or
`skipped`. Skips are always allowed and never counted against anyone. Dares are
chat-safe: they never ask for photos, location, money, contact details or
anything outside the app.

**Egg Race** (After dark): the server generates a maze (12×16, recursive
backtracker with a server seed) and stores the grid in content. Each member
plays it alone, any time: swipe moves; time from first move to the egg. The
answer is the move list and the time; the server replays the moves on the grid
to check they reach the egg and refuses impossible times (< 25 ms per move).
Revealed when both finished: both times, both paths drawn in two pens.

**Swim Team** (After dark, live only): one swimmer, two players: the starter
steers left, the other steers right; nobody pressing means straight, both
pressing means a burst. Lanes of obstacles come from a server seed. Both must
be in the game screen. Realtime lockstep:
- `game:ready {duoId, runId}` from each phone; when both are ready within 30 s,
  the server sends both `game:start {runId, seed, startAt, serverTime}` with
  `startAt` 3 s ahead.
- The simulation runs at 30 ticks/s from `startAt` (server clock mapped as in
  `media:state`), integer fixed-point maths and a seeded PRNG (mulberry32), so
  both phones compute the same world from the same inputs.
- Each phone sends `game:input {duoId, runId, tick, steer}` only when its
  steer changes, scheduled 4 ticks ahead (≈133 ms input delay), at most 5 per
  second. The server relays it to the other member stamped with the server
  time; nothing is stored. A remote input for a tick already simulated rolls
  the simulation back to that tick (snapshots for the last 90 ticks) and
  replays.
- A hit ends the swim. Each phone submits `{distance, ticks}`; the run
  completes when both agree (if they differ, the smaller is kept and logged).
- If the other phone goes silent for 5 s the swim pauses; 20 s ends it at the
  distance reached: "Kavya's connection dropped. You swam 212 m together."

### Content (added to the content package)

who_more_likely (24), who_more_likely_after_dark (24), never_have_i_ever
(30), never_have_i_ever_after_dark (30), npat letters, petals words (60 campus
slang and everyday words), rough_sketch words (80 drawable campus things),
truth_or_dare after dark (30 truths, 30 dares). All written in the app's voice:
Indian campus life, warm, a little cheeky; After dark is flirty and adult but
never explicit, never coercive, and every card can be skipped.

## Server design

- **Enums**: `ActivityKind` and `MomentKind` gain the 17 new kinds. They are
  non-native enums (VARCHAR + CHECK); a migration widens `activity_runs.kind`,
  `duo_moments.kind` and `duo_invitations.activity` to VARCHAR(40) and
  rewrites their CHECK constraints (no data rewrite); the models pin the same
  length.
- **Rooms**: new kinds belong to the `games` room (the server's activity→room
  map and the app's `config/activities.ts` stay equal; a test compares them).
- **Rules**: `app/modules/activities/rules.py` grows by kind into a package
  `rules/` (`common.py`, `sealed.py`, `turns.py`, `cricket.py`, `shots.py`,
  `race.py`, `truth.py`, `swim.py`) behind the same `clean_answer`, `view`,
  `complete`, `round_keys`, `keeps_moment` entry points, so `service.py` stays
  one flow. Every new rule is a pure function with its own tests.
- **Server randomness** with `secrets` (pages, letters, words, cards, seeds),
  stored in the run's content or the answer, never re-rolled.
- **After dark**: `duo_members.after_dark` (bool, default false) +
  `PUT /v1/duos/{id}/after-dark {on}`; the Duo DTO carries `afterDark` as
  `{mine, theirs}` booleans (the gentle hint). Starting or answering an After
  dark kind when either is off is refused (`after_dark_off`, 409). While either
  is off, After dark runs, answers, moments and their realtime events are
  filtered out for both members; nothing is deleted.
- **Live games**: realtime commands `game:ready`, `game:input`, `game:leave`
  and events `game:start`, `game:input`, `game:paused`, `game:ended`; state
  in Valkey with TTLs; `game:input` has its own budget (8/s per student).
- **Games played**: the server returns `games` on the Duo DTO (see "Resolved
  after the builder check").
- **Allowances**: starting a run already spends `feature_use`; new kinds do the
  same, rematches included.
- OpenAPI exported and `schema.gen.ts` regenerated after each server change.

## App design

- **Home** (`pages/duo/DuoHome.tsx`) rebuilt from new components in
  `components/duo/home/`: `Masthead`, `YourMove`, `PlaySection`, `HangOut`,
  `TalkSection`, `KeptStubs`. Old `Experiences.tsx` pieces removed when unused.
- **Games** (`components/duo/rooms/GamesRoom.tsx` → `components/duo/games/`):
  `GamesIndex`, `GameRow`, `TonightPage`, `ChitBowl`, `GameCover`, marks.
- **Game screens** in `components/duo/activities/`, one per kind, sharing
  `GameShell` (header, presence, progress) and boards in `components/duo/games/boards/`.
- **Pure game logic** shared by app tests: `src/lib/games/` (`sps.ts`,
  `cricket.ts`, `ttt.ts`, `dots.ts`, `dropFour.ts`, `petals.ts`, `npat.ts`,
  `maze.ts`, `physics/` (fixed-step circle and capsule bodies), `swim.ts`
  (deterministic sim + rollback)). The server stays the authority; the app's
  copies render and predict.
- **Motion primitives** in `components/motion/`: `InkPath`, `PageFlip`,
  `Unfold`, `LiftFrom` (measured-rect FLIP), reusing `StampCountdown`,
  `TearStub`, `Rise`, `SelectionFill`.
- **Canvas** for Carrom, Pen Fight, Swim Team and Egg Race (30 fps cap while
  idle, 60 while moving; paused when hidden).
- **Haptics**: none in this build (see "Resolved after the builder check").

## States (every game)

| State | What the student sees |
|---|---|
| Loading | ruled lines drawing on the board, "Opening the game…" |
| Error | plain centred words: what broke, that nothing was lost, "Try again" |
| Your turn / choose | the board, "Your move", the one action in thumb reach |
| Waiting (they're here) | "<name> is choosing…" with the mor dot |
| Waiting (they're away) | "Your move is in. <name> plays theirs whenever they're next here." |
| They left (live) | "<name> stepped away. The game is saved." |
| Expired invitation | "That invitation has expired." + start your own |
| They're busy | "<name> is in another game. Try again in a bit." |
| Duo ended mid-game | the existing Duo-ended flow |
| After dark off | the shelf isn't shown; a direct link says "After dark is off in this Duo." |
| Result | one line, a stub, Rematch / Talk about it / Back to games |

## Accessibility

Boards are real buttons with names ("Row 2, column 3, empty", "Line between
dot 6 and dot 7", "Column 4, 3 free"); the other person's move is announced in
a polite live region ("Kavya took the middle"); shape backs every colour;
44px hit areas (Dots & Boxes lines get padded hit strips); canvas games expose
their state as text beside the canvas and have button controls (left/right,
aim and power sliders) in addition to gestures; checked at Android's 200% font
scale.

## Testing and proof

- Backend: pytest per rule module (legal/illegal moves, turns, completion,
  views hide sealed answers, randomness stored once), service tests for
  start/answer/race conditions, migration test, content parity test,
  realtime tests for the swim relay. Full suite green.
- App: Vitest for every `lib/games` module (including determinism of physics
  and swim given the same inputs, and rollback equivalence), parsers, the
  recommendation and Your move priority, `palette.test.ts` pairings.
- E2E (Playwright, real stack): two browsers in one Duo play SPS, Book Cricket,
  Tic-tac-toe and Truth or Dare end to end; After dark opt-in both sides.
- Motion: every new motion scrubbed frame by frame at phone size (paused and
  seeked animations), reduced-motion path checked.
- Performance: Chrome trace at 4× CPU throttle for Games scroll, a Carrom
  shot and a Swim Team run; no long frames over 50 ms.
- Code review: each wave reviewed by parallel reviewers before the next starts.

## Landing page and docs

- `src/landing/sections/Rooms.tsx`: the rooms posters become "What you can do
  in a Duo": the Duo home and a strip of game drawings (the same marks), with
  the true list of games; no fake people, no claims.
- FAQ: what After dark is (both must switch it on), that nothing in a Duo is
  public, games keep no scores beyond one game.
- PRODUCT.md (Duo capabilities), DESIGN.md (two pens, paper types, motion
  verbs), AGENTS.md (games-played rule, After dark rule, live game rules),
  ARCHITECTURE.md (rules package, live games).

## Waves (each one shippable)

1. Foundation + Wave 1: migration and enums, rules package split, new home,
   Games screen, cover, motion primitives, marks; Who's More Likely, Never
   Have I Ever, Stone Paper Scissors, Name Place Animal Thing, Book Cricket.
2. Turn games: Tic-tac-toe, Dots & Boxes, Drop Four, Petals, Rough Sketch.
3. Desk games: Carrom, Pen Fight (physics). **Parked on 2026-11-24**: see [`docs/06-ideas-and-backlog/duo-wave3-desk-games.md`](../../06-ideas-and-backlog/duo-wave3-desk-games.md).
4. After dark: opt-in, the two After Dark packs, Truth or Dare, Egg Race,
   Swim Team (realtime).
5. Landing page and docs; final whole-Duo verification.

## Left to the builder

- Exact copy of each card and line, within the voice rules.
- Physics constants (friction, restitution, power curve) tuned by feel.
- Maze size and Swim Team speed/obstacle density, tuned so a first swim lasts
  about a minute.

## Calls I made (Abhay to check)

- After Dark packs are separate kinds, so the server can refuse them cleanly.
- Carrom and Pen Fight accept the shooter's simulated result rather than
  simulating on the server (the server is Python; the game is casual and
  between two matched people).
- Egg Race validates the path server-side; times are the client's.
- Swim Team stores nothing but the final distance.
