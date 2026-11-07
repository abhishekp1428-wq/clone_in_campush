// The landing page's design tokens.
//
// The page is the campus noticeboard. Its ground is the aubergine board; between
// sections it cuts hard to whole fields of flat paper colour, the way one poster
// sits on top of the next. A section declares its field and takes its words from
// it, which keeps every pairing above 4.5:1.
//
// Colours and fonts come from the app's CSS variables, so the site and the
// product are the same brand.
import type { Transition } from "framer-motion";

/** The content column. */
export const CONTAINER = "mx-auto w-full max-w-[84rem] px-5 sm:px-8 lg:px-12";

/** Vertical rhythm. */
export const SECTION_Y = "py-20 sm:py-28 lg:py-36";

/** Anchored sections clear the fixed navbar. */
export const ANCHOR = "scroll-mt-20";

/** The flat fields a section can sit on: the ground, its words, its quieter words, its rule. */
export const FIELD = {
  board: {
    bg: "bg-background text-foreground",
    muted: "text-muted-foreground",
    line: "border-border",
  },
  rani: {
    bg: "bg-primary text-ink",
    muted: "text-ink/80",
    line: "border-ink/25",
  },
  marigold: {
    bg: "bg-marigold text-ink",
    muted: "text-ink/80",
    line: "border-ink/25",
  },
  paper: {
    bg: "bg-paper text-ink",
    muted: "text-ink/75",
    line: "border-ink/15",
  },
  wine: {
    bg: "bg-[hsl(332_66%_17%)] text-foreground",
    muted: "text-foreground/80",
    line: "border-foreground/20",
  },
} as const;

export type FieldName = keyof typeof FIELD;

/**
 * Type. Shrikhand is for feeling, the condensed shout is for facts said loudly,
 * and Anek Latin carries the rest. Headings hold one colour: no gradients, no
 * dimmed half, no kicker above them.
 */
export const TYPE = {
  hero: "font-display text-[clamp(2.9rem,12.4vw,5.1rem)] leading-[1.05] lg:text-[clamp(3.5rem,5.8vw,5.1rem)]",
  h2: "font-display text-[clamp(2.35rem,8vw,4.6rem)] leading-[1.06] text-balance",
  shout: "font-shout uppercase text-[clamp(3.1rem,14.5vw,9.5rem)] leading-[0.92]",
  h3: "font-title text-[1.45rem] leading-[1.15] sm:text-[1.6rem]",
  lead: "text-[1.15rem] leading-[1.45] sm:text-[1.32rem]",
  body: "text-[1.075rem] leading-[1.5]",
  meta: "text-[0.9rem] leading-snug font-medium",
} as const;

/** One easing family across the page: fast out, long settle. */
export const EASE = [0.22, 1, 0.36, 1] as const;

export const DURATION = {
  quick: 0.22,
  base: 0.55,
  slow: 0.8,
} as const;

/** Springs are near critically damped: they arrive, they don't wobble. */
export const SPRINGS = {
  /** A sheet landing on the board. */
  sheet: { type: "spring", stiffness: 300, damping: 30 },
  /** A sticker being pressed on: the one place a little overshoot is allowed. */
  sticker: { type: "spring", stiffness: 420, damping: 22 },
} as const satisfies Record<string, Transition>;

/** How much of a block must be on screen before its entrance plays. */
export const IN_VIEW = { once: true, amount: 0.3 } as const;
