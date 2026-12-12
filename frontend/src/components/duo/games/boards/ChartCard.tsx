import { motion } from "framer-motion";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { scaledRing, useSize } from "@/components/duo/activities/inkRing";
import { InkPath } from "@/components/motion/InkPath";
import { DEAL_WORDS } from "@/lib/motion";
import { cn } from "@/lib/utils";
import type { Choice } from "@/types";
import { INK, YOU } from "../marks/papers";
import { stocksOf } from "./chartStocks";

// Your ring round a half, drawn on a 100 x 130 board and fitted to the half: it
// starts and ends at the top, and keeps RING_INSET px inside the half, so it never
// crosses the words (they keep a wider margin) or the seam.
const RING_BOARD = { width: 100, height: 130 };
const RING = "M 70 7 C 44 2 22 6 12 20 C 1 36 1 92 11 110 C 22 129 76 130 88 112 C 99 95 100 38 90 20 C 84 9 70 5 52 8";
const RING_INSET = 5;

/** About how wide a word sets in Shrikhand, in em: a letter, and the extra an m or a w takes. */
const LETTER_EM = 0.6;
const WIDE_EM = 0.5;
const ems = (word: string) => word.length * LETTER_EM + (word.match(/[mw]/gi)?.length ?? 0) * WIDE_EM;

/**
 * The two answers, the same size on both halves and as large as the card's
 * longest word allows: inside the ring, a half has about 35% of a phone's width
 * for words (8.5rem in the phone card on a laptop). Any larger and a long
 * word breaks across lines.
 */
function labelSize(labels: readonly [string, string]): string {
  const widest = Math.max(...labels.join(" ").split(/[\s-]+/).map(ems));
  const vw = Math.min(8, 35 / widest).toFixed(2);
  const rem = Math.min(2.1, 8.5 / widest).toFixed(2);
  return `clamp(16px, ${vw}vw, ${rem}rem)`;
}

const SIDES = [0, 1] as const satisfies readonly Choice[];

interface ChartCardProps {
  /** The card's place in the hand, for its stocks. */
  index: number;
  prompt: string;
  labels: readonly [string, string];
  /** The hand's last card says so. */
  last: boolean;
  /** Your pick, once made: its ring inks in, and the card can't be picked again. */
  picked: Choice | null;
  /** The card takes focus as it arrives (the one before had it). */
  focusOnArrive: boolean;
  onPick(side: Choice): void;
}

/**
 * A This or That card: chart paper cut in two, a half of each stock joined by
 * a hand-ruled line, the two answers large in aubergine. A tap on a half is the
 * pick (no Lock in); ←/→ move between the halves and Enter or Space picks.
 */
export function ChartCard({ index, prompt, labels, last, picked, focusOnArrive, onPick }: ChartCardProps) {
  const root = useRef<HTMLDivElement>(null);
  const [focused, setFocused] = useState<Choice>(0);
  const stocks = stocksOf(index);

  const halves = () => root.current?.querySelectorAll<HTMLButtonElement>("button[data-half]");

  useEffect(() => {
    if (focusOnArrive) halves()?.[0]?.focus();
    // Only as it arrives: a card already on screen keeps whatever has focus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    const to = event.key === "ArrowLeft" ? 0 : event.key === "ArrowRight" ? 1 : null;
    if (to === null) return;
    event.preventDefault();
    halves()?.[to]?.focus();
  };

  return (
    <div
      ref={root}
      role="group"
      aria-label={last ? `${prompt} Last one.` : prompt}
      onKeyDown={onKeys}
      className="relative flex h-full rounded-[0.5rem] card-shadow"
      style={{ fontSize: labelSize(labels) }}
    >
      {last && (
        <span
          aria-hidden
          className="absolute -top-4 left-1/2 z-10 -translate-x-1/2 rotate-[-3deg] rounded-[0.25rem] bg-paper px-2.5 py-0.5 font-title text-[0.8125rem] text-ink soft-shadow"
        >
          Last one
        </span>
      )}
      {SIDES.map((side) => (
        <Half
          key={side}
          label={labels[side]}
          stock={stocks[side]}
          side={side}
          picked={picked === side}
          locked={picked !== null}
          tabStop={focused === side}
          onFocus={() => setFocused(side)}
          onPick={() => onPick(side)}
        />
      ))}
      {/* The ruled line the two halves were cut along. */}
      <svg
        aria-hidden
        viewBox="0 0 8 100"
        preserveAspectRatio="none"
        className="pointer-events-none absolute left-1/2 top-2.5 h-[calc(100%-1.25rem)] w-2 -translate-x-1/2"
      >
        <path
          d="M 4 0 C 3.2 30 4.8 64 4 100"
          fill="none"
          stroke={INK}
          strokeOpacity={0.55}
          strokeWidth={1.5}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  );
}

function Half({
  label,
  stock,
  side,
  picked,
  locked,
  tabStop,
  onFocus,
  onPick,
}: {
  label: string;
  stock: string;
  side: Choice;
  picked: boolean;
  /** A pick is made: neither half takes another. */
  locked: boolean;
  tabStop: boolean;
  onFocus: () => void;
  onPick: () => void;
}) {
  const [ref, { width, height }] = useSize<HTMLButtonElement>();
  const ringWidth = Math.max(0, width - RING_INSET * 2);
  const ringHeight = Math.max(0, height - RING_INSET * 2);
  const ring = scaledRing(RING, ringWidth, ringHeight, RING_BOARD);
  return (
    <button
      ref={ref}
      type="button"
      data-half
      tabIndex={tabStop ? 0 : -1}
      aria-disabled={locked || undefined}
      onFocus={onFocus}
      onClick={() => {
        if (!locked) onPick();
      }}
      className={cn(
        "relative flex min-w-0 flex-1 items-center justify-center px-4 py-9 text-center font-display leading-[1.12] text-ink",
        "[overflow-wrap:break-word] [word-break:normal] focus-visible:outline-3 focus-visible:-outline-offset-4 focus-visible:outline-ink",
        side === 0 ? "rounded-l-[0.5rem]" : "rounded-r-[0.5rem]",
        locked && "cursor-default",
        stock,
      )}
    >
      {/* A card dealt in is blank chart paper until the one above it has slid off its words. */}
      <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={DEAL_WORDS.in}>
        {label}
      </motion.span>
      <svg
        aria-hidden
        data-ring
        viewBox={`0 0 ${ringWidth} ${ringHeight}`}
        className="pointer-events-none absolute overflow-visible"
        style={{ left: RING_INSET, top: RING_INSET, width: ringWidth, height: ringHeight }}
      >
        {/* Rani over a thin aubergine edge: rani alone is under 3:1 on the stocks. */}
        <InkPath d={ring} drawn={picked} stroke={INK} width={6.5} />
        <InkPath d={ring} drawn={picked} stroke={YOU} width={3.5} />
      </svg>
    </button>
  );
}
