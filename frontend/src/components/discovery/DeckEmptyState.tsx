import { motion } from "framer-motion";
import { Compass, SlidersHorizontal, Sparkles } from "lucide-react";

export type DeckEmptyKind = "exhausted" | "filtered" | "none";

interface DeckEmptyStateProps {
  kind: DeckEmptyKind;
  onAdjustFilters: () => void;
  onClearFilters: () => void;
  onComeBackLater: () => void;
  /** Opens Set me up, offered when filters hide everyone (the pick ignores filters). */
  onSetMeUp: () => void;
}

const COPY: Record<DeckEmptyKind, { title: string; body: string }> = {
  exhausted: {
    title: "You're all caught up.",
    body: "That's everyone in your current discovery queue.",
  },
  filtered: {
    title: "No one fits these filters right now.",
    body: "Try widening your choices.",
  },
  none: {
    title: "No one here yet.",
    body: "As more of your campus joins, they'll show up here.",
  },
};

/** What Discover shows when there's no card to show. Calm, never "broken". */
export function DeckEmptyState({
  kind,
  onAdjustFilters,
  onClearFilters,
  onComeBackLater,
  onSetMeUp,
}: DeckEmptyStateProps) {
  const { title, body } = COPY[kind];
  const Icon = kind === "filtered" ? SlidersHorizontal : kind === "none" ? Sparkles : Compass;
  // No box: a dashed card around a heading and two buttons reads as a
  // placeholder, and nothing here is missing or broken. `absolute inset-0`,
  // like the deck and the skeleton beside it, so it fills the deck's area and
  // the centring is against that rather than against its own text.
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="absolute inset-0 flex flex-col items-center justify-center px-8 text-center"
    >
      <Icon className="h-7 w-7 text-plum" aria-hidden />
      <h2 className="mt-4 font-display text-[1.35rem] leading-tight">{title}</h2>
      <p className="mt-1.5 max-w-[16rem] text-sm text-muted-foreground">{body}</p>
      <div className="mt-6 flex w-full max-w-60 flex-col gap-2">
        {kind === "filtered" ? (
          <>
            <button
              type="button"
              onClick={onAdjustFilters}
              className="min-h-11 rounded-full bg-foreground px-5 text-sm font-semibold text-background tap"
            >
              Adjust filters
            </button>
            <button
              type="button"
              onClick={onClearFilters}
              className="min-h-11 rounded-full px-5 text-sm font-semibold text-foreground/75 ring-1 ring-border transition hover:bg-muted tap"
            >
              Clear filters
            </button>
            {/* Set me up ignores filters, so it can find someone the filters
                hide: an alternative to loosening them, never the lead. */}
            <button
              type="button"
              onClick={onSetMeUp}
              className="min-h-11 rounded-full px-5 text-sm font-semibold text-foreground/75 transition hover:bg-muted tap"
            >
              Set me up
            </button>
          </>
        ) : (
          // Everyone's been seen (or nobody's here yet): filters aren't why, so
          // they aren't offered, and Set me up picks from these same people, so
          // it could only say nobody new fits. The way on is the people here.
          <button
            type="button"
            onClick={onComeBackLater}
            className="min-h-11 rounded-full bg-foreground px-5 text-sm font-semibold text-background tap"
          >
            Come back later
          </button>
        )}
      </div>
    </motion.div>
  );
}
