import { motion, useMotionValue, useReducedMotion, useSpring } from "framer-motion";
import { useRef, type PointerEvent, type ReactNode } from "react";
import { SPRINGS } from "../tokens";

/** How far (px) the content leans toward the pointer at most. */
const PULL = 10;

/**
 * A slight pull toward the cursor, for the page's main buttons. Only for a
 * precise pointer (a mouse or trackpad): touch gets the plain button.
 */
export function Magnetic({ children, className }: { children: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const x = useSpring(useMotionValue(0), SPRINGS.follow);
  const y = useSpring(useMotionValue(0), SPRINGS.follow);

  const onMove = (event: PointerEvent<HTMLDivElement>) => {
    if (reduce || event.pointerType !== "mouse") return;
    const box = ref.current?.getBoundingClientRect();
    if (!box) return;
    x.set(((event.clientX - box.left) / box.width - 0.5) * 2 * PULL);
    y.set(((event.clientY - box.top) / box.height - 0.5) * 2 * PULL);
  };
  const reset = () => {
    x.set(0);
    y.set(0);
  };

  return (
    <motion.div
      ref={ref}
      onPointerMove={onMove}
      onPointerLeave={reset}
      style={{ x, y }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
