import { motion, useReducedMotion } from "framer-motion";
import { useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { IN_VIEW, SPRINGS } from "../tokens";

// What the board is made of. These are drawn in CSS so nothing here costs a
// request, and each one only ever moves by transform.

/** Marks anything made up. Nobody on this page is real, and the page says so. */
export function SampleTag({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full bg-ink/85 px-2.5 py-1 text-[0.75rem] font-semibold leading-none text-paper",
        className,
      )}
    >
      Sample
    </span>
  );
}

type StickerTone = "paper" | "rani" | "marigold" | "ink";

const STICKER_TONES: Record<StickerTone, string> = {
  paper: "bg-paper text-ink",
  rani: "bg-primary text-ink",
  marigold: "bg-marigold text-ink",
  ink: "bg-background text-foreground",
};

interface StickerProps {
  children: ReactNode;
  tone?: StickerTone;
  /** Degrees: every sticker goes on a little crooked. */
  tilt?: number;
  delay?: number;
  className?: string;
  style?: CSSProperties;
}

/**
 * A die-cut sticker: pressed on as it comes into view. With a mouse you can peel
 * one off the board and put it somewhere else; on touch the same gesture has to
 * stay free for scrolling, so it stays stuck.
 */
export function Sticker({ children, tone = "paper", tilt = -2, delay = 0, className, style }: StickerProps) {
  const reduce = useReducedMotion();
  const [peelable] = useState(() => window.matchMedia("(hover: hover) and (pointer: fine)").matches);
  return (
    <motion.span
      drag={peelable && !reduce}
      dragMomentum={false}
      dragElastic={0.18}
      whileDrag={{ scale: 1.07, rotate: tilt + 5, boxShadow: "0 22px 28px -12px hsl(311 70% 3% / 0.7)" }}
      className={cn(
        "inline-block max-w-full rounded-[0.8rem] px-3.5 py-2 text-[1rem] font-semibold leading-tight ring-[3px] ring-paper soft-shadow",
        peelable && "cursor-grab active:cursor-grabbing",
        tone === "paper" && "ring-white",
        STICKER_TONES[tone],
        className,
      )}
      style={{ ...style, rotate: tilt }}
      initial={reduce ? false : { opacity: 0, scale: 1.3 }}
      whileInView={{ opacity: 1, scale: 1 }}
      viewport={IN_VIEW}
      transition={{ ...SPRINGS.sticker, delay }}
    >
      {children}
    </motion.span>
  );
}

/** A strip of masking tape holding a sheet up. Sits across the top edge of a `relative` parent. */
export function Tape({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "absolute -top-3 left-1/2 z-10 h-7 w-24 -translate-x-1/2 -rotate-2 bg-[hsl(42_70%_84%/0.82)] shadow-[0_1px_2px_hsl(307_70%_3%/0.35)]",
        className,
      )}
    />
  );
}

/** A push-pin. */
export function Pin({ className, tone = "rani" }: { className?: string; tone?: "rani" | "marigold" }) {
  return (
    <span
      aria-hidden
      className={cn(
        "absolute z-10 block h-4 w-4 rounded-full shadow-[1px_3px_3px_hsl(307_70%_3%/0.55)]",
        tone === "rani" ? "bg-primary" : "bg-marigold",
        className,
      )}
    />
  );
}

