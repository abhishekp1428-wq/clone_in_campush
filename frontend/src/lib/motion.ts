import type { Transition, Variants } from "framer-motion";

/** Smooth ease-out used by step transitions. */
export const EASE_OUT_QUINT = [0.22, 1, 0.36, 1] as const;

/**
 * Springs for the motion system. Timings elsewhere follow the same scale:
 * micro interactions ~0.12–0.22s, standard transitions ~0.2–0.4s, major ones
 * ~0.4–0.7s, the Match Moment and Duo reveals ~0.7–1.4s.
 */
// All springs are close to critically damped (damping ≈ 2·√stiffness): they
// settle quickly without the small overshoot-and-back that reads as jitter.
export const SPRING = {
  /** Sheets and panels. */
  sheet: { type: "spring", stiffness: 320, damping: 34 },
  /** Cards settling into the stack. */
  card: { type: "spring", stiffness: 320, damping: 34 },
  /** A card snapping back after a cancelled drag. */
  snap: { type: "spring", stiffness: 380, damping: 36 },
  /** Soft arrivals for reveals and the Match Moment. */
  soft: { type: "spring", stiffness: 180, damping: 25 },
} as const satisfies Record<string, Transition>;

/*
 * The paper verbs of the games (DESIGN.md, Motion), budgeted by how often
 * each is seen.
 */

/** Ink: a move draws itself along its path. Dozens a game, so nearly invisible. */
export const INK_MS = 160;
/** Ink's pen: quick to touch down, slowing into the end of the stroke. */
export const INK_EASE = [0.3, 0.7, 0.2, 1] as const;
/**
 * Ink as a transition: words and paper arrive in one Ink. Paper can move on
 * its spring but fades in this quickly, since a spring's slow tail on opacity
 * leaves it see-through for a while.
 */
export const INK = { duration: INK_MS / 1000, ease: INK_EASE } as const satisfies Transition;

/**
 * Stamp (DESIGN.md): arrives at 2.2x, slams past flat and sits crooked. The
 * spring is about half critically damped, so it overshoots on contact: the
 * slam. Used by the 3·2·1 count and Book Cricket's ball.
 */
export const STAMP = { type: "spring", stiffness: 720, damping: 30 } as const satisfies Transition;

/** Flip: Book Cricket's right page turning on the spine. Twelve a game, so it can't drag. */
export const FLIP_MS = 320;
/** The page lifts slowly, turns fast and comes down soft. */
export const FLIP_EASE = [0.45, 0.05, 0.3, 1] as const;

/** Unfold: a chit opening from its fold. Rare, so it's allowed a little delight. */
export const UNFOLD_MS = 420;

/**
 * Lift: a game's drawing growing from its row into the cover, and back. It
 * can be interrupted, so it's a spring: about 280ms to arrive (framer's
 * visualDuration 0.28 with no bounce), just under critically damped.
 */
export const LIFT = { type: "spring", stiffness: 350, damping: 37 } as const satisfies Transition;

/**
 * Slide between wizard steps. `custom` is the direction: >= 0 moves forward
 * (new content enters from the right), < 0 moves back.
 */
export const STEP_SLIDE_VARIANTS: Variants = {
  enter: (direction: number) => ({
    opacity: 0,
    x: direction >= 0 ? 32 : -32,
  }),
  center: {
    opacity: 1,
    x: 0,
    transition: { duration: 0.3, ease: EASE_OUT_QUINT },
  },
  exit: (direction: number) => ({
    opacity: 0,
    x: direction >= 0 ? -24 : 24,
    transition: { duration: 0.15, ease: "easeIn" },
  }),
};
