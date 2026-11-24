import { useCallback, useRef, useState } from "react";
import { flushSync } from "react-dom";

/** The root's font size as the phone draws it, in CSS px (16 at normal text). */
function drawnRem(): number {
  return parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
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
 * instead. So this measures both.
 *
 * Measured by a ResizeObserver, which reports after layout and before paint,
 * so nothing is drawn the wrong way first and nothing forces a layout as the
 * element mounts. Text-size changes reach it too: the text inside grows, so
 * the element does. Not measured yet (no layout, as in tests), it's not narrow.
 * Put `ref` on the element whose width decides.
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
  const observer = useRef<ResizeObserver | null>(null);
  const ref = useCallback(
    (node: T | null) => {
      observer.current?.disconnect();
      observer.current = null;
      if (!node || typeof ResizeObserver !== "function") return;
      observer.current = new ResizeObserver((entries) => {
        const width = entries[entries.length - 1]?.contentRect.width ?? 0;
        const drawn = drawnRem();
        const next = { narrow: width > 0 && width < rem * drawn, textScale: drawn / 16 };
        // Now, before this frame is painted, rather than on a later task.
        flushSync(() =>
          setMeasured((now) => (now.narrow === next.narrow && now.textScale === next.textScale ? now : next)),
        );
      });
      observer.current.observe(node);
    },
    [rem],
  );
  return { ref, narrow, textScale };
}

/** Just the text scale (see above), measured on `ref`'s element. */
export function useTextScale<T extends HTMLElement>(): { ref: (node: T | null) => void; textScale: number } {
  const { ref, textScale } = useNarrowerThanText<T>(0);
  return { ref, textScale };
}
