import { hasReducedMotionListener, prefersReducedMotion } from "framer-motion";

/**
 * The one switch for reduced motion: the browser's `prefers-reduced-motion`,
 * or Android's "Remove animations" as the app shell reports it.
 *
 * Neither Android System WebView nor Chrome turns "Remove animations" into the
 * media query, so the Android app reads the setting itself and offers it as
 * `window.CampusCrushMotion.reduceMotion()` (MotionSetting.java), sending
 * `campuscrush:motion` whenever the app comes back to the front, since that's
 * the only time it can have changed.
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

/** Whether the Android app says animations are off. False anywhere else. */
function shellReduces(): boolean {
  const bridge = (window as { CampusCrushMotion?: MotionBridge }).CampusCrushMotion;
  try {
    return bridge?.reduceMotion?.() === true;
  } catch {
    return false;
  }
}

let following = false;

/** Starts keeping framer and <html> in step with the setting. Call once, before the first render. */
export function followReducedMotion(): void {
  if (following) return;
  following = true;
  const media = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  const apply = () => {
    const reduce = media?.matches === true || shellReduces();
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
