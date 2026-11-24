import { hasReducedMotionListener, prefersReducedMotion } from "framer-motion";

/**
 * The one switch for reduced motion: Android's "Remove animations" as the app
 * shell reports it, or, anywhere else, the browser's `prefers-reduced-motion`.
 *
 * In the Android app the WebView's media query can't be trusted with it. It
 * reads the setting once, as the WebView's process starts, and never again:
 * turn animations off with the app open and it carries on moving; turn them
 * back on and it stays still until the app is closed. So the app reads the
 * setting itself and offers it as `window.CampusCrushMotion.reduceMotion()`
 * (MotionSetting.java), sending `campuscrush:motion` whenever it comes back to
 * the front, since that's the only time the setting can have changed. Where
 * the shell answers, its answer is the setting.
 *
 * Everything already asks framer: every `useReducedMotion()` and `MotionConfig
 * reducedMotion="user"` read framer's own `prefersReducedMotion`. So this
 * becomes that value's only writer, rather than every caller learning about
 * the shell. CSS gets the same answer as `data-reduced-motion="reduce"` on
 * <html>, which index.css treats as it treats the media query.
 *
 * As with the media query, a screen already showing keeps what it read when it
 * appeared; the next one follows the new setting.
 */

/** Sent by the Android app as it comes back to the front. */
export const MOTION_SETTING_EVENT = "campuscrush:motion";

interface MotionBridge {
  reduceMotion?: () => boolean;
}

/** Whether the Android app says animations are off; null where there's no app shell to ask. */
function shellReduces(): boolean | null {
  const bridge = (window as { CampusCrushMotion?: MotionBridge }).CampusCrushMotion;
  if (typeof bridge?.reduceMotion !== "function") return null;
  try {
    return bridge.reduceMotion() === true;
  } catch {
    return null;
  }
}

let following = false;

/** Starts keeping framer and <html> in step with the setting. Call once, before the first render. */
export function followReducedMotion(): void {
  if (following) return;
  following = true;
  const media = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  const apply = () => {
    const reduce = shellReduces() ?? media?.matches === true;
    prefersReducedMotion.current = reduce;
    if (reduce) document.documentElement.dataset.reducedMotion = "reduce";
    else delete document.documentElement.dataset.reducedMotion;
  };
  // Framer starts its own listener (on the media query alone) unless one is running.
  hasReducedMotionListener.current = true;
  media?.addEventListener("change", apply);
  window.addEventListener(MOTION_SETTING_EVENT, apply);
  apply();
}
