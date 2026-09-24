import { motion, useReducedMotion } from "framer-motion";
import { Heart, RotateCcw, UserRound, X } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

interface ActionBarProps {
  canUndo: boolean;
  outOfLikes: boolean;
  disabled: boolean;
  onUndo: () => void;
  onPass: () => void;
  onLike: () => void;
  onView: () => void;
}

/**
 * The explicit alternative to swiping: Undo · Pass · Like · View.
 * Like is the dominant action; Pass sits beside it; Undo and View are quieter.
 */
export function ActionBar({
  canUndo,
  outOfLikes,
  disabled,
  onUndo,
  onPass,
  onLike,
  onView,
}: ActionBarProps) {
  const reduce = useReducedMotion();
  const [likeBeat, setLikeBeat] = useState(0);

  // Framer drives the press scale; CSS only ever transitions colours, so the
  // two never fight over `transform` (that fight is what makes presses stutter).
  const small =
    "flex h-11 w-11 items-center justify-center rounded-full bg-card text-foreground/70 ring-1 ring-border transition-colors hover:bg-muted hover:text-foreground disabled:opacity-35 disabled:hover:bg-card";

  return (
    <div className="mx-auto mt-5 flex w-full max-w-md items-center justify-center gap-4">
      <motion.button
        type="button"
        whileTap={{ scale: 0.9 }}
        onClick={onUndo}
        disabled={!canUndo || disabled}
        aria-label="Undo last pass"
        className={small}
      >
        <RotateCcw className="h-[1.1rem] w-[1.1rem]" />
      </motion.button>
      <motion.button
        type="button"
        whileTap={{ scale: 0.9 }}
        onClick={onPass}
        disabled={disabled}
        aria-label="Pass"
        className="flex h-14 w-14 items-center justify-center rounded-full bg-card text-foreground/70 shadow-sm ring-1 ring-border transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40"
      >
        <X className="h-6 w-6" strokeWidth={2.25} />
      </motion.button>
      <motion.button
        type="button"
        whileTap={{ scale: 0.9 }}
        onClick={() => {
          if (!outOfLikes) setLikeBeat((beat) => beat + 1);
          onLike();
        }}
        disabled={disabled}
        aria-label={outOfLikes ? "Like (no likes left)" : "Like"}
        className={cn(
          "flex h-16 w-16 items-center justify-center rounded-full transition-[background-color,color,filter] disabled:opacity-40",
          outOfLikes
            ? "bg-card text-primary/70 ring-1 ring-primary/30"
            : "bg-primary text-primary-foreground shadow-[0_10px_24px_-8px_hsl(var(--primary)/0.65)] hover:brightness-105",
        )}
      >
        <motion.span
          key={likeBeat}
          initial={reduce || likeBeat === 0 ? false : { scale: 1 }}
          animate={reduce || likeBeat === 0 ? undefined : { scale: [1, 1.28, 1] }}
          transition={{ duration: 0.32, ease: "easeOut" }}
          className="flex"
        >
          <Heart className="h-7 w-7" fill={outOfLikes ? "none" : "currentColor"} />
        </motion.span>
      </motion.button>
      <motion.button
        type="button"
        whileTap={{ scale: 0.9 }}
        onClick={onView}
        disabled={disabled}
        aria-label="View profile"
        className={small}
      >
        <UserRound className="h-[1.1rem] w-[1.1rem]" />
      </motion.button>
    </div>
  );
}
