import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Check } from "lucide-react";
import { useState } from "react";
import { ACTIVITIES } from "@/config/activities";
import {
  bothPickedLine,
  choiceQuestion,
  describeRounds,
  optionPhrase,
  pickChoiceQuestions,
  type ChoiceGameKind,
  type ChoiceRun,
} from "@/lib/activities";
import { EASE_OUT_QUINT, SPRING } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { duoPartnerService } from "@/services";
import { useApp } from "@/state/useApp";
import type { Choice, ChoiceRound } from "@/types";
import { ActivityShell, Portrait, RevealCountdown } from "./ActivityShell";
import type { ActivityScreenProps } from "./types";

type Phase = "choose" | "locked" | "countdown" | "reveal" | "done";

/**
 * This or That and Would You Rather: choose, lock in, and both picks reveal
 * together. The partner takes a beat to choose, like a person would.
 */
export function ChoiceGame({
  kind,
  duo,
  profile,
  partner,
  me,
  presence,
  onClose,
  onTalk,
}: ActivityScreenProps & { kind: ChoiceGameKind }) {
  const { startChoiceGame, answerChoiceGame } = useApp();
  const info = ACTIVITIES[kind];
  const [sessionRunId, setSessionRunId] = useState<string | null>(
    () => duo.runs.find((run) => run.kind === kind && run.status === "inProgress")?.id ?? null,
  );
  // Before the first answer, preview the questions the session will use.
  const [previewIds] = useState(() =>
    pickChoiceQuestions(
      kind,
      duo.id,
      new Set(duo.runs.flatMap((run) => (run.kind === kind ? run.questionIds : []))),
    ),
  );
  const run = duo.runs.find((r): r is ChoiceRun => r.id === sessionRunId && r.kind === kind);
  const questionIds = run?.questionIds ?? previewIds;
  const answered = run?.rounds.length ?? 0;
  const total = questionIds.length;

  const [phase, setPhase] = useState<Phase>("choose");
  const [selected, setSelected] = useState<Choice | null>(null);
  const [round, setRound] = useState<ChoiceRound | null>(null);

  const index = phase === "choose" ? answered : Math.max(0, answered - 1);
  const question = choiceQuestion(kind, questionIds[index] ?? "");

  const lockIn = () => {
    if (selected === null || !question) return;
    const id = sessionRunId ?? startChoiceGame(duo.id, kind);
    if (!id) return;
    setSessionRunId(id);
    const result = answerChoiceGame(duo.id, kind, id, question.id, selected);
    if (!result) return;
    setRound(result);
    setPhase("locked");
    // A beat while they choose, then the countdown.
    window.setTimeout(
      () => setPhase("countdown"),
      duoPartnerService.thinkingMs(profile, `${kind}:${question.id}`),
    );
  };

  const next = () => {
    if (answered >= total) {
      setPhase("done");
      return;
    }
    setSelected(null);
    setRound(null);
    setPhase("choose");
  };

  if (phase === "done" && run) {
    return (
      <Summary run={run} partnerName={partner.name} onClose={onClose} onTalk={onTalk} />
    );
  }

  if (!question) {
    return (
      <ActivityShell title={info.title} room="games" onClose={onClose}>
        <p className="m-auto text-center text-white/75">No questions left right now.</p>
      </ActivityShell>
    );
  }

  const revealed = phase === "reveal" && round !== null;
  const same = revealed && round.mine === round.theirs;
  const pickedPhrase = round ? optionPhrase(question.options[round.mine]) : "";

  return (
    <ActivityShell
      title={info.title}
      room="games"
      step={{ current: Math.min(total, index + 1), total }}
      partner={{ person: partner, presence }}
      onClose={onClose}
    >
      <p className="mt-5 text-center text-sm text-white/70">
        Choose your answer. Your choices reveal together.
      </p>
      <AnimatePresence mode="wait">
        <motion.h1
          key={question.id}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.3, ease: EASE_OUT_QUINT }}
          className="mt-3 text-center font-display text-[1.75rem] leading-tight"
        >
          {question.prompt}
        </motion.h1>
      </AnimatePresence>

      <div className="relative mt-7 flex flex-col gap-3" role="radiogroup" aria-label={question.prompt}>
        {question.options.map((option, i) => {
          const choice: Choice = i === 0 ? 0 : 1;
          const isSelected = selected === choice;
          const mine = revealed && round.mine === choice;
          const theirs = revealed && round.theirs === choice;
          return (
            <motion.button
              key={`${question.id}-${option.label}`}
              type="button"
              role="radio"
              aria-checked={isSelected}
              disabled={phase !== "choose"}
              onClick={() => setSelected(choice)}
              initial={{ opacity: 0, y: 16 }}
              animate={{
                opacity: revealed && !mine && !theirs ? 0.45 : 1,
                y: 0,
                scale: isSelected && phase === "choose" ? 1.02 : 1,
              }}
              transition={{ ...SPRING.card, delay: phase === "choose" ? i * 0.06 : 0 }}
              className={cn(
                "relative flex min-h-[7.25rem] w-full flex-col justify-center rounded-[1.6rem] px-6 text-left transition-colors",
                isSelected || mine || theirs
                  ? "bg-white text-foreground shadow-2xl"
                  : "bg-white/10 text-white ring-1 ring-white/15 hover:bg-white/15",
              )}
            >
              <span className="text-[0.66rem] font-semibold uppercase tracking-[0.18em] opacity-55">
                {kind === "this_or_that" ? (i === 0 ? "This" : "That") : i === 0 ? "Or this" : "Or that"}
              </span>
              <span className="mt-1 font-display text-[1.55rem] leading-tight">{option.label}</span>
              {revealed && (mine || theirs) && (
                <motion.span
                  initial={{ opacity: 0, scale: 0.6 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={SPRING.soft}
                  className="absolute right-4 top-1/2 flex -translate-y-1/2 items-center"
                >
                  {theirs && <Portrait src={partner.photo} label={partner.name} size={34} />}
                  {mine && (
                    <Portrait src={me.photo} label="You" size={34} className={theirs ? "-ml-2.5" : undefined} />
                  )}
                </motion.span>
              )}
              {isSelected && phase === "choose" && (
                <span className="absolute right-4 top-4 flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground">
                  <Check className="h-3.5 w-3.5" aria-hidden />
                </span>
              )}
            </motion.button>
          );
        })}
        {phase === "choose" && (
          <span className="pointer-events-none absolute left-1/2 top-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-foreground text-[0.7rem] font-semibold uppercase text-white ring-4 ring-white/10">
            or
          </span>
        )}
        {phase === "countdown" && <RevealCountdown onDone={() => setPhase("reveal")} />}
      </div>

      <div className="mt-auto pt-6">
        <AnimatePresence mode="wait">
          {revealed ? (
            <motion.div
              key="reaction"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="text-center"
            >
              <p className="font-display text-[1.35rem] leading-snug">
                {same ? bothPickedLine(pickedPhrase) : "You went different ways."}
              </p>
              <p className="mt-1 text-sm text-white/70">
                {same ? "Okay, that's a start." : "Maybe that's more interesting."}
              </p>
              <button
                type="button"
                onClick={next}
                className="mt-5 flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-white text-sm font-semibold text-foreground tap"
              >
                {answered >= total ? "See how it went" : "Next question"}
                <ArrowRight className="h-4 w-4" aria-hidden />
              </button>
            </motion.div>
          ) : (
            <motion.div key="lock" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <p className="mb-3 flex items-center justify-center gap-2 text-xs text-white/60" aria-live="polite">
                <Portrait src={partner.photo} label={partner.name} size={20} className="ring-1" />
                {phase === "choose"
                  ? `${partner.name} is choosing too`
                  : `${partner.name} is locking in…`}
              </p>
              <button
                type="button"
                onClick={lockIn}
                disabled={selected === null || phase !== "choose"}
                className="min-h-14 w-full rounded-full bg-white text-sm font-semibold text-foreground transition disabled:bg-white/20 disabled:text-white/50 tap"
              >
                {phase === "choose" ? "Lock in" : "Locked in"}
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </ActivityShell>
  );
}

function Summary({
  run,
  partnerName,
  onClose,
  onTalk,
}: {
  run: ChoiceRun;
  partnerName: string;
  onClose: () => void;
  onTalk: () => void;
}) {
  const rounds = describeRounds(run);
  const same = rounds.filter((r) => r.same).length;
  return (
    <ActivityShell title={ACTIVITIES[run.kind].title} room="games" onClose={onClose}>
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: EASE_OUT_QUINT }}
        className="mt-6 text-center"
      >
        <h1 className="font-display text-[1.9rem] leading-tight">That was fun.</h1>
        <p className="mt-1.5 text-white/75">
          {same > 0
            ? `You found ${same} ${same === 1 ? "thing" : "things"} in common.`
            : "No overlap this time. That's a conversation in itself."}
        </p>
      </motion.div>
      <ul className="mt-5 space-y-1.5">
        {rounds.map((r, i) => (
          <motion.li
            key={r.question.id}
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.15 + i * 0.06 }}
            className="rounded-2xl bg-white/8 px-4 py-2.5 ring-1 ring-white/10"
          >
            <p className="text-[0.7rem] text-white/55">{r.question.prompt}</p>
            <p className="text-[0.84rem] font-medium">
              {r.same ? (
                <span className="inline-flex items-center gap-1.5">
                  <Check className="h-3.5 w-3.5 text-amber-200" aria-hidden /> Both: {r.mine}
                </span>
              ) : (
                <>
                  You: {r.mine} <span className="text-white/45">·</span> {partnerName}: {r.theirs}
                </>
              )}
            </p>
          </motion.li>
        ))}
      </ul>
      <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-white/55">
        <Check className="h-3.5 w-3.5" aria-hidden /> Saved to your moments
      </p>
      <div className="mt-auto flex flex-col gap-2 pt-4">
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
      </div>
    </ActivityShell>
  );
}

export function ThisOrThat(props: ActivityScreenProps) {
  return <ChoiceGame {...props} kind="this_or_that" />;
}

export function WouldYouRather(props: ActivityScreenProps) {
  return <ChoiceGame {...props} kind="would_you_rather" />;
}
