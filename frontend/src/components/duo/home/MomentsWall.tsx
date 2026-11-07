import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, BookHeart } from "lucide-react";
import { SPRING } from "@/lib/motion";
import type { SharedMoment } from "@/types";
import { MomentCard } from "../moments/MomentCard";

/** How many recent moments the Duo home shows. */
const SHOWN = 3;

/**
 * "Your moments" on the Duo home: the latest few as a small stack, with new
 * ones marked — the part that makes opening a Duo weeks later feel like
 * "oh, we did this together".
 */
export function MomentsWall({
  moments,
  seenAt,
  onOpen,
  onViewAll,
}: {
  moments: readonly SharedMoment[];
  /** Moments created after this are new. */
  seenAt: number;
  onOpen: (moment: SharedMoment) => void;
  onViewAll: () => void;
}) {
  if (moments.length === 0) {
    return (
      <div className="flex items-center gap-3 rounded-[1.4rem] border border-dashed border-border px-4 py-5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-accent text-plum">
          <BookHeart className="h-[1.1rem] w-[1.1rem]" aria-hidden />
        </span>
        <span>
          <span className="block text-sm font-medium">No shared moments yet.</span>
          <span className="mt-0.5 block text-xs text-muted-foreground">
            Do something together and it'll be kept here.
          </span>
        </span>
      </div>
    );
  }
  const ordered = [...moments].sort((a, b) => b.createdAt - a.createdAt);
  const fresh = ordered.filter((moment) => moment.createdAt > seenAt).length;
  return (
    <div>
      <ol className="space-y-2">
        <AnimatePresence initial={false}>
          {ordered.slice(0, SHOWN).map((moment, i) => (
            <motion.li
              key={moment.id}
              initial={{ opacity: 0, y: -10, scale: 0.97 }}
              animate={{ opacity: 1 - i * 0.12, y: 0, scale: 1 - i * 0.015 }}
              transition={SPRING.soft}
            >
              <MomentCard moment={moment} isNew={moment.createdAt > seenAt} onOpen={onOpen} />
            </motion.li>
          ))}
        </AnimatePresence>
      </ol>
      <button
        type="button"
        onClick={onViewAll}
        className="mt-3 flex min-h-11 w-full items-center justify-between rounded-2xl px-1 text-sm"
      >
        <span className="text-muted-foreground">
          {moments.length} shared {moments.length === 1 ? "moment" : "moments"}
          {fresh > 0 && (
            <motion.span
              key={fresh}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              className="ml-2 rounded-full bg-primary/12 px-2 py-0.5 text-[0.77rem] font-semibold text-primary-ink"
            >
              +{fresh}
            </motion.span>
          )}
        </span>
        <span className="inline-flex items-center gap-1 font-semibold text-primary-ink">
          View all <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </span>
      </button>
    </div>
  );
}
