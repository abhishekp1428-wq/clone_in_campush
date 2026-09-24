import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Check } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { ACTIVITIES } from "@/config/activities";
import { guessMePrompt, guessMeQuestion } from "@/lib/activities";
import { EASE_OUT_QUINT, SPRING } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { useApp } from "@/state/useApp";
import type { GuessMeRun } from "@/types";
import { ActivityShell, Portrait } from "./ActivityShell";
import type { ActivityScreenProps } from "./types";

/**
 * Guess Me: what would they choose? Their real onboarding answer against three
 * they didn't pick. Getting it wrong is the point — now you know.
 */
export function GuessMe({ duo, profile, partner, presence, onClose, onTalk }: ActivityScreenProps) {
  const { startGuessMe, answerGuessMe } = useApp();
  const [runId, setRunId] = useState<string | null>(null);
  useEffect(() => {
    setRunId(startGuessMe(duo.id));
  }, [duo.id, startGuessMe]);
  const run = duo.runs.find((r): r is GuessMeRun => r.id === runId && r.kind === "guess_me");
  const [guess, setGuess] = useState<number | null>(null);

  const answered = run?.rounds.length ?? 0;
  const total = run?.questionIds.length ?? 3;
  const questionId = run?.questionIds[Math.min(answered, total - 1)] ?? "";
  const next = useMemo(() => {
    const question = guessMeQuestion(questionId);
    return question ? guessMePrompt(duo.id, profile, question) : null;
  }, [questionId, duo.id, profile]);

  // The answered question stays on screen through the reveal, even though the
  // run has already moved on.
  const [shown, setShown] = useState<typeof next>(null);
  const current = shown ?? next;
  const revealed = guess !== null;
  const done = run?.status === "completed" && !shown;

  const pick = (option: number) => {
    if (!current || !run) return;
    setShown(current);
    setGuess(option);
    answerGuessMe(duo.id, run.id, {
      questionId: current.question.id,
      options: current.options,
      guess: option,
      answer: current.answer,
    });
  };

  const goOn = () => {
    setShown(null);
    setGuess(null);
  };

  if (!run || (!current && !done)) {
    return (
      <ActivityShell title={ACTIVITIES.guess_me.title} room="games" onClose={onClose}>
        <p className="m-auto text-center text-white/75">Nothing left to guess right now.</p>
      </ActivityShell>
    );
  }

  if (done) {
    const right = run.rounds.filter((round) => round.guess === round.answer).length;
    return (
      <ActivityShell title={ACTIVITIES.guess_me.title} room="games" onClose={onClose}>
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: EASE_OUT_QUINT }}
          className="mt-8 text-center"
        >
          <Portrait src={partner.photo} label={partner.name} size={64} className="mx-auto" />
          <h1 className="mt-4 font-display text-[1.8rem] leading-tight">Now you know {partner.name} a little better.</h1>
          <p className="mt-1.5 text-white/75">
            {right === run.rounds.length
              ? "You read them perfectly."
              : right === 0
                ? "Nothing like you expected. That's the fun part."
                : "Some you saw coming, some you didn't."}
          </p>
        </motion.div>
        <ul className="mt-6 space-y-2">
          {run.rounds.map((round, i) => {
            const question = guessMeQuestion(round.questionId);
            return (
              <motion.li
                key={round.questionId}
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.12 + i * 0.07 }}
                className="rounded-2xl bg-white/8 px-4 py-3 ring-1 ring-white/10"
              >
                <p className="text-[0.7rem] text-white/55">
                  {question?.prompt.replace("{name}", partner.name) ?? "Guess"}
                </p>
                <p className="mt-0.5 text-[0.9rem] font-medium">
                  {round.options[round.answer]}
                  {round.guess !== round.answer && (
                    <span className="text-white/50"> · you said {round.options[round.guess]}</span>
                  )}
                </p>
              </motion.li>
            );
          })}
        </ul>
        <div className="mt-auto flex flex-col gap-2 pt-6">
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

  if (!current) return null;
  const correct = revealed && guess === current.answer;

  return (
    <ActivityShell
      title={ACTIVITIES.guess_me.title}
      room="games"
      step={{ current: Math.min(revealed ? answered : answered + 1, total), total }}
      partner={{ person: partner, presence }}
      onClose={onClose}
    >
      <AnimatePresence mode="wait">
        <motion.h1
          key={current.question.id}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.3, ease: EASE_OUT_QUINT }}
          className="mt-8 text-center font-display text-[1.7rem] leading-tight"
        >
          {current.prompt}
        </motion.h1>
      </AnimatePresence>

      <ul className="mt-7 space-y-2.5" role="radiogroup" aria-label={current.prompt}>
        {current.options.map((option, i) => {
          const isAnswer = i === current.answer;
          const chosen = guess === i;
          return (
            <motion.li
              key={option}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: revealed && !isAnswer && !chosen ? 0.45 : 1, y: 0 }}
              transition={{ ...SPRING.card, delay: revealed ? 0 : i * 0.05 }}
            >
              <button
                type="button"
                role="radio"
                aria-checked={chosen}
                disabled={revealed}
                onClick={() => pick(i)}
                className={cn(
                  "relative flex min-h-14 w-full items-center gap-3 rounded-2xl px-4 text-left text-[0.98rem] transition-colors",
                  revealed && isAnswer
                    ? "bg-white text-foreground shadow-xl"
                    : chosen
                      ? "bg-white/90 text-foreground"
                      : "bg-white/10 text-white ring-1 ring-white/15 hover:bg-white/15",
                )}
              >
                <span className="flex-1">{option}</span>
                {revealed && isAnswer && (
                  <span className="flex items-center gap-1.5 text-[0.7rem] font-semibold uppercase tracking-wider text-primary-ink">
                    <Portrait src={partner.photo} label={partner.name} size={22} className="ring-0" />
                    {partner.name}
                  </span>
                )}
              </button>
            </motion.li>
          );
        })}
      </ul>

      <div className="mt-auto pt-6">
        {revealed ? (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="text-center">
            <p className="font-display text-[1.4rem]">{correct ? "You got it." : "Not quite."}</p>
            <p className="mt-1 text-sm text-white/70">Now you know.</p>
            <button
              type="button"
              onClick={goOn}
              className="mt-5 flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-white text-sm font-semibold text-foreground tap"
            >
              {answered >= total ? "See what you learned" : "Next"}
              <ArrowRight className="h-4 w-4" aria-hidden />
            </button>
          </motion.div>
        ) : null}
        {!revealed && (
          <p className="flex items-center justify-center gap-2 text-xs text-white/60">
            <Check className="h-3.5 w-3.5" aria-hidden /> Pick what you think they chose
          </p>
        )}
      </div>
    </ActivityShell>
  );
}
