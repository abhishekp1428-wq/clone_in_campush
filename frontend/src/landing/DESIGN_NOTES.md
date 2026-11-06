# Landing page: design notes

**Update, 2026-11-06:** the page no longer shows invented students, sample photos,
phone mock-ups or the hero film. Notes below about those are history.

Rewritten 2026-10-18. These are the decisions behind the current page, so the
next person changing it knows what was deliberate.

## The problem being solved

The previous page was well built but read as generic, and left a 1440px screen
looking mostly empty. Measured before the rewrite: the page was 10,672px tall
and content occupied roughly 55% of the viewport width, in a `max-w-6xl`
column, with the same cream ground from top to bottom.

It also carried four of the traits that read as a template rather than a
choice, all of them structural rather than cosmetic:

| Trait | Where |
|---|---|
| Warm cream + high-contrast serif + warm-clay accent | The whole page |
| A tracked-out label above every heading | Eight sections, each one restating its own heading ("Discover" above "Discover people, not profiles") |
| One phrase of each headline in italic + accent colour | All eight headlines |
| Numbered markers on content that is not a sequence | "01 Your campus / 02 Shared context / 03 Something to do" |

## The concept: one evening

The page runs as a single evening on campus. It opens in late-afternoon light,
deepens through dusk as the story moves from browsing to meeting, spends its
middle in the dark — where a Duo actually happens — and comes back up for the
practical sections before closing at night.

That gives the page tonal range with a *reason*, rather than alternating bands
for variety. It is also why the dark sections work: they were already the most
striking part of the old page, and now they are where the story is.

`SURFACE` in `tokens.ts` encodes it. A section declares `day`, `dusk`, `night`
or `deep` and takes its ground, foreground, muted text, hairline and card
colour from that one choice, which is what stops a dark section being a light
one with the colours swapped.

## What changed, and why

**Container.** `max-w-6xl` (1152px) → `max-w-[88rem]` (1408px). The subject of
this page is a screen; it needs room. Prose still runs at a readable measure
(`PROSE`, ~34rem) — the container is wide, the text is not.

**Type.** Headline ceiling went from 5.8rem to 8rem, h2 from 4.2rem to 4rem but
with a much tighter measure, so lines are long enough to read as sentences.
Both clamp down properly on phones: the first attempt set a 2.75rem floor,
which on a 390px screen produced a six-line headline filling half the viewport.

**No eyebrows.** All eight removed. A label that repeats the heading beneath it
costs a line and tells you nothing. Where small type genuinely carries
information — a step's place in a sequence, a price's period, "2 of 4" — the
section writes it with `TYPE.meta`.

**No single-phrase accents.** The `Headline` component still supports
`*asterisks*` for an italic accent, because the mechanism is sound; it is
simply not used. Type size carries the emphasis instead.

**Numbering only where there is a sequence.** `HowItWorks` keeps its 01–06
because joining → profile → discover → match → Duo → moment *is* an order.
`CampusStory`'s three were not a sequence and lost their numbers.

**`HowItWorks` stopped being six identical cards.** Same rounded corner, same
ring, same shadow on each, and the number printed twice per card. It is now one
numbered run separated by hairlines, in two columns — denser, and it reads as
the sequence it is.

## The one orchestrated motion

`ProductScroll` is the page's single motion idea: a phone that stays with you
while the writing beside it changes, crossfading between the real app screens
as each beat comes into view.

It is one sequence rather than five sections because the product is one loop
(the fifth beat, Campus, is the feed around it). Cutting it into separate
scroll-and-fade blocks is what made the old page read as a
feature list. Everything else on the page gets quiet entrances — scattered
effects on every card read as generated, and one orchestrated moment lands
harder than ten small ones.

**It uses CSS `position: sticky`, not GSAP's pin.** The first attempt pinned
with ScrollTrigger and pinned the wrong thing: `pin` took the grid *cell*,
which was 3,096px tall and already 128px down the viewport, so the phone sat
low and ran off the bottom of the screen. Sticky is what this pattern actually
wants — the browser holds the rail for exactly the length of its grid area,
with no pin spacing to reconcile. Lenis leaves sticky alone, which is the
reason it was chosen over a scroll-hijacking smoother.

ScrollTrigger is still used, but only to toggle which screen is showing.

## Smooth scrolling

`useSmoothScroll` runs Lenis, driven by GSAP's ticker rather than its own rAF.
Two loops means ScrollTrigger samples a scroll position Lenis has already moved
past, which shows up as the sticky phone lagging a frame behind the page. Two
details that are easy to get wrong and are handled there: the ticker reports
seconds while `raf` wants milliseconds, and GSAP's lag smoothing has to be off
or a stalled frame makes the phone jump.

It is scoped to the landing page. The app is a phone-frame UI where native
scrolling is what people expect, and the hook destroys the instance on unmount
so nothing leaks into it.

**Reduced motion turns it off entirely** — native scrolling, no pinning, no
scrubbing, and `ProductScroll` degrades to five stacked beats each carrying
its own phone. That is also the layout below `lg`.

## Constraints kept

- **"Join Campus Crush"** is asserted by `e2e/journey.spec.ts`. Don't rename it.
- The app's palette and fonts are the product's; the page uses them
  differently, it does not replace them. Fraunces and Inter are already
  subset and preloaded — swapping families would cost real loading time for no
  product gain.
- No fabricated social proof: no user counts, no testimonials, no
  compatibility percentages, no streaks. The product rules forbid them and the
  page has none.
- Crush+ Monthly shows "Monthly billing opens soon" because the API refuses
  that plan until MW-044 is done. Advertising a plan checkout will turn down is
  the kind of small dishonesty that costs trust.
