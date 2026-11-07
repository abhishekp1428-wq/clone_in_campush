import { motion, useReducedMotion } from "framer-motion";
import { Stub } from "@/components/ui/Stub";
import { EASE_OUT_QUINT } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** One edge of the tear, down the stub's middle, in percent. */
function tearEdge(): string[] {
  const teeth = 14;
  return Array.from({ length: teeth + 1 }, (_, i) => `${50 + (i % 2 === 0 ? -0.9 : 0.9)}% ${(i / teeth) * 100}%`);
}

const EDGE = tearEdge();
const LEFT_HALF = `polygon(0 0, ${EDGE.join(", ")}, 0 100%)`;
const RIGHT_HALF = `polygon(100% 0, ${EDGE.join(", ")}, 100% 100%)`;

interface TearStubProps {
  title: string;
  line: string;
  tone?: "paper" | "marigold" | "rani";
  /** Tear it. Each half leaves toward one of the two people in the moment. */
  torn: boolean;
  /** How long the halves take to leave, in seconds. */
  duration?: number;
  className?: string;
}

/**
 * A ticket that tears down the middle: "Admit two" becomes half for each of you.
 * Two copies of the stub, each clipped to one side of a toothed edge, so the tear
 * itself costs nothing to draw and the halves only move by transform.
 */
export function TearStub({ title, line, tone, torn, duration = 0.5, className }: TearStubProps) {
  const reduce = useReducedMotion();
  const half = (clip: string, side: -1 | 1) => (
    <motion.span
      aria-hidden
      className="absolute inset-0 block"
      style={{ clipPath: clip }}
      initial={false}
      animate={
        !torn
          ? { x: 0, y: 0, rotate: 0, scale: 1, opacity: 1 }
          : reduce
            ? { opacity: 0 }
            : { x: side * 58, y: -150, rotate: side * 16, scale: 0.62, opacity: [1, 1, 0] }
      }
      transition={{ duration, ease: EASE_OUT_QUINT, opacity: { duration, times: [0, 0.72, 1] } }}
    >
      <Stub title={title} line={line} tone={tone} className="max-w-none" />
    </motion.span>
  );

  return (
    <span className={cn("relative block w-full max-w-[17rem]", className)}>
      {/* Holds the height, and is what a screen reader hears. */}
      <span className="invisible block">
        <Stub title={title} line={line} tone={tone} className="max-w-none" />
      </span>
      <span className="sr-only">
        {title}. {line}
      </span>
      {half(LEFT_HALF, -1)}
      {half(RIGHT_HALF, 1)}
    </span>
  );
}
