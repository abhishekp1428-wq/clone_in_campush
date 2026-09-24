import { motion } from "framer-motion";
import { Compass, SlidersHorizontal, Sparkles } from "lucide-react";

export type DeckEmptyKind = "exhausted" | "filtered" | "none";

interface DeckEmptyStateProps {
  kind: DeckEmptyKind;
  onAdjustFilters: () => void;
  onClearFilters: () => void;
  onComeBackLater: () => void;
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
}: DeckEmptyStateProps) {
  const { title, body } = COPY[kind];
  const Icon = kind === "filtered" ? SlidersHorizontal : kind === "none" ? Sparkles : Compass;
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="flex h-full min-h-[17rem] flex-col items-center justify-center rounded-[1.75rem] border border-dashed border-border bg-card/60 px-8 text-center"
    >
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent text-plum">
        <Icon className="h-6 w-6" aria-hidden />
      </span>
      <h2 className="mt-4 font-display text-[1.35rem] leading-tight">{title}</h2>
      <p className="mt-1.5 max-w-[16rem] text-sm text-muted-foreground">{body}</p>
      <div className="mt-6 flex w-full max-w-[15rem] flex-col gap-2">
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
          </>
        ) : (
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
              onClick={onComeBackLater}
              className="min-h-11 rounded-full px-5 text-sm font-semibold text-foreground/75 ring-1 ring-border transition hover:bg-muted tap"
            >
              Come back later
            </button>
          </>
        )}
      </div>
    </motion.div>
  );
}
