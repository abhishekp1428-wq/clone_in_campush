// The landing page's design tokens.
//
// The page is one evening on campus. It opens in late-afternoon light, deepens
// through dusk as the story moves from browsing to meeting, and spends its
// middle in the dark — which is where a Duo actually happens, and where the
// phone screens read brightest. That progression is what `SURFACE` encodes:
// sections declare where in the evening they sit, and take their foreground,
// muted and hairline colours from it.
//
// Colours and fonts come from the app's CSS variables, so the site and the
// product read as one brand.
import type { Transition } from "framer-motion";

/** The content column. Wide: the page's subject is a screen, and it needs room. */
export const CONTAINER = "mx-auto w-full max-w-[88rem] px-5 sm:px-8 lg:px-14";

/** A narrower measure for reading — prose should not run the full width. */
export const PROSE = "max-w-[34rem]";

/** Vertical rhythm. `tight` is for beats that belong to the one above them. */
export const SECTION_Y = "py-20 sm:py-28 lg:py-40";
export const SECTION_Y_TIGHT = "py-14 sm:py-20 lg:py-24";

/** Anchored sections clear the fixed navbar. */
export const ANCHOR = "scroll-mt-16";

/**
 * Where a section sits in the evening. Each is a complete set: a ground, the
 * words on it, the quieter words, and the hairline that divides things. Using
 * them together is what keeps a dark section from being a light one with the
 * colours swapped.
 */
export const SURFACE = {
  /** Late afternoon. The hero, and the close. */
  day: {
    bg: "bg-[hsl(36_38%_97%)] text-[hsl(280_22%_13%)]",
    fg: "text-[hsl(280_22%_13%)]",
    muted: "text-[hsl(280_10%_42%)]",
    line: "border-[hsl(33_26%_88%)]",
    ring: "ring-[hsl(33_26%_88%)]",
    card: "bg-white",
    accent: "text-[hsl(350_62%_46%)]",
  },
  /** The light goes warm and low. */
  dusk: {
    bg: "bg-[hsl(28_44%_93%)] text-[hsl(280_24%_15%)]",
    fg: "text-[hsl(280_24%_15%)]",
    muted: "text-[hsl(280_12%_40%)]",
    line: "border-[hsl(28_28%_85%)]",
    ring: "ring-[hsl(28_28%_85%)]",
    card: "bg-[hsl(36_50%_98%)]",
    accent: "text-[hsl(350_62%_44%)]",
  },
  /** After dark. */
  night: {
    bg: "bg-[hsl(282_32%_13%)] text-white",
    fg: "text-white",
    muted: "text-white/60",
    line: "border-white/12",
    ring: "ring-white/12",
    card: "bg-white/[0.06]",
    accent: "text-[hsl(350_85%_76%)]",
  },
  /** The middle of the night: the Duo, the rooms. The darkest the page goes. */
  deep: {
    bg: "bg-[hsl(284_44%_8%)] text-white",
    fg: "text-white",
    muted: "text-white/55",
    line: "border-white/10",
    ring: "ring-white/10",
    card: "bg-white/[0.05]",
    accent: "text-[hsl(350_85%_76%)]",
  },
} as const;

export type SurfaceName = keyof typeof SURFACE;

/**
 * Type scale. Fraunces sets the headlines, Inter everything else.
 *
 * Deliberately larger than a typical marketing page: the previous scale topped
 * out around 5.8rem, which left a 1440px screen looking mostly empty. A
 * headline here is meant to be the thing you see, not a label above the thing.
 */
export const TYPE = {
  /** The one headline on the page that gets to be this big. */
  hero: "font-display text-[clamp(2.2rem,8.5vw,8rem)] leading-[0.95] tracking-[-0.035em] sm:leading-[0.92] sm:tracking-[-0.04em]",
  h2: "font-display text-[clamp(1.8rem,4.6vw,4rem)] leading-[1.05] tracking-[-0.025em] text-balance sm:leading-[1.0] sm:tracking-[-0.03em]",
  h3: "font-display text-[clamp(1.35rem,2.4vw,2rem)] leading-[1.1] tracking-[-0.02em]",
  lead: "text-[1.0rem] leading-[1.65] sm:text-[1.15rem]",
  body: "text-[0.95rem] leading-[1.7]",
  /**
   * Small type that carries real information — a step's position in a sequence,
   * a price's period. Not a label restating the heading underneath it.
   */
  meta: "text-[0.75rem] leading-none tracking-[0.02em]",
} as const;

/** One easing family across the page: fast out, long settle. */
export const EASE = [0.22, 1, 0.36, 1] as const;

export const DURATION = {
  quick: 0.22,
  base: 0.55,
  slow: 0.9,
} as const;

/** Springs are near critically damped: they arrive, they don't wobble. */
export const SPRINGS = {
  soft: { type: "spring", stiffness: 140, damping: 22, mass: 0.9 },
  snappy: { type: "spring", stiffness: 380, damping: 32 },
  /** Pointer-follow (tilt, magnetic buttons): slow enough to feel weighty. */
  follow: { type: "spring", stiffness: 150, damping: 18, mass: 0.6 },
} as const satisfies Record<string, Transition>;

/** How much of a section must be on screen before its entrance plays. */
export const IN_VIEW = { once: true, amount: 0.3 } as const;

/** Soft paper grain, as a tiny inline SVG (no request, no canvas). */
export const GRAIN =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 .55 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";
