import { motion } from "framer-motion";
import { Heart, MoreHorizontal } from "lucide-react";
import { memo, useEffect, useRef } from "react";
import { useSwing } from "@/components/motion/useSwing";
import { formatTimeAgo } from "@/lib/date";
import { stableHash } from "@/lib/hash";
import { SPRING } from "@/lib/motion";
import { cn } from "@/lib/utils";
import type { Confession } from "@/types";

/** The paper a note is written on, and the pin holding it up. */
const NOTES = [
  { sheet: "bg-marigold", pin: "bg-primary" },
  { sheet: "bg-primary", pin: "bg-marigold" },
  { sheet: "bg-paper", pin: "bg-primary" },
  { sheet: "bg-[hsl(300_44%_82%)]", pin: "bg-primary" },
] as const;

const JUST_POSTED_MS = 15_000;

/** Every note goes up a little crooked, and always the same way. */
const TILTS = [-0.9, 0.7, -0.4, 1.1, 0.3, -1.2] as const;

interface ConfessionCardProps {
  confession: Confession;
  now: number;
  onLove: (id: string) => void;
  onMore: (confession: Confession) => void;
}

/**
 * One note pinned to the wall. The wall is anonymous (D7): the server never says
 * who wrote a confession, so a note has no name, no handle and no face. Its
 * paper comes from its own id, which keeps the wall varied without implying that
 * two notes share an author.
 */
export const ConfessionCard = memo(function ConfessionCard({
  confession,
  now,
  onLove,
  onMore,
}: ConfessionCardProps) {
  const { id, text, loves, lovedByMe, mine, createdAt } = confession;
  const hash = stableHash(id);
  const note = NOTES[hash % NOTES.length] ?? NOTES[0];
  const tilt = TILTS[hash % TILTS.length] ?? 0;
  // A love knocks the note on its pin, and one that has just gone up swings in.
  // Opening the wall doesn't: that happens many times a day.
  const { rotate, kick } = useSwing(tilt);
  const arrived = useRef(false);
  useEffect(() => {
    if (arrived.current) return;
    arrived.current = true;
    if (now - createdAt < JUST_POSTED_MS) kick(36);
  }, [createdAt, kick, now]);

  return (
    <motion.article
      className={cn("relative rounded-[0.5rem] px-4 pb-1.5 pt-6 text-ink card-shadow", note.sheet)}
      style={{ rotate, transformOrigin: "50% 0.9rem" }}
    >
      <span
        aria-hidden
        className={cn(
          "absolute left-1/2 top-2 h-3.5 w-3.5 -translate-x-1/2 rounded-full shadow-[1px_2px_3px_hsl(307_70%_3%/0.5)]",
          note.pin,
        )}
      />
      <p className="whitespace-pre-line break-words text-[1.2rem] font-semibold leading-snug">
        <span className="sr-only">Anonymous confession: </span>
        {text}
      </p>
      <footer className="mt-1.5 flex items-center">
        <motion.button
          type="button"
          onClick={() => {
            onLove(confession.id);
            kick(lovedByMe ? -30 : 62);
          }}
          whileTap={{ scale: 0.9 }}
          aria-pressed={lovedByMe}
          aria-label={`${lovedByMe ? "Loved" : "Love this"} · ${loves} ${loves === 1 ? "love" : "loves"}`}
          className="-ml-2 flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-2"
        >
          {/* A fresh key replays the pop each time it's loved. */}
          <motion.span
            key={lovedByMe ? "on" : "off"}
            initial={lovedByMe ? { scale: 0.5 } : false}
            animate={{ scale: 1 }}
            transition={SPRING.snap}
            className="flex"
          >
            <Heart className={cn("h-5 w-5", lovedByMe && "fill-current")} aria-hidden />
          </motion.span>
          <span className={cn("text-[1rem] tabular-nums", lovedByMe && "font-bold")}>{loves}</span>
        </motion.button>
        <span className="ml-auto text-[0.9rem] font-medium text-ink/80">
          {formatTimeAgo(createdAt, now)}
          {mine && " · Yours"}
        </span>
        <button
          type="button"
          onClick={() => onMore(confession)}
          aria-label={mine ? "Options for your confession" : "Options for this confession"}
          className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
        >
          <MoreHorizontal className="h-5 w-5" />
        </button>
      </footer>
    </motion.article>
  );
});
