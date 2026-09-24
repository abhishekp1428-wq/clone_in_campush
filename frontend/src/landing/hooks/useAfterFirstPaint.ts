import { startTransition, useEffect, useState } from "react";

/**
 * False for the first paint, then true — set inside a transition, so whatever
 * it reveals renders in small slices that never hold up a frame or a tap.
 * The landing page uses it to paint the hero first and build the rest of the
 * page right after, instead of making a phone lay out all of it before
 * showing anything.
 */
export function useAfterFirstPaint(): boolean {
  const [painted, setPainted] = useState(false);

  useEffect(() => {
    // One frame to get painted, the next to know it has been.
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => startTransition(() => setPainted(true)));
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, []);

  return painted;
}
