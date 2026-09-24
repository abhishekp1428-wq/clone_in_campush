import { useEffect } from "react";
import { APP_SCROLL_ID } from "@/components/layout/appScroll";

/** How many overlays currently hold the lock (sheets can stack). */
let holders = 0;
let saved: { html: string; frame: string } | null = null;

function lock() {
  holders += 1;
  if (holders > 1) return;
  const frame = document.getElementById(APP_SCROLL_ID);
  saved = {
    html: document.documentElement.style.overflow,
    frame: frame?.style.overflow ?? "",
  };
  document.documentElement.style.overflow = "hidden";
  if (frame) frame.style.overflow = "hidden";
}

function unlock() {
  holders = Math.max(0, holders - 1);
  if (holders > 0 || !saved) return;
  document.documentElement.style.overflow = saved.html;
  const frame = document.getElementById(APP_SCROLL_ID);
  if (frame) frame.style.overflow = saved.frame;
  saved = null;
}

/**
 * Stops the page behind an open sheet or full-screen overlay from scrolling
 * (and dragging along) while the overlay is being used. Scroll positions are kept.
 */
export function useScrollLock(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    lock();
    return unlock;
  }, [active]);
}
