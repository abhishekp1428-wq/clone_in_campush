import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Check, X } from "lucide-react";
import { useEffect, useState } from "react";
import { ACTIVITIES } from "@/config/activities";
import { EASE_OUT_QUINT, SPRING } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { useApp } from "@/state/useApp";
import type { TwoTruthsRun } from "@/types";
import { ActivityShell, Portrait } from "./ActivityShell";
import type { ActivityScreenProps } from "./types";

/** Two Truths: three things about them, one of which isn't true. Which one? */
export function TwoTruths({ duo, partner, presence, onClose, onTalk }: ActivityScreenProps) {
  const { startTwoTruths, guessTwoTruths } = useApp();
  // Starting a run changes app state, so it happens after the first render.
  const [runId, setRunId] = useState<string | null>(null);
  useEffect(() => {
    setRunId(startTwoTruths(duo.id));
  }, [duo.id, startTwoTruths]);
  const run = duo.runs.find((r): r is TwoTruthsRun => r.id === runId && r.kind === "two_truths");
  const [picked, setPicked] = useState<number | null>(null);

  if (!run) {
    return (
      <ActivityShell title={ACTIVITIES.two_truths.title} room="games" onClose={onClose}>
        <p className="m-auto text-center text-white/75">Getting {partner.name}'s three things…</p>
      </ActivityShell>
    );
  }

  const revealed = run.guess !== null;
  const right = run.guess === run.lieIndex;

  return (
    <ActivityShell
      title={ACTIVITIES.two_truths.title}
      room="games"
      partner={{ person: partner, presence }}
      onClose={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: EASE_OUT_QUINT }}
        className="mt-6 text-center"
      >
        <Portrait src={partner.photo} label={partner.name} size={64} className="mx-auto" />
        <h1 className="mt-4 font-display text-[1.7rem] leading-tight">
          Two of these are true.
        </h1>
        <p className="mt-1.5 text-sm text-white/70">Which one isn't true?</p>
      </motion.div>

      <ul className="mt-6 space-y-3">
        {run.statements.map((statement, i) => {
          const isLie = i === run.lieIndex;
          const chosen = (revealed ? run.guess : picked) === i;
          return (
            <motion.li
              key={statement}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...SPRING.card, delay: 0.1 + i * 0.07 }}
            >
              <button
                type="button"
                disabled={revealed}
                aria-pressed={chosen}
                onClick={() => setPicked(i)}
                className={cn(
                  "relative flex w-full items-start gap-3 rounded-[1.4rem] px-4 py-4 text-left transition-colors",
                  revealed
                    ? isLie
                      ? "bg-white text-foreground shadow-2xl"
                      : "bg-white/10 text-white/70 ring-1 ring-white/10"
                    : chosen
                      ? "bg-white text-foreground shadow-xl"
                      : "bg-white/10 text-white ring-1 ring-white/15 hover:bg-white/15",
                )}
              >
                <span
                  className={cn(
                    "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[0.7rem] font-bold",
                    revealed && isLie
                      ? "bg-rose-500 text-white"
                      : chosen
                        ? "bg-primary-strong text-primary-foreground"
                        : "bg-white/15 text-white/70",
                  )}
                >
                  {revealed && isLie ? <X className="h-3.5 w-3.5" /> : i + 1}
                </span>
                <span className="text-[0.98rem] leading-snug">{statement}</span>
              </button>
            </motion.li>
          );
        })}
      </ul>

      <div className="mt-auto pt-6">
        <AnimatePresence mode="wait">
          {revealed ? (
            <motion.div key="result" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="text-center">
              <p className="font-display text-[1.45rem]">{right ? "You got it." : "Not quite."}</p>
              <p className="mt-1 text-sm text-white/75">
                {right
                  ? `That one wasn't true. The rest are ${partner.name}, exactly.`
                  : `The one that isn't true: “${run.statements[run.lieIndex]}”`}
              </p>
              <p className="mt-2 text-sm text-white/60">Now you know.</p>
              <div className="mt-5 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={onTalk}
                  className="flex min-h-14 items-center justify-center gap-2 rounded-full bg-white text-sm font-semibold text-foreground tap"
                >
                  Ask about it <ArrowRight className="h-4 w-4" aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-12 rounded-full text-sm font-semibold text-white/80 ring-1 ring-white/20 transition hover:bg-white/10"
                >
                  Back to your Duo
                </button>
              </div>
            </motion.div>
          ) : (
            <motion.button
              key="lock"
              type="button"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => picked !== null && guessTwoTruths(duo.id, run.id, picked)}
              disabled={picked === null}
              className="flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-white text-sm font-semibold text-foreground transition disabled:bg-white/20 disabled:text-white/50 tap"
            >
              <Check className="h-4 w-4" aria-hidden /> That's the one
            </motion.button>
          )}
        </AnimatePresence>
      </div>
    </ActivityShell>
  );
}
