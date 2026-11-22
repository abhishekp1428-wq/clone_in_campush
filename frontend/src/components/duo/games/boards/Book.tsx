import { motion, useReducedMotion } from "framer-motion";
import { useState } from "react";
import { InkPath } from "@/components/motion/InkPath";
import { PageFlip } from "@/components/motion/PageFlip";
import { ballLine, stampWord } from "@/lib/games/cricket";
import { INK, STAMP } from "@/lib/motion";
import { cn } from "@/lib/utils";
import type { CricketBall } from "@/types";
import { THEM, YOU } from "../marks/papers";

/** Whose pen a ball is written in: yours (rani) or theirs (ink). */
export type Pen = "mine" | "theirs";

/** A ball on the book: the page the server opened and what it made of it, in its batter's pen. */
export interface OpenedPage {
  ball: CricketBall;
  pen: Pen;
}

interface BookProps {
  /** The newest ball; null before the book has been opened. */
  page: OpenedPage | null;
  /**
   * A new value turns the right page, then writes `page` once it has turned.
   * The first value only opens the book: what's on it is shown as it stands.
   */
  flipKey: number;
  /** The page has turned and the new ball is written. */
  onLanded?: () => void;
  /** Shorter, to sit in the finish. */
  compact?: boolean;
  className?: string;
}

/** The pen's ring round the last digit, drawn on a 34 x 38 board (the cover drawing's ring). */
const RING = "M6 13c2-12 22-14 25-2s-5 24-15 23-14-8-9-21";

/**
 * The book is a drawing of a fixed size, so what's written on it is sized in
 * px with it (at large text it would otherwise outgrow its pages, and the
 * stamp sit on the page number): full size, then the smaller finish book.
 */
const TYPE = {
  full: { left: "text-[27px]", right: "text-[19px]", stamp: "text-[54px]" },
  compact: { left: "text-[22px]", right: "text-[16px]", stamp: "text-[34px]" },
} as const;

/** A leaf of ruled exercise-book paper, lifted off the board. */
const LEAF =
  "bg-paper bg-[repeating-linear-gradient(transparent_0_21px,hsl(var(--border))_21px_22px)] bg-position-[0_18px] soft-shadow";

/**
 * The exercise book Book Cricket is played in, open on its spine. The left
 * page's number is the ball, its last digit ringed in the batter's pen; the
 * right page turns over (Flip) for each new ball, and the ball is stamped on
 * once it has. While a page turns, the last stamp is gone and the old number
 * stays: the new one lands only as the page lies flat.
 */
export function Book({ page, flipKey, onLanded, compact = false, className }: BookProps) {
  const reduce = useReducedMotion() === true;
  // What's written on the book, and for which key. A newer key means the page is turning.
  const [written, setWritten] = useState({ page, key: flipKey, fresh: false });
  const turning = written.key !== flipKey;
  const shown = written.page;
  const word = shown ? stampWord(shown.ball) : null;
  const digits = shown ? String(shown.ball.page) : "";
  const mine = shown?.pen === "mine";
  const type = TYPE[compact ? "compact" : "full"];

  const turned = () => {
    setWritten({ page, key: flipKey, fresh: true });
    onLanded?.();
  };

  return (
    <div
      role="img"
      aria-label={shown ? ballLine(shown.ball) : "The book, not opened yet."}
      className={cn(
        "on-paper relative mx-auto max-w-[calc(100%-28px)] shrink-0",
        compact ? "h-[152px] w-[256px]" : "h-[250px] w-[316px]",
        className,
      )}
    >
      <div className={cn(LEAF, "absolute inset-y-0 left-0 w-1/2 origin-right skew-y-2 rounded-[8px_2px_2px_8px]")}>
        <span className={cn("absolute bottom-2.5 left-3.5 font-shout leading-none text-ink", type.left)}>
          {digits.slice(0, -1)}
          <span className={cn("relative", mine ? "text-primary-ink" : "text-ink")}>
            {digits.slice(-1)}
            <svg
              aria-hidden
              viewBox="0 0 34 38"
              className="pointer-events-none absolute left-1/2 top-[54%] h-[1.15em] w-[1.05em] -translate-x-1/2 -translate-y-1/2 overflow-visible"
            >
              <InkPath d={RING} drawn={shown !== null && !turning} stroke={mine ? YOU : THEM} width={2.6} />
            </svg>
          </span>
        </span>
      </div>
      <div className="absolute inset-y-0 right-0 w-1/2 origin-left -skew-y-2">
        <PageFlip flipKey={flipKey} onTurned={turned} className={cn(LEAF, "h-full rounded-[2px_8px_8px_2px]")}>
          <span className={cn("absolute bottom-2.5 right-3.5 font-shout leading-none text-muted-foreground", type.right)}>
            {shown ? shown.ball.page + 1 : ""}
          </span>
        </PageFlip>
      </div>
      <div className="pointer-events-none absolute inset-x-0 top-[44%] z-10 flex -translate-y-1/2 justify-center">
        {shown && word && !turning && (
          <motion.span
            key={written.key}
            aria-hidden
            // Reduced motion: it fades in where it lies, already crooked and full size.
            initial={
              written.fresh ? (reduce ? { opacity: 0, scale: 1, rotate: -6 } : { opacity: 0, scale: 2.2, rotate: -14 }) : false
            }
            animate={{ opacity: 1, scale: 1, rotate: -6 }}
            transition={reduce ? INK : { ...STAMP, opacity: INK }}
            className={cn(
              "whitespace-nowrap font-shout leading-[0.9] [text-shadow:0_2px_0_hsl(var(--paper))]",
              type.stamp,
              mine && word !== "OUT" ? "text-primary-ink" : "text-ink",
            )}
          >
            {word}
          </motion.span>
        )}
      </div>
    </div>
  );
}
