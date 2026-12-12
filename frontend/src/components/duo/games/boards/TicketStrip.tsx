import { motion } from "framer-motion";
import { useEffect, useRef } from "react";
import { INK as INK_IN, INK_MS, PRINT_ROW_MS, PUNCH, STAMP, STAMP_SETTLE_MS } from "@/lib/motion";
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
  mine: Choice;
  theirs: Choice;
  /** Each pick by a name that makes sense without its question. */
  mineName: string;
  theirsName: string;
  mineFlag: boolean;
  theirsFlag: boolean;
}

/**
 * `rolled`: laid out, with nothing showing yet. `printing`: feeds out row by row,
 * then the flags stamp. `whole`: simply there (reduced motion, a tap to skip).
 */
type Print = "rolled" | "printing" | "whole";

interface TicketStripProps {
  rows: readonly StripRow[];
  partnerName: string;
  print: Print;
  /** The print is over (at once, when the strip is there whole). */
  onPrinted: () => void;
}

const COLUMNS = "grid grid-cols-[1.25rem_minmax(0,1fr)_1.25rem_minmax(0,1fr)_1.25rem] items-center gap-1.5 px-2";

/**
 * The reveal: a ticket roll printed row by row, each card's two picks side by
 * side as tiny half-cards in the card's stocks, yours on the left. A pick you
 * share is punched through in marigold; a flag ("I'll defend this") stamps on
 * last. The roll feeds out from the top, a row every PRINT_ROW_MS: its words
 * stay still and only its bottom edge moves down, so nothing crosses them. CSS
 * transitions run it, so it keeps time on a phone that's busy.
 */
export function TicketStrip({ rows, partnerName, print, onPrinted }: TicketStripProps) {
  const out = print !== "rolled";
  // The column heads count as a row.
  const feedMs = (rows.length + 1) * PRINT_ROW_MS;
  const flagsAtMs = feedMs + PUNCH.ms;
  /** `property` runs for `ms` after `delay`, only while printing: otherwise it's where it belongs at once. */
  const run = (property: string, ms: number, ease: string, delay = 0) =>
    print === "printing" ? property.split(" ").map((one) => `${one} ${ms}ms ${ease} ${delay}ms`).join(", ") : "none";
  const done = useRef(onPrinted);
  useEffect(() => {
    done.current = onPrinted;
  });
  useEffect(() => {
    if (print === "rolled") return;
    if (print === "whole") {
      done.current();
      return;
    }
    const flagged = rows.some((row) => row.mineFlag || row.theirsFlag);
    const timer = window.setTimeout(() => done.current(), flagsAtMs + (flagged ? STAMP_SETTLE_MS : 0));
    return () => window.clearTimeout(timer);
  }, [print, rows, flagsAtMs]);

  return (
    <div data-strip className="relative mx-3.5">
      {/* The finished roll's shadow: drawn whole, so it comes in once the roll is. */}
      <span
        aria-hidden
        style={{ opacity: out ? 1 : 0, transition: run("opacity", INK_MS, "linear", flagsAtMs) }}
        className="absolute inset-0 rounded-[0.4rem] card-shadow"
      />
      {/* Fed out: the slot's lower edge comes down over the roll, which goes up by as much and so stays still. */}
      <div
        data-slot
        style={{ transform: `translateY(${out ? 0 : -100}%)`, transition: run("transform", feedMs, "linear") }}
        className="relative overflow-hidden rounded-[0.4rem]"
      >
        <div
          style={{ transform: `translateY(${out ? 0 : 100}%)`, transition: run("transform", feedMs, "linear") }}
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
                    <FlagStamp shown={row.mineFlag} pen={YOU} print={print} delayMs={flagsAtMs} />
                    <Pick name={row.mineName} stock={stocks[row.mine]} />
                    <span className="flex justify-center">
                      {row.mine === row.theirs && (
                        <span
                          data-punch
                          style={{
                            scale: out ? 1 : PUNCH.from,
                            opacity: out ? 1 : 0,
                            // Once its row is out: the column heads and the rows before it, then itself.
                            transition: run("scale opacity", PUNCH.ms, PUNCH.ease, (i + 2) * PRINT_ROW_MS),
                          }}
                          className="h-3.5 w-3.5 rounded-full bg-gold ring-[1.5px] ring-ink"
                        />
                      )}
                    </span>
                    <Pick name={row.theirsName} stock={stocks[row.theirs]} />
                    <FlagStamp shown={row.theirsFlag} pen={INK} print={print} delayMs={flagsAtMs} />
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </div>
  );
}

/** A row as a screen reader hears it, in order. */
function spoken(row: StripRow, partnerName: string): string {
  const picks =
    row.mine === row.theirs
      ? `You both picked the same: ${row.mineName}.`
      : `You: ${row.mineName}. ${partnerName}: ${row.theirsName}.`;
  const flags = [row.mineFlag && "You'll defend yours.", row.theirsFlag && `${partnerName} will defend theirs.`];
  return [row.prompt, picks, ...flags.filter(Boolean)].join(" ");
}

function Pick({ name, stock }: { name: string; stock: string }) {
  return (
    <span
      className={cn(
        "flex min-h-9 items-center justify-center rounded-[0.3rem] px-2 py-1 text-balance text-center font-title text-[0.8125rem] leading-tight text-ink",
        "[overflow-wrap:break-word] [word-break:normal]",
        stock,
      )}
    >
      {name}
    </span>
  );
}

/** A flag on a pick, in its pen (yours rani over an aubergine edge, theirs ink): the Stamp, once the rows are in. */
function FlagStamp({ shown, pen, print, delayMs }: { shown: boolean; pen: string; print: Print; delayMs: number }) {
  if (!shown) return <span />;
  const delay = delayMs / 1000;
  return (
    <motion.svg
      data-flag
      viewBox="0 0 16 18"
      className="h-[18px] w-4 justify-self-center"
      initial={false}
      animate={print === "rolled" ? { scale: 2.2, rotate: -14, opacity: 0 } : { scale: 1, rotate: -6, opacity: 1 }}
      transition={
        print === "printing" ? { default: { ...STAMP, delay }, opacity: { ...INK_IN, delay } } : { duration: 0 }
      }
    >
      <path d="M 3 16.5 V 2" fill="none" stroke={INK} strokeWidth={1.6} strokeLinecap="round" />
      <path d="M 3 2.5 H 13 L 10.5 6 L 13 9.5 H 3 Z" fill={pen} stroke={INK} strokeWidth={1.3} strokeLinejoin="round" />
    </motion.svg>
  );
}
