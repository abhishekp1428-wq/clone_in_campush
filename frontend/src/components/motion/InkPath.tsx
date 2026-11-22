import { cubicBezierAsString, useReducedMotion } from "framer-motion";
import { useLayoutEffect, useRef } from "react";
import { INK_EASE, INK_MS } from "@/lib/motion";

interface InkPathProps {
  /** The stroke, in the parent `<svg>`'s coordinates. */
  d: string;
  /** Whether the move has been made. Turning true draws it; turning false takes it back at once. */
  drawn: boolean;
  /**
   * The pen, a whole colour: `YOU` (`hsl(var(--primary))`) or `THEM`
   * (`hsl(var(--ink))`) from `games/marks/papers`. A bare `var(--primary)` is
   * an HSL triple, not a colour, and draws nothing.
   */
  stroke: string;
  /** Stroke width, in the parent `<svg>`'s units. */
  width: number;
  /** Seconds before the pen touches down. */
  delay?: number;
}

/*
 * The path is measured as 1 long (`pathLength`), so one dash covers all of it
 * and the offset says how much is still to draw. The gap is twice the path so
 * a hidden stroke has no dash ending on it: round caps would draw that as a dot.
 */
const DASHES = "1 2";
const EASING = cubicBezierAsString(INK_EASE);

/**
 * Ink: a move drawing itself along its own path — an X, a line, a ring round
 * a pick. Goes inside an `<svg>`. It draws when `drawn` turns true; a move
 * already made when it appears is shown drawn, not replayed. With reduced
 * motion the stroke is simply there.
 */
export function InkPath({ d, drawn, stroke, width, delay = 0 }: InkPathProps) {
  const reduce = useReducedMotion();
  const ref = useRef<SVGPathElement>(null);
  // What `drawn` was last time, so only a change draws: StrictMode's second
  // mount sees the same value and leaves it.
  const wasDrawn = useRef(drawn);

  useLayoutEffect(() => {
    const turnedOn = drawn && !wasDrawn.current;
    wasDrawn.current = drawn;
    const path = ref.current;
    if (!turnedOn || reduce || !path || typeof path.animate !== "function") return;
    // Starts before the first paint, so the finished stroke is never seen first.
    const stroke = path.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], {
      duration: INK_MS,
      delay: delay * 1000,
      easing: EASING,
      // Undrawn while it waits; once done, the path's own drawn state shows.
      fill: "backwards",
    });
    return () => stroke.cancel();
    // `delay` is read when the stroke starts; changing it later shouldn't redraw.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawn, reduce]);

  return (
    <path
      ref={ref}
      d={d}
      pathLength={1}
      fill="none"
      stroke={stroke}
      strokeWidth={width}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeDasharray={DASHES}
      strokeDashoffset={drawn ? 0 : 1}
      visibility={drawn ? undefined : "hidden"}
    />
  );
}
