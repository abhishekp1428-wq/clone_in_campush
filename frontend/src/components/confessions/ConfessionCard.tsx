import { motion } from "framer-motion";
import { EyeOff, Heart, MoreHorizontal } from "lucide-react";
import { memo } from "react";
import { formatTimeAgo } from "@/lib/date";
import { stableHash } from "@/lib/hash";
import { SPRING } from "@/lib/motion";
import { cn } from "@/lib/utils";
import type { Confession } from "@/types";

/** Monogram colours; each handle always gets the same one. */
const TONES = [
  "bg-primary/12 text-primary-ink",
  "bg-plum/12 text-plum",
  "bg-gold/20 text-gold-ink",
] as const;

interface ConfessionCardProps {
  confession: Confession;
  now: number;
  onLove: (id: string) => void;
  onMore: (confession: Confession) => void;
}

/**
 * One confession. The author is a handle and a monogram — no photo, no name,
 * and deliberately no link to a profile, so a handle is as far as it goes.
 */
export const ConfessionCard = memo(function ConfessionCard({
  confession,
  now,
  onLove,
  onMore,
}: ConfessionCardProps) {
  const { id, text, loves, lovedByMe, mine, createdAt } = confession;
  // The wall is anonymous (D7): the server never says who wrote a confession,
  // so there is no handle to show and no author to colour by. The tint comes
  // from the confession's own id, which keeps the cards distinguishable
  // without implying that two of them share an author.
  const tone = TONES[stableHash(id) % TONES.length] ?? TONES[0];
  return (
    <article className="rounded-[1.4rem] bg-card p-4 ring-1 ring-border">
      <header className="flex items-center gap-2.5">
        <span
          aria-hidden
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-display text-[1.05rem] uppercase",
            tone,
          )}
        >
          <EyeOff className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">Anonymous</span>
          <span className="block text-[0.7rem] text-muted-foreground">
            {formatTimeAgo(createdAt, now)}
            {mine && " · You"}
          </span>
        </span>
        <button
          type="button"
          onClick={() => onMore(confession)}
          aria-label={mine ? "Options for your confession" : "Options for this confession"}
          className="-mr-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted"
        >
          <MoreHorizontal className="h-[1.1rem] w-[1.1rem]" />
        </button>
      </header>
      <p className="mt-3 whitespace-pre-line break-words font-display text-[1.08rem] leading-snug text-foreground/90">
        {text}
      </p>
      <footer className="mt-2.5 flex items-center">
        <motion.button
          type="button"
          onClick={() => onLove(confession.id)}
          whileTap={{ scale: 0.9 }}
          aria-pressed={lovedByMe}
          aria-label={`${lovedByMe ? "Loved" : "Love this"} · ${loves} ${loves === 1 ? "love" : "loves"}`}
          className="-ml-2 flex min-h-10 items-center gap-1.5 rounded-full px-2.5 transition-colors hover:bg-muted"
        >
          {/* A fresh key replays the pop each time it's loved. */}
          <motion.span
            key={lovedByMe ? "on" : "off"}
            initial={lovedByMe ? { scale: 0.5 } : false}
            animate={{ scale: 1 }}
            transition={SPRING.snap}
            className="flex"
          >
            <Heart
              className={cn(
                "h-[1.15rem] w-[1.15rem] transition-colors",
                lovedByMe ? "fill-primary text-primary" : "text-muted-foreground",
              )}
              aria-hidden
            />
          </motion.span>
          <span
            className={cn(
              "text-sm tabular-nums",
              lovedByMe ? "font-semibold text-primary-ink" : "text-muted-foreground",
            )}
          >
            {loves}
          </span>
        </motion.button>
      </footer>
    </article>
  );
});
