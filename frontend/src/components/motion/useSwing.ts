import { animate, useMotionValue, useReducedMotion } from "framer-motion";
import { useCallback } from "react";

// How paper moves. Everything in Campus Crush is a sheet on a board, so its motion
// comes from that: it hangs from a pin, it tears along a line, it gets stamped.

/**
 * Paper hanging from a pin. A kick hands it angular velocity and a lightly damped
 * spring lets it swing back to rest, so a second kick adds to the swing already
 * under way instead of restarting it. Put `rotate` on a motion element, with its
 * transform origin at the pin, and keep CSS transitions off that element.
 */
export function useSwing(rest = 0) {
  const reduce = useReducedMotion();
  const rotate = useMotionValue(rest);
  const kick = useCallback(
    (velocity = 60) => {
      if (reduce) return;
      void animate(rotate, rest, {
        type: "spring",
        stiffness: 140,
        damping: 5,
        mass: 0.7,
        velocity: rotate.getVelocity() + velocity,
      });
    },
    [reduce, rest, rotate],
  );
  return { rotate, kick };
}
