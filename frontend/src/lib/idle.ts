/**
 * Runs `task` when the browser has a spare moment (or soon, where idle
 * callbacks don't exist), and returns a cancel. Use it for work that mustn't
 * compete with a screen that's still animating in: saving, warming up a player.
 */
export function whenIdle(task: () => void, withinMs = 400): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(task, { timeout: withinMs });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(task, Math.min(200, withinMs));
  return () => window.clearTimeout(id);
}

/**
 * Like `whenIdle`, but not until the screen has stopped animating. Idle time
 * exists *during* an entrance — animations run off the main thread — so work
 * heavy enough to freeze one has to wait for it to finish first.
 */
export function whenSettled(task: () => void, afterMs = 900, withinMs = 1200): () => void {
  let cancelIdle: (() => void) | null = null;
  const timer = window.setTimeout(() => {
    cancelIdle = whenIdle(task, withinMs);
  }, afterMs);
  return () => {
    window.clearTimeout(timer);
    cancelIdle?.();
  };
}
