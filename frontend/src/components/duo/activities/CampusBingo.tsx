import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Check } from "lucide-react";
import { useState, type ReactNode } from "react";
import { ACTIVITIES } from "@/config/activities";
import { CAMPUS_BINGO } from "@/data/duoActivities";
import { bingoOverlap } from "@/lib/activities";
import { EASE_OUT_QUINT, SPRING } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { useApp } from "@/state/useApp";
import type { CampusBingoRun } from "@/types";
import { ActivityShell, Portrait, ReadyToReveal, WaitingForPartner } from "./ActivityShell";
import type { ActivityScreenProps } from "./types";

/**
 * Campus Bingo: mark what you've done here, they mark theirs, and the squares
 * you both checked light up together.
 */
export function CampusBingo({ duo, partner, me, presence, live, onClose, onTalk }: ActivityScreenProps) {
  const { lockBingo, revealRun } = useApp();
  const openRun = duo.runs.find(
    (run): run is CampusBingoRun =>
      run.kind === "campus_bingo" &&
      (run.status === "waitingForPartner" || run.status === "readyToReveal"),
  );
  const [sessionRunId, setSessionRunId] = useState<string | null>(openRun?.id ?? null);
  const [stage, setStage] = useState<"mark" | "countdown" | "revealed">("mark");
  const [marks, setMarks] = useState<string[]>([]);

  const run = duo.runs.find(
    (r): r is CampusBingoRun => r.id === sessionRunId && r.kind === "campus_bingo",
  );
  const revealed = run && (stage === "revealed" || (run.status === "completed" && stage !== "countdown"));
  const shared = run && revealed ? bingoOverlap(run) : [];
  const sharedIds = new Set(shared.map((item) => item.id));

  const toggle = (id: string) =>
    setMarks((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]));

  const lockIn = () => {
    if (marks.length === 0) return;
    const id = lockBingo(duo.id, marks);
    if (id) setSessionRunId(id);
  };

  const shell = (children: ReactNode) => (
    <ActivityShell
      title={ACTIVITIES.campus_bingo.title}
      room="campus"
      partner={{ person: partner, presence }}
      onClose={onClose}
    >
      {children}
    </ActivityShell>
  );

  if (run && run.status === "waitingForPartner") {
    return shell(
      <WaitingForPartner
        partner={partner}
        live={live}
        lockedLabel={`${run.mine.length} marked`}
        onBack={onClose}
      />,
    );
  }

  if (run && (run.status === "readyToReveal" || stage === "countdown")) {
    return shell(
      <ReadyToReveal
        partner={partner}
        me={me}
        line={`${partner.name} marked theirs too.`}
        counting={stage === "countdown"}
        onReveal={() => setStage("countdown")}
        onCounted={() => {
          revealRun(duo.id, run.id);
          setStage("revealed");
        }}
      />,
    );
  }

  const mine = new Set(revealed && run ? run.mine : marks);
  const theirs = new Set(revealed && run ? (run.theirs ?? []) : []);

  return shell(
    <>
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: EASE_OUT_QUINT }}
        className="mt-5 text-center"
      >
        <h1 className="font-display text-[1.7rem] leading-tight">
          {revealed ? `You both checked ${shared.length}.` : "Campus Bingo"}
        </h1>
        <p className="mt-1.5 text-sm text-white/70">
          {revealed
            ? shared.length > 0
              ? "You already share a few campus stories."
              : "Different campus stories so far. Plenty to tell."
            : "Mark everything you've actually done here."}
        </p>
      </motion.div>

      <ul className="mt-6 grid grid-cols-3 gap-2">
        {CAMPUS_BINGO.map((item, i) => {
          const checked = mine.has(item.id);
          const both = sharedIds.has(item.id);
          const onlyTheirs = revealed && theirs.has(item.id) && !checked;
          return (
            <motion.li
              key={item.id}
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ ...SPRING.card, delay: 0.05 + i * 0.03 }}
            >
              <button
                type="button"
                aria-pressed={checked}
                disabled={Boolean(revealed)}
                onClick={() => toggle(item.id)}
                className={cn(
                  "relative flex h-[5.6rem] w-full flex-col justify-end rounded-2xl p-2.5 text-left text-[0.72rem] leading-snug transition-colors",
                  both
                    ? "bg-white text-foreground shadow-[0_10px_30px_-12px_hsl(38_90%_60%/0.8)] ring-2 ring-gold"
                    : checked
                      ? "bg-white/90 text-foreground"
                      : onlyTheirs
                        ? "bg-white/15 text-white/80 ring-1 ring-white/25"
                        : "bg-white/8 text-white/75 ring-1 ring-white/10 hover:bg-white/12",
                )}
              >
                {both && (
                  <motion.span
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    transition={SPRING.soft}
                    className="absolute right-1.5 top-1.5 flex items-center"
                  >
                    <Portrait src={partner.photo} label={partner.name} size={20} className="ring-1" />
                    <Portrait src={me.photo} label="You" size={20} className="-ml-1.5 ring-1" />
                  </motion.span>
                )}
                {!both && checked && (
                  <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                    <Check className="h-3 w-3" aria-hidden />
                  </span>
                )}
                {!both && onlyTheirs && (
                  <span className="absolute right-1.5 top-1.5">
                    <Portrait src={partner.photo} label={partner.name} size={20} className="ring-1" />
                  </span>
                )}
                {item.text}
              </button>
            </motion.li>
          );
        })}
      </ul>

      <div className="mt-auto pt-6">
        <AnimatePresence mode="wait">
          {revealed ? (
            <motion.div key="done" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col gap-2">
              <button
                type="button"
                onClick={onTalk}
                className="flex min-h-14 items-center justify-center gap-2 rounded-full bg-white text-sm font-semibold text-foreground tap"
              >
                Talk about it <ArrowRight className="h-4 w-4" aria-hidden />
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-h-12 rounded-full text-sm font-semibold text-white/80 ring-1 ring-white/20 transition hover:bg-white/10"
              >
                Back to your Duo
              </button>
            </motion.div>
          ) : (
            <motion.button
              key="lock"
              type="button"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={lockIn}
              disabled={marks.length === 0}
              className="min-h-14 w-full rounded-full bg-white text-sm font-semibold text-foreground transition disabled:bg-white/20 disabled:text-white/50 tap"
            >
              {marks.length === 0 ? "Mark what you've done" : `Lock in ${marks.length}`}
            </motion.button>
          )}
        </AnimatePresence>
      </div>
    </>,
  );
}
