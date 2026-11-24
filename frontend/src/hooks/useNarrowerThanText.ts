import { useLayoutEffect, useState } from "react";
import { useStableCallback } from "./useStableCallback";

/** Sent by the Android app once it has changed the WebView's text size (MainActivity). */
export const TEXT_ZOOM_EVENT = "campuscrush:textzoom";

/** The root's font size as the phone draws it, in CSS px (16 at normal text). */
function drawnRem(): number {
  return parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
}

/** An element's content-box width, in CSS px (0 when it isn't laid out). */
export function contentWidth(el: HTMLElement): number {
  const style = getComputedStyle(el);
  const padding = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
  return Math.max(0, el.clientWidth - padding);
}

/*
 * When the size text is drawn at changes, every measurer measures again.
 *
 * A ResizeObserver can't be trusted with that alone: Android's text size
 * grows the glyphs but not the width of a box laid out by the screen (a game
 * row, the tab bar), so those boxes never resize. So there's one shared watch
 * for every measurer: the app's `campuscrush:textzoom` (MainActivity, after
 * it changes the text size live); a line of 1rem text that grows or shrinks
 * (a browser's own font-size setting, or the text size anywhere else); and a
 * window resize (rotation, browser zoom). The pinch-zoom visual viewport
 * changes neither layout widths nor font sizes, so it isn't watched.
 */
const textSizeListeners = new Set<() => void>();
let stopWatchingTextSize: (() => void) | null = null;

function startWatchingTextSize(): () => void {
  const notify = () => textSizeListeners.forEach((listener) => listener());
  // The new size is laid out by the next frame: measure now, and again then.
  const zoomed = () => {
    notify();
    requestAnimationFrame(notify);
  };
  window.addEventListener(TEXT_ZOOM_EVENT, zoomed);
  window.addEventListener("resize", notify);
  let probe: HTMLSpanElement | null = null;
  let observer: ResizeObserver | null = null;
  if (typeof ResizeObserver === "function" && document.body) {
    probe = document.createElement("span");
    probe.setAttribute("aria-hidden", "true");
    probe.style.cssText =
      "position:absolute;top:0;left:0;visibility:hidden;pointer-events:none;font-size:1rem;line-height:1;white-space:nowrap";
    probe.textContent = "0";
    document.body.append(probe);
    observer = new ResizeObserver(notify);
    observer.observe(probe);
  }
  return () => {
    window.removeEventListener(TEXT_ZOOM_EVENT, zoomed);
    window.removeEventListener("resize", notify);
    observer?.disconnect();
    probe?.remove();
  };
}

function watchTextSize(listener: () => void): () => void {
  textSizeListeners.add(listener);
  stopWatchingTextSize ??= startWatchingTextSize();
  return () => {
    textSizeListeners.delete(listener);
    if (textSizeListeners.size === 0) {
      stopWatchingTextSize?.();
      stopWatchingTextSize = null;
    }
  };
}

/**
 * Runs `measure` on the element `ref` is put on: once as it mounts, before the
 * first paint; whenever it resizes; and whenever the size text is drawn at
 * changes. `measure` sets state. From the observers that renders on the next
 * task, never inside the observer's own callback, so a layout that changes
 * the element's height (rows stacking) can't set off the "ResizeObserver loop
 * completed with undelivered notifications" error.
 */
export function useMeasured<T extends HTMLElement>(measure: (el: T) => void): (node: T | null) => void {
  const run = useStableCallback(measure);
  const [node, setNode] = useState<T | null>(null);
  useLayoutEffect(() => {
    if (!node) return;
    run(node);
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(() => run(node)) : null;
    observer?.observe(node);
    const stop = watchTextSize(() => run(node));
    return () => {
      observer?.disconnect();
      stop();
    };
  }, [node, run]);
  return setNode;
}

/**
 * Whether an element is narrower than `rem` rems of text as this phone draws
 * text: the test a `@max-[…rem]` container query means, but one that holds at
 * any text size.
 *
 * A container query can't be trusted with that. Android's text size (the
 * WebView's text zoom) doubles every font but not the rem a query measures
 * with, so at 200% a sheet still reads as wide and its columns split words
 * mid-word. The root's computed font size does follow it (32px at 200%), and
 * a browser's own font-size setting, and browser zoom narrows the element
 * instead. So this measures both, as it mounts (before the first paint), as
 * it resizes, and as the text size changes (useMeasured). Not laid out (as in
 * tests), it's not narrow. Put `ref` on the element whose width decides.
 *
 * `textScale` is how much larger than written the phone draws text (2 at
 * Android's 200%), for a drawing whose words should stay the drawing's size.
 * In the installed app only the phone's text size moves the root's font size;
 * a desktop browser's font-size setting would too, without growing px text.
 */
export function useNarrowerThanText<T extends HTMLElement>(
  rem: number,
): { ref: (node: T | null) => void; narrow: boolean; textScale: number } {
  const [{ narrow, textScale }, setMeasured] = useState({ narrow: false, textScale: 1 });
  const ref = useMeasured<T>((el) => {
    const width = contentWidth(el);
    const drawn = drawnRem();
    const next = { narrow: width > 0 && width < rem * drawn, textScale: drawn / 16 };
    setMeasured((now) => (now.narrow === next.narrow && now.textScale === next.textScale ? now : next));
  });
  return { ref, narrow, textScale };
}

/** Just the text scale (see above), measured on `ref`'s element. */
export function useTextScale<T extends HTMLElement>(): { ref: (node: T | null) => void; textScale: number } {
  const { ref, textScale } = useNarrowerThanText<T>(0);
  return { ref, textScale };
}
