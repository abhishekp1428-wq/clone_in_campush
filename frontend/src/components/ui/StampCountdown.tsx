import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

interface StampCountdownProps {
  onDone: () => void;
  /** How long each number stays. The Duo reveal is quick; the camera check gives time to settle. */
  stepMs?: number;
  /** What the count is for, for screen readers. */
  label: string;
  /** The numbers' colour and size. */
  className?: string;
  /**
   * With reduced motion, skip the numbers and finish after this pause. Left
   * out, the numbers still count, fading instead of stamping: the camera check
   * needs the seconds to settle, whatever the motion setting.
   */
  reducedMotionPauseMs?: number;
}

/**
 * 3 · 2 · 1 in the app's Stamp: each number arrives at 2.2×, slams past flat
 * and sits crooked (DESIGN.md, Motion). Unmounting it calls it off; `onDone`
 * then never fires. With reduced motion it's a short pause instead.
 */
export function StampCountdown({
  onDone,
  stepMs = 420,
  label,
  className = "text-[7rem] text-marigold",
  reducedMotionPauseMs,
}: StampCountdownProps) {
  const reduce = useReducedMotion();
  const skip = reduce === true && reducedMotionPauseMs !== undefined;
  const [count, setCount] = useState(3);
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  });

  useEffect(() => {
    if (skip) {
      const timer = window.setTimeout(() => onDoneRef.current(), reducedMotionPauseMs);
      return () => window.clearTimeout(timer);
    }
    if (count === 0) {
      const timer = window.setTimeout(() => onDoneRef.current(), 0);
      return () => window.clearTimeout(timer);
    }
    const timer = window.setTimeout(() => setCount((n) => n - 1), stepMs);
    return () => window.clearTimeout(timer);
  }, [count, stepMs, skip, reducedMotionPauseMs]);

  return (
    <div
      className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
      role="status"
      aria-live="assertive"
    >
      <AnimatePresence mode="popLayout">
        {!skip && count > 0 && (
          <motion.span
            key={count}
            aria-hidden
            initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 2.2, rotate: -10 }}
            animate={reduce ? { opacity: 1 } : { opacity: 1, scale: 1, rotate: -3 }}
            exit={{ opacity: 0, transition: { duration: 0.09 } }}
            transition={reduce ? { duration: 0.12 } : { type: "spring", stiffness: 720, damping: 30 }}
            className={cn("font-display leading-none", className)}
          >
            {count}
          </motion.span>
        )}
      </AnimatePresence>
      <span className="sr-only">{label}</span>
    </div>
  );
}
