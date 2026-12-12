# Campus Crush design system

**The world: the campus noticeboard, after dark.** It's the one surface a whole college shares. Everything is a sheet of flat paper on an aubergine board: pinned, taped, stamped, torn. If a design decision is unclear, ask what paper would do.

## Colour

Colour carries meaning. Don't pick one because it looks nice; pick the job.

| Colour | Token | Job |
|---|---|---|
| **Rani** `#ff197c` | `primary` | You, and what you do: Like, the main action, the active tab. The logo's own pink. |
| **Marigold** `#fdb81f` | `gold`, `marigold` | What two people share and what gets kept: reasons, moments, stubs, section heads. |
| **Mor** (peacock) | `mor`, `success` | Live, right now, together: presence, success. |
| **Blush paper** `#fff0eb` | `paper` | Anything read or written on: inputs, sheets, printed posts, captions. |
| **Aubergine** `#21071c` | `background`, `ink` | The board. Never black. Also the words on bright paper. |
| **Lilac** | `plum`, `desk` | The fourth sheet, for variety on the wall; and the desk a game's paper lies on (`--desk`, which `.on-paper` never re-scopes). |
| **Clay** | `clay`, `glaze` | The chit bowl on the Games screen: the one thing there that isn't paper. |
| **A game's own paper** | `stock-parrot`, `stock-lemon`, `stock-sky`, `stock-coral` | The bright stock a game is played on: This or That's chart paper, each card cut from a pair (parrot and lemon, then sky and coral). Only that game's paper, never a button, words, or a state. |

Rani carries **aubergine words, never white**: 5.1:1 against 3.5:1. Surfaces are calibrated in OKLCH at hue 335 (lightness 0.185, 0.232, 0.279), so steps look even. `src/lib/palette.test.ts` measures every text pairing against the real tokens and fails the build below 4.5:1.

`.on-paper` turns a whole subtree onto blush paper by re-scoping the tokens, so its contents need no special cases. Use it for bottom sheets and printed surfaces. `.field-paper` is a strip of paper to write on.

Avoid: tinted pills (`bg-primary/12`), gradients, glows, blurred blobs, glass. Use solid paper or nothing.

### Two pens

Inside a Duo two people write on the same page. **Your pen is rani, theirs is ink** (aubergine on paper): your X and their O, your initial in a box and theirs, your name and theirs on a score. Shape always backs colour, so a move reads without it. The pens are `YOU` and `THEM` in `components/duo/games/marks/papers.tsx` (`PEN_MINE` in the game screens). Marigold keeps (a finished game leaves a stub in Kept) and mor means they're here now, as everywhere else.

**Rani on a game's own paper needs an edge.** On the bright stocks rani alone is under 3:1, too faint for a mark that matters. So there it's always drawn over a slightly wider aubergine stroke, like the dark core of a gel-pen line (`ChartCard`'s ring, the flag on its strip).

## Games on paper

Each game is played on the paper it would be played on in a classroom, lying on the lilac desk: ruled notebook paper with its soft pink margin (Name Place Animal Thing), graph paper (Tic-tac-toe, Dots & Boxes), bright chart paper cut in two (This or That), a book's pages (Book Cricket), a folded chit (Never Have I Ever, Truth or Dare, and the bowl's chits in Pick a chit). The papers are drawn by `papers.tsx` (`Paper`, `RuledPaper`, `GraphPaper`, `Desk`).

**Game marks.** Every game has an authored SVG drawing of itself mid-play, on its own paper and in the two pens (`components/duo/games/marks/`, `GAME_MARKS`). One drawing serves everywhere from 36px in a row to 150px on its cover, and on the landing page. No raster thumbnails, icons or 3D renders in their place.

## Type

- **Shrikhand** (`font-display`): feeling and names. Screen titles, moments, a person's name. One weight, slanted by nature: never fake bold or italic. Never long text, never below about 1.2rem.
- **Anek Latin**: everything else.
  - `font-shout`: 75% wide, 800. Facts said loudly, section heads.
  - `font-title`: 92% wide, 700. Small headings on working screens.
  - Body: 400 to 600.

Anek has a small eye, so the named sizes sit a step above Tailwind's defaults. Nothing under 12px.

No kicker above a heading. No gradient text. Headings hold one colour.

## Shape

Paper has small radii: 0.5rem for notes, 0.9rem for fields, 1.1rem for cards. Actions are pills. Paper can sit a little crooked, and a note is never perfectly straight.

Kept things are stubs (`Stub`, `.stub`). Messages about state stay plain centred text on the board, never a card.

## Motion

Motion comes from how paper behaves, and is budgeted by how often it's seen.

| Verb | Where | How |
|---|---|---|
| **Tear** | A match | `TearStub`: two clipped copies along a toothed edge; ADMIT flies to one person, TWO to the other |
| **Stamp** | 3·2·1 reveals, Book Cricket's ball (SIX, OUT) | Arrives at 2.2×, slams past flat, sits crooked |
| **Ink** | Every move in a game: an X, a line, a circled pick | `InkPath`: the stroke draws along its path (`stroke-dashoffset`, `pathLength` 1). 160ms (`INK_MS`): dozens a game, so nearly invisible |
| **Flip** | Book Cricket's page | `PageFlip`: the right page turns on the spine (`rotateY`), the number lands at the end. 320ms (`FLIP_MS`) |
| **Unfold** | Pick a chit, on the Games screen | `Unfold`: the chit opens from its fold (`scaleY` from 0.08) and settles 1° crooked. 420ms (`UNFOLD_MS`) |
| **Deal** | This or That's next card | `ChartPad`: the answered card slides off up and to the left, opaque, as the next rises from the pad; its words come once the sheet is clear of them. 240ms (`DEAL`), after the ring's Ink. CSS transitions on a card that's already there, so it keeps time while the phone is busy and a quick tap can interrupt it |
| **Punch** | A match on This or That's strip | `TicketStrip`: a marigold hole scales in from 0.6 as its row prints (a row every 40ms, `PRINT_STAGGER`). 90ms (`PUNCH`) |
| **Lift** | Opening a game from a row | `useLift` (`motion/LiftFrom.tsx`): the mark grows from its row into the cover, measured rects rather than framer `layout`. A spring of about 280ms (`LIFT`), so it can be interrupted |
| **Staple** | A new Duo's first visit | The staple lands on the two passport photos with the stamp's curve (2.2× → 1). 300ms, once |
| **Slap** | Landing stickers | Overshoot on contact; peelable with a mouse |
| **Cover** | Landing scroll | `SheetOver`: a sheet pivots from its top-left corner and settles flat |
| **Iris** | Match Moment | Rani opens from the Like button with `clip-path` |

Rules:

- **Delight lives where it's rare.** A match can take 500ms. Something done 50 times a day stays under 300ms and mostly invisible.
- **Interruptible things use springs** (or a CSS transition), not keyframes.
- **Live signals stay small.** The typing dots (`TypingBubble`) take the shape of the other person's next bubble, enter in 160ms, and loop on CSS keyframes so they keep time while a keyboard is open and the list scrolls.
- **Transform and opacity only**, plus `clip-path` for the iris. Hover motion is gated to fine pointers.
- **A sheet never crosses live text.** Text scrolls with the page; only pictures pin. This is why `Hero` pins the poster and not the words. A diagonal edge moving through a sentence reads as a mistake, however good the frame looks.
- Every animation has a `useReducedMotion` path. Effects must start from where the element already is, so nothing important is hidden behind timing.

## Sample people

Fictional people appear **only on the landing page**, always labelled, always as cut-paper drawings (`PaperPortrait`), never as photographs. They're never shown in the app, which has real students or nobody. The parent site reuses the same drawings.
