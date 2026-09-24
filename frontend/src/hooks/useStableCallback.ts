import { useCallback, useLayoutEffect, useRef } from "react";

/**
 * A callback whose identity never changes but that always runs the latest
 * `fn`. Lets memoised children (like the swipe cards) skip re-rendering when a
 * parent re-renders mid-animation.
 */
export function useStableCallback<A extends unknown[], R>(
  fn: (...args: A) => R,
): (...args: A) => R {
  const ref = useRef(fn);
  useLayoutEffect(() => {
    ref.current = fn;
  });
  return useCallback((...args: A) => ref.current(...args), []);
}
