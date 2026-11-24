import { useEffect } from "react";
import { useStableCallback } from "./useStableCallback";

/**
 * Android's Back (the button or the edge swipe), offered to the page first.
 *
 * The Android app sends this cancelable event before it steps back through
 * the WebView's history (MainActivity). A screen that leaves with its own
 * motion takes it by cancelling it, and then steps back itself when it's
 * done. Nobody takes it, or this isn't the app, and Back is history as before.
 */
export const APP_BACK_EVENT = "campuscrush:back";

/**
 * Takes Android's Back while this is mounted, whenever `take` says so (returns
 * true), and does whatever `take` did instead.
 */
export function useAppBack(take: () => boolean): void {
  const handle = useStableCallback(take);
  useEffect(() => {
    const onBack = (event: Event) => {
      if (!event.defaultPrevented && handle()) event.preventDefault();
    };
    window.addEventListener(APP_BACK_EVENT, onBack);
    return () => window.removeEventListener(APP_BACK_EVENT, onBack);
  }, [handle]);
}
