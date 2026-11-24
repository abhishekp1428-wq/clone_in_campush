import { cn } from "@/lib/utils";

/**
 * A strip of the page's own board behind the status bar. The app draws edge to
 * edge and the status bar is see-through, so a page that scrolls would slide
 * its words and drawings up under the clock and the battery. This stays there
 * instead; it has no height where there's no bar (a browser, a desktop).
 *
 * Above the page and the bottom nav (z-30), below the story and photo viewers
 * (z-35), which are black to the very top, and anything over them.
 */
export function StatusBarScrim({ className = "bg-background" }: { className?: string }) {
  return (
    <div
      aria-hidden
      data-status-bar-scrim
      className={cn("pointer-events-none fixed inset-x-0 top-0 z-34 h-[env(safe-area-inset-top)]", className)}
    />
  );
}
