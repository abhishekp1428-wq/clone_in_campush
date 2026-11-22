import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { useEffect, useRef } from "react";
import { useScrollLock } from "@/hooks/useScrollLock";
import { DEAL_STAGGER, INK, SPRING } from "@/lib/motion";
import type { ActivityKind } from "@/types";
import { GAME_MARKS } from "../games/marks";
import { GAME_TILT } from "../games/tilt";

/** What a Duo is for, in the order the sentence says it, each drawn as one of its games. */
const WAYS: readonly { label: string; kind: ActivityKind }[] = [
  { label: "Talk", kind: "our_questions" },
  { label: "Play", kind: "this_or_that" },
  { label: "Listen", kind: "song_swap" },
  { label: "Watch", kind: "movie_pick" },
  { label: "Plan", kind: "first_hangout" },
];

/**
 * The first Duo, once: "Welcome to your Duo." A sheet of paper over the home,
 * which is already there underneath: a line, five small drawings, and a way
 * in. No tutorial. With reduced motion it only fades.
 */
export function WelcomeIntro({ open, onStart }: { open: boolean; onStart: () => void }) {
  return <AnimatePresence>{open && <Intro onStart={onStart} />}</AnimatePresence>;
}

function Intro({ onStart }: { onStart: () => void }) {
  useScrollLock(true);
  const reduce = useReducedMotion() === true;
  // Focus goes to the way in, without scrolling to it: at large text the sheet
  // is taller than the screen, and it opens at its heading.
  const start = useRef<HTMLButtonElement>(null);
  useEffect(() => start.current?.focus({ preventScroll: true }), []);
  return (
    <motion.div
      // At the foot of the screen; taller than it (large text), it starts at the top and scrolls.
      className="fixed inset-0 z-40 flex flex-col items-center overflow-y-auto overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-labelledby="duo-welcome-title"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.25 } }}
    >
      <button type="button" onClick={onStart} aria-label="Close" className="fixed inset-0 bg-ink/70" />
      {/* The paper slides up on its spring, and fades in on an Ink so the spring's tail isn't left see-through. */}
      <motion.section
        className="on-paper relative mx-3 mb-3 mt-auto w-[calc(100%-1.5rem)] max-w-md shrink-0 rounded-[1.1rem] bg-paper p-[min(1.5rem,24px)] pb-[max(min(1.5rem,24px),env(safe-area-inset-bottom))] text-foreground card-shadow"
        style={{ rotate: -0.6 }}
        initial={{ y: reduce ? 0 : 60, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: reduce ? 0 : 40, opacity: 0 }}
        transition={{ y: { ...SPRING.sheet, delay: 0.1 }, opacity: { ...INK, delay: 0.1 } }}
      >
        {/* The sheet's padding and its heading stop growing (24px, 44px), so "Welcome" fits whole at 200% text. */}
        <h2 id="duo-welcome-title" className="font-display text-[min(2rem,44px)] leading-tight">
          Welcome to your Duo.
        </h2>
        <p className="mt-2 text-[0.95rem] leading-relaxed text-muted-foreground">
          Talk, play, listen, watch, or make a plan together.
        </p>
        {/* Five across; fewer to a row at large text, rather than off the edge. */}
        <ul
          role="list"
          className="mt-5 grid grid-cols-[repeat(auto-fit,minmax(max(44px,2.75rem),1fr))] gap-x-1 gap-y-3"
          aria-hidden
        >
          {WAYS.map(({ label, kind }, i) => {
            const Mark = GAME_MARKS[kind];
            return (
              <motion.li
                key={kind}
                className="flex flex-col items-center gap-1.5"
                initial={{ opacity: 0, y: reduce ? 0 : 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...INK, delay: 0.3 + i * DEAL_STAGGER }}
              >
                <span
                  className="block h-11 w-11 overflow-hidden rounded-[4px] soft-shadow"
                  style={{ rotate: `${GAME_TILT[kind]}deg` }}
                >
                  <Mark className="block h-full w-full" />
                </span>
                <span className="text-[0.75rem] font-semibold text-muted-foreground">{label}</span>
              </motion.li>
            );
          })}
        </ul>
        <button
          ref={start}
          type="button"
          onClick={onStart}
          className="mt-6 flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-primary font-title text-[0.969rem] text-ink"
        >
          Let's start <ArrowRight className="h-4 w-4" aria-hidden />
        </button>
      </motion.section>
    </motion.div>
  );
}
