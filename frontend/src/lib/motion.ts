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
