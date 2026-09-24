// The landing page's design tokens. The page is a full responsive website (the
// app itself is phone-only), so it keeps its own layout rhythm, type scale and
// motion timings here instead of scattering values through the sections. Colours
// and fonts come from the app's CSS variables, so both read as one brand.
import type { Transition } from "framer-motion";

/** Every section's content column. */
export const CONTAINER = "mx-auto w-full max-w-6xl px-5 sm:px-8 lg:px-10";

/** Vertical rhythm between story beats (a little tighter on phones). */
export const SECTION_Y = "py-20 sm:py-28 lg:py-36";

/** Anchored sections clear the fixed navbar. */
export const ANCHOR = "scroll-mt-16";

/** Type scale. Headlines are Fraunces; everything else is Inter. */
export const TYPE = {
  eyebrow: "text-[0.7rem] font-semibold uppercase tracking-[0.2em]",
  // Sized so it always sets as two lines: "Meet someone / worth knowing."
  hero: "font-display text-[clamp(3.1rem,10.5vw,6.2rem)] leading-[0.96] tracking-[-0.035em]",
  h2: "font-display text-[clamp(2.3rem,6.4vw,4.4rem)] leading-[1.02] tracking-[-0.03em] text-balance",
  h3: "font-display text-[1.55rem] leading-tight tracking-[-0.01em]",
  lead: "text-[1.05rem] leading-relaxed sm:text-lg",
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
