import { useCallback, useEffect } from "react";
import type { FocusEvent, PointerEvent } from "react";

/** Only part of the Network Information API, which not every browser has. */
type WithConnection = Navigator & {
  connection?: { saveData?: boolean; effectiveType?: string };
};

/** Data saver, or a connection too slow to spend on something maybe unused. */
function savingData(): boolean {
  const connection = (navigator as WithConnection).connection;
  return Boolean(connection?.saveData) || /(^|-)2g$/.test(connection?.effectiveType ?? "");
}

/** Long enough after load for the hero's photos and fonts to have arrived. */
const SETTLE_MS = 4000;

/**
 * Fetches the app while the visitor reads, so "Join" opens it at once. It
 * waits until the page has loaded and settled and the phone is idle, and skips
 * that on data saver or 2G; touching or focusing any link into the app fetches
 * it right then instead. Returns handlers for the page's root element.
 */
export function usePreloadApp(preload: () => Promise<unknown>) {
  const run = useCallback(() => {
    // A failed prefetch is harmless: the link retries the import on click.
    preload().catch(() => undefined);
  }, [preload]);

  useEffect(() => {
    if (savingData()) return;
    let idle: number | undefined;
    let timer: number | undefined;
    const whenIdle = () => {
      if (typeof window.requestIdleCallback === "function") {
        idle = window.requestIdleCallback(run, { timeout: 4000 });
      } else {
        run();
      }
    };
    const schedule = () => {
      timer = window.setTimeout(whenIdle, SETTLE_MS);
    };
    if (document.readyState === "complete") schedule();
    else window.addEventListener("load", schedule, { once: true });
    return () => {
      window.removeEventListener("load", schedule);
      if (idle !== undefined) window.cancelIdleCallback(idle);
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [run]);

  const onIntent = useCallback(
    (event: PointerEvent<HTMLElement> | FocusEvent<HTMLElement>) => {
      const target = event.target;
      // App links are the page's only root-relative links (anchors start with #).
      if (target instanceof Element && target.closest('a[href^="/"]')) run();
    },
    [run],
  );

  return { onPointerDownCapture: onIntent, onFocusCapture: onIntent };
}
