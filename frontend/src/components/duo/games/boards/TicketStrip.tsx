import { motion } from "framer-motion";
import { useEffect, useRef } from "react";
import { INK as INK_IN, PRINT_STAGGER, PUNCH, STAMP, STAMP_SETTLE_MS } from "@/lib/motion";
import { cn } from "@/lib/utils";
import type { Choice } from "@/types";
import { INK, YOU } from "../marks/papers";
import { stocksOf } from "./chartStocks";

/** A card of the hand, once both picks are shown. */
export interface StripRow {
  questionId: string;
  /** Its place in the hand, for its stocks. */
  index: number;
  prompt: string;
  labels: readonly [string, string];
  mine: Choice;
  theirs: Choice;
  mineFlag: boolean;
  theirsFlag: boolean;
}

interface TicketStripProps {
  rows: readonly StripRow[];
  partnerName: string;
  /** Prints row by row, then the flags stamp; false, it's there whole (reduced motion, a tap to skip). */
  printing: boolean;
  /** The print is over (at once, when it isn't printing). */
  onPrinted: () => void;
}

const COLUMNS = "grid grid-cols-[1.25rem_minmax(0,1fr)_1.25rem_minmax(0,1fr)_1.25rem] items-center gap-1.5 px-2";

/**
 * The reveal: a ticket roll printed row by row, each card's two picks side by
 * side as tiny half-cards in the card's stocks, yours on the left. A pick you
 * share is punched through in marigold; a flag ("I'll defend this") stamps on
 * last. The roll feeds out from the top, a row every PRINT_STAGGER: its words
 * stay still and only its bottom edge moves down, so nothing crosses them.
 */
export function TicketStrip({ rows, partnerName, printing, onPrinted }: TicketStripProps) {
  // The column heads count as a row.
  const feed = (rows.length + 1) * PRINT_STAGGER;
  const flagsAt = feed + PUNCH.duration;
  const done = useRef(onPrinted);
  useEffect(() => {
    done.current = onPrinted;
  });
  useEffect(() => {
    if (!printing) {
      done.current();
      return;
    }
    const flagged = rows.some((row) => row.mineFlag || row.theirsFlag);
    const timer = window.setTimeout(() => done.current(), flagsAt * 1000 + (flagged ? STAMP_SETTLE_MS : 0));
    return () => window.clearTimeout(timer);
  }, [printing, rows, flagsAt]);

  return (
    <div data-strip className="relative mx-3.5">
      {/* The finished roll's shadow: drawn whole, so it comes in once the roll is. */}
      <motion.span
        aria-hidden
        initial={printing ? { opacity: 0 } : false}
        animate={{ opacity: 1 }}
        transition={{ ...INK_IN, delay: flagsAt }}
        className="absolute inset-0 rounded-[0.4rem] card-shadow"
      />
      {/* Fed out: the slot's lower edge comes down over the roll, which goes up by as much and so stays still. */}
      <motion.div
        initial={printing ? { y: "-100%" } : false}
        animate={{ y: 0 }}
        transition={{ duration: feed, ease: "linear" }}
        className="relative overflow-hidden rounded-[0.4rem]"
      >
        <motion.div
          initial={printing ? { y: "100%" } : false}
          animate={{ y: 0 }}
          transition={{ duration: feed, ease: "linear" }}
          className="bg-paper pb-1 text-ink"
        >
          <p aria-hidden className={cn(COLUMNS, "pb-1.5 pt-2.5 text-center font-title text-[0.8125rem]")}>
            <span />
            <span className="truncate text-primary-ink">You</span>
            <span />
            <span className="truncate">{partnerName}</span>
            <span />
          </p>
          <ol aria-label="How each card went">
            {rows.map((row, i) => {
              const stocks = stocksOf(row.index);
              return (
                <li key={row.questionId}>
                  <span className="sr-only">{spoken(row, partnerName)}</span>
                  <div aria-hidden className={cn(COLUMNS, "border-t border-dashed border-ink/25 py-1.5")}>
                    <FlagStamp shown={row.mineFlag} pen={YOU} printing={printing} delay={flagsAt} />
                    <Pick label={row.labels[row.mine]} stock={stocks[row.mine]} />
                    <span className="flex justify-center">
                      {row.mine === row.theirs && (
                        <motion.span
                          data-punch
                          initial={printing ? { scale: 0.6, opacity: 0 } : false}
                          animate={{ scale: 1, opacity: 1 }}
                          // Once its row is out: the column heads and the rows before it, then itself.
                          transition={{ ...PUNCH, delay: (i + 2) * PRINT_STAGGER }}
                          className="h-3.5 w-3.5 rounded-full bg-gold ring-[1.5px] ring-ink"
                        />
                      )}
                    </span>
                    <Pick label={row.labels[row.theirs]} stock={stocks[row.theirs]} />
                    <FlagStamp shown={row.theirsFlag} pen={INK} printing={printing} delay={flagsAt} />
                  </div>
                </li>
              );
            })}
          </ol>
        </motion.div>
      </motion.div>
    </div>
  );
}

/** A row as a screen reader hears it, in order. */
function spoken(row: StripRow, partnerName: string): string {
  const mine = row.labels[row.mine];
  const theirs = row.labels[row.theirs];
  const picks = row.mine === row.theirs ? `You both picked ${mine}.` : `You: ${mine}. ${partnerName}: ${theirs}.`;
  const flags = [row.mineFlag && "You'll defend yours.", row.theirsFlag && `${partnerName} will defend theirs.`];
  return [row.prompt, picks, ...flags.filter(Boolean)].join(" ");
}

function Pick({ label, stock }: { label: string; stock: string }) {
  return (
    <span
      className={cn(
        "flex min-h-9 items-center justify-center rounded-[0.3rem] px-2 py-1 text-center font-title text-[0.875rem] leading-tight text-ink",
        "[overflow-wrap:break-word] [word-break:normal]",
        stock,
      )}
    >
      {label}
    </span>
  );
}

/** A flag on a pick, in its pen (yours rani over an aubergine edge, theirs ink): the Stamp, once the rows are in. */
function FlagStamp({ shown, pen, printing, delay }: { shown: boolean; pen: string; printing: boolean; delay: number }) {
  if (!shown) return <span />;
  return (
    <motion.svg
      data-flag
      viewBox="0 0 16 18"
      className="h-[18px] w-4 justify-self-center"
      initial={printing ? { scale: 2.2, rotate: -14, opacity: 0 } : false}
      animate={{ scale: 1, rotate: -6, opacity: 1 }}
      transition={{ default: { ...STAMP, delay }, opacity: { ...INK_IN, delay } }}
    >
      <path d="M 3 16.5 V 2" fill="none" stroke={INK} strokeWidth={1.6} strokeLinecap="round" />
      <path d="M 3 2.5 H 13 L 10.5 6 L 13 9.5 H 3 Z" fill={pen} stroke={INK} strokeWidth={1.3} strokeLinejoin="round" />
    </motion.svg>
  );
}
