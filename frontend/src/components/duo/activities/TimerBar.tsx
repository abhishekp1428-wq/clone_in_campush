import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { NAME_GAME_SECONDS } from "@/data/duoActivities";
import { TIME_MS, msLeft } from "./nameClock";

const BAR = "absolute inset-0 origin-left bg-[hsl(var(--mor))]";

/**
 * The time left on a sheet: a thin mor bar running down to nothing, with the
 * seconds beside it. The bar is one linear run from where the clock stands to
 * zero, redrawn from the clock when the page comes back into view. Under
 * reduced motion it steps once a second; with no deadline yet it stands full
 * and still. Screen readers get the time from the screen's live region at 30
 * and 10 seconds, not from this.
 */
export function TimerBar({ deadline, seconds, reduce }: { deadline: number | null; seconds: number; reduce: boolean }) {
  const [drawn, setDrawn] = useState(0);
  useEffect(() => {
    if (reduce) return;
    const redraw = () => {
      if (document.visibilityState === "visible") setDrawn((count) => count + 1);
    };
    document.addEventListener("visibilitychange", redraw);
    return () => document.removeEventListener("visibilitychange", redraw);
  }, [reduce]);
  const left = deadline === null ? TIME_MS : msLeft(deadline, Date.now());
  return (
    <div className="mx-5 mt-5 flex items-center gap-3">
      <div aria-hidden className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
        {reduce || deadline === null ? (
          <div data-timer-bar className={BAR} style={{ transform: `scaleX(${seconds / NAME_GAME_SECONDS})` }} />
        ) : (
          <motion.div
            key={drawn}
            data-timer-bar
            className={BAR}
            initial={{ scaleX: left / TIME_MS }}
            animate={{ scaleX: 0 }}
            transition={{ duration: left / 1000, ease: "linear" }}
          />
        )}
      </div>
      {/* As wide as its digits, never a fixed box: Android's text size grows the digits but not a rem width. */}
      <p role="timer" className="min-w-[2ch] shrink-0 whitespace-nowrap text-right font-shout text-[1.25rem] leading-none tabular-nums">
        {seconds}
        <span className="sr-only">{seconds === 1 ? " second left" : " seconds left"}</span>
      </p>
    </div>
  );
}
