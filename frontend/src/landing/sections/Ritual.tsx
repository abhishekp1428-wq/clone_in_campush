import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Lock } from "lucide-react";
import { useEffect, useState } from "react";
import { Stub } from "@/components/ui/Stub";
import { cn } from "@/lib/utils";
import { PaperPortrait } from "../art/PaperPortrait";
import { SampleTag } from "../components/Paper";
import { SAMPLE_ROUNDS } from "../data";
import { CONTAINER, FIELD, SECTION_Y, SPRINGS, TYPE } from "../tokens";

type Stage = "choose" | "counting" | "revealed";

/**
 * A real round of This or That, using the app's own questions and starters. The
 * ritual is the mechanism, so it's something you do here rather than read about.
 * The other side is a sample, and it never leaves the page.
 */
function Round({ onKept }: { onKept: (line: string) => void }) {
  const reduce = useReducedMotion();
  const [roundIndex, setRoundIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [stage, setStage] = useState<Stage>("choose");
  const [count, setCount] = useState(3);

  const round = SAMPLE_ROUNDS[roundIndex % SAMPLE_ROUNDS.length] ?? SAMPLE_ROUNDS[0];
  const mine = picked === null ? null : round.options[picked];
  const theirs = round.options[round.theirs];
  const same = picked === round.theirs;

  useEffect(() => {
    if (stage !== "counting") return;
    if (reduce || count === 0) {
      setStage("revealed");
      const theirLabel = round.options[round.theirs]?.label ?? "";
      onKept(picked === round.theirs ? `${theirLabel}, both of you` : `You and Kavya, disagreeing`);
      return;
    }
    const tick = window.setTimeout(() => setCount((n) => n - 1), 720);
    return () => window.clearTimeout(tick);
  }, [count, onKept, picked, reduce, round, stage]);

  const lockIn = () => {
    setCount(3);
    setStage("counting");
  };
  const nextRound = () => {
    setPicked(null);
    setStage("choose");
    setRoundIndex((i) => i + 1);
  };

  return (
    <div className="relative mx-auto w-full max-w-104 rounded-[1.25rem] bg-paper p-5 text-ink card-shadow sm:p-6">
      <div className="flex items-center gap-3">
        <span className="h-12 w-12 shrink-0 overflow-hidden rounded-full">
          <PaperPortrait person="kavya" />
        </span>
        <p className="min-w-0 flex-1 text-[1rem] font-semibold leading-tight">
          This or That
          <span className="block font-medium text-ink/75">with Kavya</span>
        </p>
        <SampleTag />
      </div>

      <p aria-live="polite" className="mt-5 min-h-[4.6rem] font-display text-[1.75rem] leading-[1.12]">
        {round.prompt}
      </p>

      <div className="mt-4 grid grid-cols-2 gap-2.5">
        {round.options.map((option, i) => {
          const chosen = picked === i;
          return (
            <button
              key={option.label}
              type="button"
              disabled={stage !== "choose"}
              aria-pressed={chosen}
              onClick={() => setPicked(i)}
              className={cn(
                "min-h-21 rounded-[0.9rem] px-3 py-2 text-[1.075rem] font-semibold leading-tight outline-hidden transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-paper",
                chosen ? "bg-primary text-ink" : "bg-ink/[0.07] text-ink hover:bg-ink/12",
                stage !== "choose" && !chosen && "opacity-50",
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>

      <div className="mt-4 min-h-38">
        <AnimatePresence mode="wait" initial={false}>
          {stage === "choose" && (
            <motion.div key="lock" exit={{ opacity: 0 }} transition={{ duration: 0.12 }}>
              <button
                type="button"
                disabled={picked === null}
                onClick={lockIn}
                className="flex min-h-13 w-full items-center justify-center gap-2 rounded-full bg-ink text-[1.05rem] font-semibold text-paper outline-hidden transition-opacity focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-paper disabled:opacity-35"
              >
                <Lock className="h-4 w-4" aria-hidden />
                Lock it in
              </button>
              <p className="mt-2.5 text-center text-[0.95rem] font-medium text-ink/75">
                {picked === null ? "Pick one. Kavya can't see yours yet." : "Neither of you can change it after this."}
              </p>
            </motion.div>
          )}

          {stage === "counting" && (
            <motion.p
              key="count"
              role="status"
              aria-label="Revealing"
              className="flex h-36 items-center justify-center font-display text-[5rem] leading-none text-primary"
              exit={{ opacity: 0 }}
              transition={{ duration: 0.1 }}
            >
              <span key={count} className="animate-stamp block">
                {count === 0 ? "" : count}
              </span>
            </motion.p>
          )}

          {stage === "revealed" && mine && theirs && (
            <motion.div key="done" role="status" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={SPRINGS.sheet}>
              <p className="text-[1.05rem] font-semibold leading-snug">
                {same ? "You both said " : "Kavya said "}
                {theirs.label.toLowerCase()}.
              </p>
              <p className="mt-2 w-fit max-w-full rounded-[0.9rem] rounded-bl-sm bg-primary px-3.5 py-2 text-[1.05rem] font-semibold leading-snug">
                {(same ? theirs : mine).starter}
              </p>
              <button
                type="button"
                onClick={nextRound}
                className="mt-3 min-h-11 text-[1rem] font-semibold underline underline-offset-4"
              >
                One more
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

/** Choose, lock in, 3·2·1, reveal: the thing every room does, playable. */
export function Ritual() {
  const f = FIELD.board;
  const [kept, setKept] = useState<string | null>(null);
  return (
    <section aria-labelledby="ritual-title" className={cn(f.bg, SECTION_Y)}>
      <div className={cn(CONTAINER, "grid grid-cols-1 items-center gap-12 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:gap-20")}>
        <div>
          <h2 id="ritual-title" className={TYPE.h2}>
            Choose. Lock in. 3·2·1.
          </h2>
          <p className={cn(TYPE.lead, f.muted, "mt-5 max-w-[30em]")}>
            The answering games work the same way. You both answer in secret, you count down, and the
            reveal hands you something to talk about. Anything worth keeping stays in your Duo as a
            moment. A game shows its last result and how often you've played it, and nothing else: no
            streaks, no records.
          </p>
          {/* Nothing is kept until you've played: the stub prints out of the board. */}
          <div className="mt-8 h-28 max-w-68 overflow-hidden">
            {kept ? (
              <motion.div
                key={kept}
                initial={{ y: "-100%" }}
                animate={{ y: 0 }}
                transition={{ duration: 0.7, ease: [0.23, 1, 0.32, 1] }}
              >
                <Stub title="Kept" line={kept} tone="marigold" />
              </motion.div>
            ) : (
              <p className="flex h-full items-center justify-center rounded-[0.9rem] border-2 border-dashed border-border px-5 text-center text-[1rem] font-medium text-muted-foreground">
                Play a round and your stub prints here.
              </p>
            )}
          </div>
        </div>
        <Round onKept={setKept} />
      </div>
    </section>
  );
}
