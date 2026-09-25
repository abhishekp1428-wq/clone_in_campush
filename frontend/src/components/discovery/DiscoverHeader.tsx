import { AnimatePresence, motion } from "framer-motion";
import { Heart } from "lucide-react";
import { DISCOVER_TAGLINE } from "@/config/campus";
import { likesLeftLabel } from "@/lib/likeQuota";
import { cn } from "@/lib/utils";
import { useSignedInUser } from "@/state/useApp";

interface DiscoverHeaderProps {
  /** From the server; null until it has answered. */
  likesRemaining: number | null;
  onLikes: () => void;
}

/** Compact, campus-aware header; the card below stays the hero. */
export function DiscoverHeader({ likesRemaining, onLikes }: DiscoverHeaderProps) {
  const out = likesRemaining !== null && likesRemaining <= 0;
  const { college } = useSignedInUser();
  return (
    <header>
      <h1 className="font-display text-[1.75rem] leading-none">Discover</h1>
      <div className="mt-1 flex items-center justify-between gap-3">
        <p className="min-w-0 truncate text-xs text-muted-foreground">
          {college.name} · {DISCOVER_TAGLINE}
        </p>
        <button
          type="button"
          onClick={onLikes}
          className="-mr-1 flex min-h-8 shrink-0 items-center gap-1.5 rounded-full px-1.5 text-xs font-medium text-muted-foreground transition hover:text-foreground"
        >
          <Heart
            className={cn("h-3.5 w-3.5", out ? "text-muted-foreground" : "fill-primary text-primary")}
            aria-hidden
          />
          <span className="relative inline-flex overflow-hidden" aria-live="polite">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={likesRemaining}
                initial={{ y: -10, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: 10, opacity: 0 }}
                transition={{ duration: 0.2 }}
              >
                {likesRemaining === null ? "Likes" : likesLeftLabel(likesRemaining)}
              </motion.span>
            </AnimatePresence>
          </span>
        </button>
      </div>
    </header>
  );
}
