import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Milliseconds before the first item rises, between items, and the latest start. */
const START_MS = 60;
const STEP_MS = 22;
const MAX_STEPS = 16;

interface RiseProps {
  /** Position in the cascade; later items start a little later. */
  index: number;
  className?: string;
  children: ReactNode;
}

/**
 * Fades an item up into place when it mounts — the cascade used for answer
 * options and lists. A CSS animation on a wrapper, so it runs on the compositor
 * and never fights framer-motion transforms on the child.
 */
export function Rise({ index, className, children }: RiseProps) {
  return (
    <div
      className={cn("animate-float-up", className)}
      style={{ animationDelay: `${START_MS + Math.min(index, MAX_STEPS) * STEP_MS}ms` }}
    >
      {children}
    </div>
  );
}
