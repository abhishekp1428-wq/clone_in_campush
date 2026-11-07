import { motion, useReducedMotion, useScroll, useTransform } from "framer-motion";
import { useRef, type ReactNode } from "react";

/**
 * A sheet that arrives a little crooked, pivoting on its top-left corner, and
 * settles straight as it reaches the top of the screen. The corner stays attached
 * to whatever is above it, so the wedge only ever opens on the right, and it's
 * scrubbed by the scroll, so it moves exactly as far as the visitor does.
 */
export function SheetOver({ children }: { children: ReactNode }) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "start start"] });
  const rotate = useTransform(scrollYProgress, [0, 1], [2.4, 0]);

  return (
    <motion.div
      ref={ref}
      style={{ rotate: reduce ? 0 : rotate, transformOrigin: "0% 0%" }}
      className="relative shadow-[0_-18px_40px_-20px_hsl(311_70%_3%/0.55)]"
    >
      {children}
    </motion.div>
  );
}
