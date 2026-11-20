import { cubicBezierAsString, useReducedMotion } from "framer-motion";
import { type ReactNode, useLayoutEffect, useRef } from "react";
import { EASE_OUT_QUINT, UNFOLD_MS } from "@/lib/motion";
import { cn } from "@/lib/utils";

interface UnfoldProps {
  /** Show the chit. It unfolds each time it appears; give it a new `key` to unfold another. */
  open: boolean;
  /** The chit's own classes (paper, size). No transform: the unfold and the crook are its transform. */
  className?: string;
  children: ReactNode;
}

/** At rest a chit sits 1° crooked, as one dropped on a desk does. */
const REST = "rotate(-1deg)";
const EASE = cubicBezierAsString(EASE_OUT_QUINT);
/*
 * It opens from its fold along the top edge: a thin strip that springs past
 * flat, tipping the other way, then settles on its crook. Each leg eases on
 * its own, as the keyframes of a CSS animation do.
 */
const UNFOLD: Keyframe[] = [
  { transform: "scaleY(0.08) rotate(-4deg)", opacity: 0.2, easing: EASE },
  { transform: "scaleY(1.04) rotate(1deg)", opacity: 1, offset: 0.55, easing: EASE },
  { transform: `scaleY(1) ${REST}`, opacity: 1 },
];

/**
 * Unfold: a chit opening from its fold, for Pick a chit. Rare, so it's
 * allowed some delight. Only shown while `open`; with reduced motion it's
 * simply there.
 */
export function Unfold({ open, className, children }: UnfoldProps) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const chit = ref.current;
    if (!open || reduce || !chit || typeof chit.animate !== "function") return;
    // Before the first paint, so the open chit is never seen before it unfolds.
    const unfold = chit.animate(UNFOLD, { duration: UNFOLD_MS });
    return () => unfold.cancel();
  }, [open, reduce]);

  if (!open) return null;
  return (
    <div ref={ref} className={cn("origin-top", className)} style={{ transform: REST }}>
      {children}
    </div>
  );
}
