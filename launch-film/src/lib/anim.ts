import { Easing, interpolate, spring, type SpringConfig } from "remotion";
import { FPS } from "../timing";

/** A long, confident deceleration: most of the move early, a soft landing. */
export const EASE_OUT = Easing.bezier(0.16, 1, 0.3, 1);
export const EASE_IN_OUT = Easing.bezier(0.65, 0, 0.35, 1);
export const EASE_IN = Easing.bezier(0.55, 0, 0.9, 0.3);
export const EASE_SOFT = Easing.bezier(0.33, 0, 0.2, 1);

/** 0 → 1 between two moments (seconds), eased and clamped. */
export function ramp(t: number, start: number, duration: number, easing = EASE_OUT): number {
  if (duration <= 0) return t >= start ? 1 : 0;
  return interpolate(t, [start, start + duration], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing,
  });
}

/** 1 while inside [start, end], fading in and out over `edge` seconds. */
export function held(t: number, start: number, end: number, edgeIn = 0.25, edgeOut = edgeIn): number {
  return Math.min(ramp(t, start, edgeIn, EASE_SOFT), 1 - ramp(t, end - edgeOut, edgeOut, EASE_SOFT));
}

export const SPRING_SOFT: Partial<SpringConfig> = { damping: 18, stiffness: 90, mass: 1 };
export const SPRING_SNAP: Partial<SpringConfig> = { damping: 14, stiffness: 180, mass: 0.8 };
export const SPRING_GENTLE: Partial<SpringConfig> = { damping: 26, stiffness: 70, mass: 1.1 };

/** A physical spring that starts at `start` seconds (0 before it). */
export function springAt(t: number, start: number, config: Partial<SpringConfig> = SPRING_SOFT): number {
  const frame = Math.round((t - start) * FPS);
  if (frame < 0) return 0;
  return spring({ frame, fps: FPS, config });
}

export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
