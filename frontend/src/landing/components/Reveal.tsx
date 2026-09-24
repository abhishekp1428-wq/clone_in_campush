import { motion } from "framer-motion";
import type { ReactNode } from "react";
import { DURATION, EASE, IN_VIEW } from "../tokens";

interface RevealProps {
  children: ReactNode;
  className?: string;
  delay?: number;
  /** How far it rises (px). */
  y?: number;
}

/** Content that settles into place as it scrolls into view — once, never on every pass. */
export function Reveal({ children, className, delay = 0, y = 26 }: RevealProps) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={IN_VIEW}
      transition={{ duration: DURATION.slow, ease: EASE, delay }}
    >
      {children}
    </motion.div>
  );
}
