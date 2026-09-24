import { useCallback, useEffect, useRef } from "react";

/**
 * Returns `schedule(callback, ms)`: a setTimeout whose pending callbacks are all
 * cleared when the component unmounts, so delayed steps never fire on a screen
 * the user already left.
 */
export function useTimeouts(): (callback: () => void, ms: number) => void {
  const timers = useRef<number[]>([]);

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach((id) => window.clearTimeout(id));
  }, []);

  return useCallback((callback: () => void, ms: number) => {
    timers.current.push(window.setTimeout(callback, ms));
  }, []);
}
