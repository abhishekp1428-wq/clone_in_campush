import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Bookmark, Plus } from "lucide-react";
import { Fragment, useState, type ReactNode } from "react";
import { ACTIVITIES } from "@/config/activities";
import { HANGOUT_MAX_PICKS, HANGOUT_STEPS } from "@/data/duoActivities";
import {
  EMPTY_PICKS,
  hangoutAgreement,
  hangoutOverlap,
  planHighlights,
} from "@/lib/activities";
import { toggleItem } from "@/lib/array";
import { EASE_OUT_QUINT, SPRING } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { useApp } from "@/state/useApp";
import type { HangoutPicks } from "@/types";
import {
  ActivityLoading,
  ActivityProblem,
  ActivityShell,
  ReadyToReveal,
  WaitingForPartner,
} from "./ActivityShell";
import type { ActivityScreenProps } from "./types";
import { useRun } from "./useRun";

const AGREEMENT_COPY = {
  all: "Looks like you've got a plan.",
  some: "You're close. Here's where you meet.",
  none: "Different ideas. That's a good conversation.",
} as const;

/** Build a first hangout: pick where, mood and when; see where you meet in the middle. */
export function FirstHangout({
  duo,
  partner,
  me,
  presence,
  live,
  onClose,
  onTalk,
}: ActivityScreenProps) {
  const { revealRun, savePlan } = useApp();
  const { run, error, busy, answer, act, restart } = useRun(duo, "first_hangout");
  const [stage, setStage] = useState<"pick" | "countdown" | "revealed">("pick");
  const [stepIndex, setStepIndex] = useState(0);
  const [picks, setPicks] = useState<HangoutPicks>(EMPTY_PICKS);
  const title = ACTIVITIES.first_hangout.title;

  const shell = (content: ReactNode, step?: { current: number; total: number }) => (
    <ActivityShell
      title={title}
      room="hangout"
      step={step}
      partner={{ person: partner, presence }}
      onClose={onClose}
    >
      {content}
    </ActivityShell>
  );

  if (!run) {
    return <ActivityLoading title={title} room="hangout" error={error} onRetry={restart} onClose={onClose} />;
  }

  // Revealed.
  if (run.mine && run.theirs && run.status === "completed" && stage !== "countdown") {
    const mine = run.mine;
    const overlap = hangoutOverlap(mine, run.theirs);
    const agreement = hangoutAgreement(overlap);
    const highlights = planHighlights(overlap);
    return shell(
      <>
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="mt-8 text-center text-sm text-white/70"
        >
          {highlights.length > 0 ? "You both picked…" : "You each picked something different."}
        </motion.p>
        {highlights.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            {highlights.map((value, i) => (
              <Fragment key={value}>
                {i > 0 && (
                  <motion.span
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ delay: 0.2 + i * 0.22 }}
                    aria-hidden
                  >
                    <Plus className="h-4 w-4 text-white/50" />
                  </motion.span>
                )}
                <motion.span
                  initial={{ opacity: 0, y: 12, scale: 0.9 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ ...SPRING.soft, delay: 0.1 + i * 0.22 }}
                  className="rounded-2xl bg-white px-4 py-2.5 font-display text-[1.2rem] text-foreground shadow-xl"
                >
                  {value}
                </motion.span>
              </Fragment>
            ))}
          </div>
        )}
        <motion.h1
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.25 + highlights.length * 0.22, duration: 0.4, ease: EASE_OUT_QUINT }}
          className="mt-6 text-center font-display text-[1.6rem] leading-snug"
        >
          {AGREEMENT_COPY[agreement]}
        </motion.h1>

        {agreement !== "all" && (
          <ul className="mt-5 space-y-2">
            {HANGOUT_STEPS.filter((step) => overlap[step.category].length === 0).map((step) => (
              <li key={step.category} className="rounded-2xl bg-white/8 px-4 py-3 text-sm ring-1 ring-white/10">
                <span className="text-[0.7rem] uppercase tracking-wider text-white/55">{step.title}</span>
                <span className="mt-0.5 block">
                  You: {mine[step.category].join(", ")}{" "}
                  <span className="text-white/45">·</span> {partner.name}:{" "}
                  {run.theirs?.[step.category].join(", ")}
                </span>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-auto flex flex-col gap-2 pt-6">
          <ActivityProblem error={error} />
          <button
            type="button"
            onClick={() => {
              act((id) => savePlan(duo.id, id)).catch(() => undefined);
            }}
            disabled={run.saved || busy || highlights.length === 0}
            className="flex min-h-14 items-center justify-center gap-2 rounded-full bg-white text-sm font-semibold text-foreground transition disabled:bg-white/20 disabled:text-white/70 tap"
          >
            <Bookmark className="h-4 w-4" fill={run.saved ? "currentColor" : "none"} aria-hidden />
            {run.saved ? "Saved to your Duo" : "Save this moment"}
          </button>
          <button
            type="button"
            onClick={onTalk}
            className="flex min-h-12 items-center justify-center gap-2 rounded-full text-sm font-semibold text-white ring-1 ring-white/25 transition hover:bg-white/10"
          >
            Talk about it <ArrowRight className="h-4 w-4" aria-hidden />
          </button>
        </div>
      </>,
    );
  }

  if (run.status === "waitingForPartner") {
    return shell(
      <WaitingForPartner
        partner={partner}
        live={live}
        lockedLabel="Your picks are locked in"
        onBack={onClose}
      />,
    );
  }

  if (run.status === "readyToReveal" || stage === "countdown") {
    return shell(
      <>
        <ReadyToReveal
          partner={partner}
          me={me}
          line={`${partner.name} has picked too.`}
          counting={stage === "countdown"}
          onReveal={() => setStage("countdown")}
          onCounted={() => {
            act((id) => revealRun(duo.id, id)).catch(() => undefined);
            setStage("revealed");
          }}
        />
        <ActivityProblem error={error} />
      </>,
    );
  }

  // Picking: where → mood → when.
  const step = HANGOUT_STEPS[stepIndex] ?? HANGOUT_STEPS[0];
  if (!step) return shell(null);
  const chosen = picks[step.category];
  const last = stepIndex === HANGOUT_STEPS.length - 1;

  const toggle = (value: string) =>
    setPicks((current) => {
      const list = current[step.category];
      if (!list.includes(value) && list.length >= HANGOUT_MAX_PICKS) return current;
      return { ...current, [step.category]: toggleItem(list, value) };
    });

  const advance = () => {
    if (!last) {
      setStepIndex((i) => i + 1);
      return;
    }
    if (busy) return;
    answer("picks", { type: "hangout", ...picks }).catch(() => undefined);
  };

  return shell(
    <>
      {stepIndex === 0 && (
        <p className="mt-6 text-center text-sm text-white/70">
          Pick what sounds right. We'll see where you meet in the middle.
        </p>
      )}
      <AnimatePresence mode="wait">
        <motion.div
          key={step.category}
          initial={{ opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -16 }}
          transition={{ duration: 0.28, ease: EASE_OUT_QUINT }}
        >
          <h1 className={cn("font-display text-[2rem] leading-tight", stepIndex === 0 ? "mt-3" : "mt-8")}>
            {step.title}
          </h1>
          <p className="mt-1 text-xs text-white/55">Pick up to {HANGOUT_MAX_PICKS}.</p>
          <div className="mt-5 flex flex-wrap gap-2.5" role="group" aria-label={step.title}>
            {step.options.map((option) => {
              const active = chosen.includes(option.value);
              return (
                <motion.button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggle(option.value)}
                  whileTap={{ scale: 0.95 }}
                  className={cn(
                    "min-h-12 rounded-full px-5 text-[0.95rem] font-medium transition-colors",
                    active
                      ? "bg-white text-foreground shadow-lg"
                      : "bg-white/10 text-white ring-1 ring-white/15 hover:bg-white/15",
                  )}
                >
                  {option.value}
                </motion.button>
              );
            })}
          </div>
        </motion.div>
      </AnimatePresence>
      <div className="mt-auto pt-6">
        <ActivityProblem error={error} />
      </div>
      <div className="flex gap-2">
        {stepIndex > 0 && (
          <button
            type="button"
            onClick={() => setStepIndex((i) => i - 1)}
            aria-label="Previous question"
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full ring-1 ring-white/25 transition hover:bg-white/10"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
        )}
        <button
          type="button"
          onClick={advance}
          disabled={chosen.length === 0 || busy}
          className="flex min-h-14 flex-1 items-center justify-center gap-2 rounded-full bg-white text-sm font-semibold text-foreground transition disabled:bg-white/20 disabled:text-white/50 tap"
        >
          {last ? "Lock in" : "Next"} <ArrowRight className="h-4 w-4" aria-hidden />
        </button>
      </div>
    </>,
    { current: stepIndex + 1, total: HANGOUT_STEPS.length },
  );
}
