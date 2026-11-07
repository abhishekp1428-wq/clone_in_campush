import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Check } from "lucide-react";
import { useState } from "react";
import { ACTIVITIES } from "@/config/activities";
import { guessMeQuestion } from "@/lib/activities";
import { EASE_OUT_QUINT, SPRING } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { ActivityLoading, ActivityProblem, ActivityShell, Portrait } from "./ActivityShell";
import type { ActivityScreenProps } from "./types";
import { useRun } from "./useRun";

/**
 * Guess Me: what would they choose? Their real onboarding answer against three
 * they didn't pick, chosen by the server; which one is theirs is only shown once
 * the guess is in. Getting it wrong is the point — now you know.
 */
export function GuessMe({ duo, partner, presence, onClose, onTalk }: ActivityScreenProps) {
  const { run, error, limit, busy, answer, restart } = useRun(duo, "guess_me");
  // The question just guessed stays on screen with its answer until "Next".
  const [shown, setShown] = useState<string | null>(null);

  if (!run) {
    return (
      <ActivityLoading
        limit={limit}
        title={ACTIVITIES.guess_me.title}
        room="games"
        error={error}
        onRetry={restart}
        onClose={onClose}
      />
    );
  }

  const guessed = new Set(run.rounds.map((round) => round.questionId));
  const nextPrompt = run.prompts.find((prompt) => !guessed.has(prompt.questionId));
  const answered = run.rounds.length;
  const total = run.prompts.length;
  const round = run.rounds.find((r) => r.questionId === shown) ?? null;
  const current = round ?? nextPrompt ?? null;
  const done = !current;
  const promptOf = (questionId: string) =>
    guessMeQuestion(questionId)?.prompt.replace("{name}", partner.name) ?? "Guess";

  const pick = async (option: number) => {
    if (!nextPrompt || busy) return;
    const next = await answer(nextPrompt.questionId, { type: "guess", guess: option });
    if (next) setShown(nextPrompt.questionId);
  };

  const goOn = () => setShown(null);

  if (done) {
    const right = run.rounds.filter((r) => r.guess === r.answer).length;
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
          {run.rounds.map((r, i) => (
              <motion.li
                key={r.questionId}
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.12 + i * 0.07 }}
                className="rounded-2xl bg-white/8 px-4 py-3 ring-1 ring-white/10"
              >
                <p className="text-[0.77rem] text-white/55">{promptOf(r.questionId)}</p>
                <p className="mt-0.5 text-[0.9rem] font-medium">
                  {r.options[r.answer]}
                  {r.guess !== r.answer && (
                    <span className="text-white/50"> · you said {r.options[r.guess]}</span>
                  )}
                </p>
              </motion.li>
          ))}
        </ul>
        <div className="mt-auto flex flex-col gap-2 pt-6">
          <button
            type="button"
            onClick={onTalk}
            className="flex min-h-14 items-center justify-center gap-2 rounded-full bg-paper text-sm font-semibold text-ink tap"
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

  const revealed = round !== null;
  const guess = round?.guess ?? null;
  const correct = round !== null && round.guess === round.answer;
  const prompt = promptOf(current.questionId);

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
          key={current.questionId}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.3, ease: EASE_OUT_QUINT }}
          className="mt-8 text-center font-display text-[1.7rem] leading-tight"
        >
          {prompt}
        </motion.h1>
      </AnimatePresence>

      <ul className="mt-7 space-y-2.5" role="radiogroup" aria-label={prompt}>
        {current.options.map((option, i) => {
          const isAnswer = round !== null && i === round.answer;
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
                disabled={revealed || busy}
                onClick={() => {
                  pick(i).catch(() => undefined);
                }}
                className={cn(
                  "relative flex min-h-14 w-full items-center gap-3 rounded-2xl px-4 text-left text-[0.98rem] transition-colors",
                  revealed && isAnswer
                    ? "bg-paper text-ink shadow-xl"
                    : chosen
                      ? "bg-paper text-ink"
                      : "bg-white/10 text-white ring-1 ring-white/15 hover:bg-white/15",
                )}
              >
                <span className="flex-1">{option}</span>
                {revealed && isAnswer && (
                  <span className="flex items-center gap-1.5 text-[0.77rem] font-semibold uppercase tracking-wider text-primary-ink">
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
              className="mt-5 flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-paper text-sm font-semibold text-ink tap"
            >
              {answered >= total ? "See what you learned" : "Next"}
              <ArrowRight className="h-4 w-4" aria-hidden />
            </button>
          </motion.div>
        ) : null}
        {!revealed && <ActivityProblem error={error} />}
        {!revealed && (
          <p className="flex items-center justify-center gap-2 text-xs text-white/60">
            <Check className="h-3.5 w-3.5" aria-hidden /> Pick what you think they chose
          </p>
        )}
      </div>
    </ActivityShell>
  );
}
