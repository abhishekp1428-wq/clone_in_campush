import { motion } from "framer-motion";
import { FIELD_LABELS, NAME_FIELDS, isSame } from "@/lib/games/npat";
import { INK, LIFT } from "@/lib/motion";
import { cn } from "@/lib/utils";
import type { NameField, NameFieldResult, NameRound } from "@/types";

/** The label column, the margin line down its right edge, then the two of you. */
const COLUMNS = "grid grid-cols-[5.25rem_minmax(0,1fr)_minmax(0,1fr)]";

/**
 * Both sheets side by side on ruled paper with a margin line: yours in your
 * pen, theirs in ink, each answer with its points. Every row you both wrote
 * the same (as the server scored it) is marked over in marigold.
 */
export function NameSheet({
  round,
  partnerName,
  calm,
}: {
  round: NameRound;
  partnerName: string;
  /** Shown as it stands: already there, or reduced motion. */
  calm: boolean;
}) {
  return (
    <motion.div
      data-sheet
      // It rises less than the gap below it, so it never reaches the totals.
      initial={calm ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...LIFT, opacity: INK }}
      className="relative mx-3.5 mt-5 overflow-hidden rounded-[0.5rem] bg-paper text-ink card-shadow"
    >
      {/* The margin line is printed on the paper; a row marked over covers it. */}
      <span aria-hidden className="absolute inset-y-0 left-[5.25rem] border-l-[1.5px] border-primary/45" />
      <div role="table" aria-label={`Your sheet and ${partnerName}'s`} className="relative">
        <div role="row" className={cn(COLUMNS, "min-h-9 items-center border-b border-border")}>
          <span role="columnheader">
            <span className="sr-only">Field</span>
          </span>
          <span role="columnheader" className="truncate px-2.5 font-title text-[0.8125rem] text-primary-ink">
            You
          </span>
          <span role="columnheader" className="truncate px-2.5 font-title text-[0.8125rem] text-muted-foreground">
            {partnerName}
          </span>
        </div>
        {NAME_FIELDS.map((field) => (
          <SheetRow key={field} field={field} result={round.fields[field]} same={isSame(round.fields[field])} calm={calm} />
        ))}
      </div>
    </motion.div>
  );
}

function SheetRow({
  field,
  result,
  same,
  calm,
}: {
  field: NameField;
  result: NameFieldResult;
  same: boolean;
  calm: boolean;
}) {
  return (
    <div role="row" className={cn(COLUMNS, "relative min-h-11 items-center border-b border-border last:border-b-0")}>
      {same && (
        // Marked over like a highlighter, once the sheet has landed.
        <motion.span
          aria-hidden
          className="absolute inset-0 bg-marigold"
          initial={calm ? false : { clipPath: "inset(0 100% 0 0)" }}
          animate={{ clipPath: "inset(0 0% 0 0)" }}
          transition={{ ...INK, delay: calm ? 0 : INK.duration }}
        />
      )}
      <span
        role="rowheader"
        className={cn("relative px-2.5 font-title text-[0.8125rem]", same ? "text-ink" : "text-muted-foreground")}
      >
        {FIELD_LABELS[field]}
        {same && <span className="sr-only">, the same</span>}
      </span>
      <Answer text={result.mine} points={result.mineScore} pen={same ? "same" : "mine"} />
      <Answer text={result.theirs} points={result.theirsScore} pen={same ? "same" : "theirs"} />
    </div>
  );
}

/** One answer and its points: yours in rani, theirs in ink, both in ink on a marigold row. */
function Answer({ text, points, pen }: { text: string; points: number; pen: "mine" | "theirs" | "same" }) {
  return (
    <span
      role="cell"
      className={cn(
        "relative px-2.5 py-2 text-[0.9375rem] leading-snug [overflow-wrap:anywhere]",
        pen === "same" ? "font-bold text-ink" : "font-semibold",
        pen === "mine" && "text-primary-ink",
        pen === "theirs" && "text-ink",
      )}
    >
      {text === "" ? (
        <>
          <span aria-hidden className="text-muted-foreground">
            —
          </span>
          <span className="sr-only">Nothing</span>
        </>
      ) : (
        text
      )}
      <span className={cn("ml-1.5 text-[0.75rem] font-semibold", pen === "same" ? "text-ink" : "text-muted-foreground")}>
        {points}
        <span className="sr-only"> points</span>
      </span>
    </span>
  );
}

/** Where the game stands: your total in your pen, theirs beside it. */
export function Totals({ totals, partnerName }: { totals: { mine: number; theirs: number }; partnerName: string }) {
  const label = "block truncate text-[0.8125rem] font-semibold [font-stretch:100%] text-muted-foreground";
  return (
    <div className="mx-[22px] mt-4 flex justify-between gap-4 font-shout text-[1.3rem] leading-tight">
      <p className="text-primary-ink">
        {totals.mine}
        <small className={label}>You</small>
      </p>
      <p className="min-w-0 text-right">
        {totals.theirs}
        <small className={label}>{partnerName}</small>
      </p>
    </div>
  );
}
